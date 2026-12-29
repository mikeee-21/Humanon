from datetime import datetime, time, timedelta

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.db.models import Count, F, Q, Sum
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

from apps.academics.models import ClassSchedule, StudySession, Subject, Task
from apps.academics.services import (
    get_focus_summary,
    get_study_suggestions,
    save_subject_with_schedules,
    update_task_status,
)
from apps.accounts.models import DevicePushToken, User
from apps.accounts.utils import normalize_uploaded_image
from apps.admin_console.models import AdminActivity
from apps.analytics.services import (
    get_admin_engagement_data,
    get_admin_overview_stats,
    get_admin_reports_data,
    get_student_analytics_summary,
)
from apps.notifications.models import Announcement, Notification
from apps.notifications.services import (
    normalize_audience_label,
    sync_admin_notifications,
    sync_student_notifications,
)
from apps.support.models import SupportTicket
from apps.support.services import create_support_ticket, reply_to_ticket, resolve_support_ticket
from .permissions import IsAdminRole, IsStudent
from .serializers import (
    AnnouncementSerializer,
    DevicePushTokenSerializer,
    NotificationSerializer,
    RegisterSerializer,
    StudySessionSerializer,
    SubjectSerializer,
    SupportMessageSerializer,
    SupportTicketSerializer,
    TaskSerializer,
    UserSerializer,
    UserSettingsSerializer,
)


def _issue_tokens(user: User, request=None) -> dict:
    refresh = RefreshToken.for_user(user)
    return {
        "access": str(refresh.access_token),
        "refresh": str(refresh),
        "user": UserSerializer(user, context={"request": request}).data,
    }


# ---------------------------------------------------------------------------
# Auth, Profile, Settings & Push Token
# ---------------------------------------------------------------------------
class LoginAPIView(APIView):
    permission_classes = [AllowAny]
    throttle_scope = "auth"

    def post(self, request):
        identifier = str(request.data.get("identifier") or request.data.get("username") or "").strip()
        password = str(request.data.get("password") or "")
        if not identifier or not password:
            return Response({"error": "Username/email and password are required."}, status=status.HTTP_400_BAD_REQUEST)

        user = User.objects.filter(Q(username__iexact=identifier) | Q(email__iexact=identifier.lower())).first()
        if not user or not user.check_password(password):
            return Response({"error": "Incorrect username, email, or password."}, status=status.HTTP_401_UNAUTHORIZED)
        if not user.is_active:
            return Response({"error": "Account is deactivated. Contact an administrator."}, status=status.HTTP_403_FORBIDDEN)

        return Response(_issue_tokens(user, request), status=status.HTTP_200_OK)


class RegisterAPIView(APIView):
    permission_classes = [AllowAny]
    throttle_scope = "auth"

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        d = serializer.validated_data
        is_first = not User.objects.exists()
        role = User.Role.ADMIN if is_first else User.Role.STUDENT

        user = User.objects.create_user(
            username=d["username"],
            email=d["email"],
            password=d["password"],
            first_name=d["first_name"],
            middle_name=d.get("middle_name", ""),
            last_name=d["last_name"],
            date_of_birth=d["date_of_birth"],
            account_mode=d.get("account_mode", User.AccountMode.STUDENT),
            course=normalize_audience_label(d.get("course", "")),
            year_level=normalize_audience_label(d.get("year_level", "")),
            occupation=normalize_audience_label(d.get("occupation", "")),
            role=role,
            is_staff=is_first,
            is_superuser=is_first,
        )
        return Response(_issue_tokens(user, request), status=status.HTTP_201_CREATED)


class LogoutAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        refresh_token = request.data.get("refresh")
        if refresh_token:
            try:
                token = RefreshToken(refresh_token)
                token.blacklist()
            except Exception:
                pass
        push_token = request.data.get("expo_push_token")
        if push_token:
            DevicePushToken.objects.filter(user=request.user, expo_push_token=push_token).update(is_active=False)
        return Response({"message": "Logged out."}, status=status.HTTP_200_OK)


class ProfileAPIView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get(self, request):
        return Response({"data": UserSerializer(request.user, context={"request": request}).data})

    def put(self, request):
        user = request.user
        data = request.data
        for field in ("first_name", "middle_name", "last_name", "course", "year_level", "occupation", "date_of_birth"):
            if field in data:
                val = data.get(field)
                if field in ("course", "year_level", "occupation"):
                    val = normalize_audience_label(val)
                setattr(user, field, val if val != "" else (None if field == "date_of_birth" else ""))

        if "account_mode" in data:
            mode = str(data.get("account_mode") or "").upper()
            if mode in (User.AccountMode.STUDENT, User.AccountMode.GENERAL):
                user.account_mode = mode

        if "username" in data:
            uname = str(data["username"]).strip()
            if User.objects.filter(username__iexact=uname).exclude(pk=user.pk).exists():
                return Response({"error": "That username is already taken."}, status=status.HTTP_400_BAD_REQUEST)
            user.username = uname

        if "email" in data:
            email = str(data["email"]).strip().lower()
            if User.objects.filter(email__iexact=email).exclude(pk=user.pk).exists():
                return Response({"error": "That email is already registered."}, status=status.HTTP_400_BAD_REQUEST)
            user.email = email

        if data.get("new_password"):
            if not user.check_password(str(data.get("current_password") or "")):
                return Response({"error": "Current password is incorrect."}, status=status.HTTP_400_BAD_REQUEST)
            user.set_password(str(data["new_password"]))

        if "avatar" in request.FILES:
            try:
                img = normalize_uploaded_image(request.FILES["avatar"], max_dim=640, prefix=f"avatar_{user.id}")
                user.avatar.save(img.name, img, save=False)
            except DjangoValidationError as exc:
                return Response({"error": exc.message}, status=status.HTTP_400_BAD_REQUEST)
        elif data.get("remove_avatar") in (True, "true", "1"):
            if user.avatar:
                user.avatar.delete(save=False)

        user.save()
        return Response({"data": UserSerializer(user, context={"request": request}).data})


class SettingsAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response({"data": UserSettingsSerializer(request.user).data})

    def put(self, request):
        serializer = UserSettingsSerializer(request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response({"data": serializer.data})


class PushTokenAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = DevicePushTokenSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        token_obj, _ = DevicePushToken.objects.update_or_create(
            expo_push_token=serializer.validated_data["expo_push_token"],
            defaults={
                "user": request.user,
                "platform": serializer.validated_data.get("platform", DevicePushToken.Platform.ANDROID),
                "is_active": True,
            },
        )
        return Response({"ok": True, "id": token_obj.id}, status=status.HTTP_201_CREATED)


# ---------------------------------------------------------------------------
# Student Domain Endpoints
# ---------------------------------------------------------------------------
class StudentDashboardAPIView(APIView):
    permission_classes = [IsStudent]

    def get(self, request):
        sync_student_notifications(request.user)
        now = timezone.now()
        today = timezone.localdate()
        start_today = timezone.make_aware(datetime.combine(today, time.min))
        end_today = timezone.make_aware(datetime.combine(today, time.max))
        end_week = start_today + timedelta(days=7)

        tasks_qs = Task.objects.filter(user=request.user).select_related("subject")
        total = tasks_qs.count()
        completed = tasks_qs.filter(status=Task.Status.COMPLETED).count()
        active_qs = tasks_qs.exclude(status=Task.Status.COMPLETED)
        pending = active_qs.count()
        overdue = active_qs.filter(due_date__isnull=False, due_date__lt=now).count()
        due_today = active_qs.filter(due_date__range=(start_today, end_today)).count()
        due_week = active_qs.filter(due_date__range=(start_today, end_week)).count()

        today_dow = today.weekday()
        today_classes = ClassSchedule.objects.filter(
            subject__user=request.user, day_of_week=today_dow
        ).select_related("subject")

        subjects = Subject.objects.filter(user=request.user).prefetch_related("schedules").annotate(
            total_tasks=Count("tasks", filter=Q(tasks__deleted_at__isnull=True)),
            pending_tasks=Count(
                "tasks", filter=Q(tasks__deleted_at__isnull=True) & ~Q(tasks__status=Task.Status.COMPLETED)
            ),
            completed_tasks=Count(
                "tasks", filter=Q(tasks__deleted_at__isnull=True, tasks__status=Task.Status.COMPLETED)
            ),
            overdue_tasks=Count(
                "tasks",
                filter=Q(tasks__deleted_at__isnull=True)
                & ~Q(tasks__status=Task.Status.COMPLETED)
                & Q(tasks__due_date__lt=now),
            ),
        )[:6]

        suggestions = get_study_suggestions(request.user, limit=4)
        upcoming = active_qs.order_by(F("due_date").asc(nulls_last=True), "-priority")[:6]
        unread_notifs = Notification.objects.filter(user=request.user, is_read=False, is_dismissed=False).count()
        unread_support = SupportTicket.objects.filter(student=request.user, has_unread_admin_reply=True).count()
        total_subjects = Subject.objects.filter(user=request.user).count()
        has_focus = StudySession.objects.filter(user=request.user).exists()

        return Response(
            {
                "stats": {
                    "total_tasks": total,
                    "pending_tasks": pending,
                    "overdue_tasks": overdue,
                    "completed_tasks": completed,
                    "completion_pct": round((completed / total) * 100) if total else 0,
                    "due_today": due_today,
                    "due_week": due_week,
                    "unread_notifications": unread_notifs,
                    "unread_support": unread_support,
                },
                "onboarding": {
                    "show": total_subjects == 0 or total == 0,
                    "has_groups": total_subjects > 0,
                    "has_tasks": total > 0,
                    "has_focus": has_focus,
                },
                "today_classes": [
                    {
                        "id": sc.id,
                        "subject_id": sc.subject_id,
                        "subject_name": sc.subject.name,
                        "subject_code": sc.subject.code,
                        "color": sc.subject.color,
                        "start_time": sc.start_time.strftime("%H:%M"),
                        "end_time": sc.end_time.strftime("%H:%M"),
                        "formatted_label": sc.formatted_label,
                    }
                    for sc in today_classes
                ],
                "subjects": SubjectSerializer(subjects, many=True).data,
                "suggestions": TaskSerializer(suggestions, many=True).data,
                "upcoming": TaskSerializer(upcoming, many=True).data,
            }
        )


class SubjectViewSet(viewsets.ModelViewSet):
    permission_classes = [IsStudent]
    serializer_class = SubjectSerializer
    pagination_class = None

    def get_queryset(self):
        now = timezone.now()
        return (
            Subject.objects.filter(user=self.request.user)
            .prefetch_related("schedules")
            .annotate(
                total_tasks=Count("tasks", filter=Q(tasks__deleted_at__isnull=True)),
                completed_tasks=Count(
                    "tasks", filter=Q(tasks__deleted_at__isnull=True, tasks__status=Task.Status.COMPLETED)
                ),
                pending_tasks=Count(
                    "tasks", filter=Q(tasks__deleted_at__isnull=True) & ~Q(tasks__status=Task.Status.COMPLETED)
                ),
                overdue_tasks=Count(
                    "tasks",
                    filter=Q(tasks__deleted_at__isnull=True)
                    & ~Q(tasks__status=Task.Status.COMPLETED)
                    & Q(tasks__due_date__lt=now),
                ),
            )
            .order_by("name")
        )

    def create(self, request, *args, **kwargs):
        try:
            subj = save_subject_with_schedules(
                user=request.user,
                name=request.data.get("name", ""),
                code=request.data.get("code", ""),
                color=request.data.get("color", "#4f46e5"),
                instructor=request.data.get("instructor", ""),
                semester=request.data.get("semester", Subject.Semester.FIRST),
                slots=request.data.get("schedules", []),
            )
        except DjangoValidationError as exc:
            return Response({"error": exc.message}, status=status.HTTP_409_CONFLICT)
        return Response(SubjectSerializer(subj).data, status=status.HTTP_201_CREATED)

    def update(self, request, *args, **kwargs):
        subject = self.get_object()
        try:
            subj = save_subject_with_schedules(
                user=request.user,
                subject=subject,
                name=request.data.get("name", subject.name),
                code=request.data.get("code", subject.code),
                color=request.data.get("color", subject.color),
                instructor=request.data.get("instructor", subject.instructor),
                semester=request.data.get("semester", subject.semester),
                slots=request.data.get("schedules") if "schedules" in request.data else None,
            )
        except DjangoValidationError as exc:
            return Response({"error": exc.message}, status=status.HTTP_409_CONFLICT)
        return Response(SubjectSerializer(subj).data)


class TaskViewSet(viewsets.ModelViewSet):
    permission_classes = [IsStudent]
    serializer_class = TaskSerializer

    def get_queryset(self):
        trashed = self.request.query_params.get("trashed") == "true"
        qs = (
            Task.all_objects.filter(user=self.request.user, deleted_at__isnull=False)
            if trashed
            else Task.objects.filter(user=self.request.user)
        ).select_related("subject")

        q = self.request.query_params.get("q", "").strip()
        subject_id = self.request.query_params.get("subject_id")
        priority = self.request.query_params.get("priority")
        st = self.request.query_params.get("status")
        sort = self.request.query_params.get("sort", "due_date")

        if not trashed:
            if q:
                qs = qs.filter(Q(title__icontains=q) | Q(description__icontains=q))
            if subject_id and subject_id.isdigit():
                qs = qs.filter(subject_id=int(subject_id))
            if priority in ("1", "2", "3"):
                qs = qs.filter(priority=int(priority))
            if st == "OVERDUE":
                qs = qs.exclude(status=Task.Status.COMPLETED).filter(due_date__isnull=False, due_date__lt=timezone.now())
            elif st in (Task.Status.PENDING, Task.Status.IN_PROGRESS, Task.Status.COMPLETED):
                qs = qs.filter(status=st)

        order_map = {
            "due_date": [F("due_date").asc(nulls_last=True), "-priority"],
            "-priority": ["-priority", F("due_date").asc(nulls_last=True)],
            "priority": ["priority", F("due_date").asc(nulls_last=True)],
        }
        return qs.order_by("-deleted_at") if trashed else qs.order_by(*order_map.get(sort, [F("due_date").asc(nulls_last=True), "-priority"]))

    def perform_create(self, serializer):
        st = serializer.validated_data.get("status", Task.Status.PENDING)
        serializer.save(
            user=self.request.user,
            completed_at=timezone.now() if st == Task.Status.COMPLETED else None,
        )

    def perform_update(self, serializer):
        instance = self.get_object()
        next_status = serializer.validated_data.get("status", instance.status)
        task = serializer.save()
        if next_status != instance.status:
            update_task_status(task, next_status)

    def destroy(self, request, *args, **kwargs):
        force = request.query_params.get("force") == "true"
        if force:
            task = get_object_or_404(Task.all_objects, pk=kwargs["pk"], user=request.user)
            task.delete()
            return Response({"message": "Task permanently deleted."})
        task = self.get_object()
        task.soft_delete()
        return Response({"message": "Task moved to Trash."})

    @action(detail=True, methods=["patch"])
    def toggle(self, request, pk=None):
        task = self.get_object()
        next_status = Task.Status.PENDING if task.status == Task.Status.COMPLETED else Task.Status.COMPLETED
        task, spawned = update_task_status(task, next_status)
        return Response({"spawned_next": spawned, "data": TaskSerializer(task).data})

    @action(detail=True, methods=["post"])
    def restore(self, request, pk=None):
        task = get_object_or_404(Task.all_objects, pk=pk, user=request.user, deleted_at__isnull=False)
        task.restore()
        return Response({"message": "Task restored.", "data": TaskSerializer(task).data})


class StudySessionViewSet(viewsets.ModelViewSet):
    permission_classes = [IsStudent]
    serializer_class = StudySessionSerializer
    http_method_names = ["get", "post", "delete", "head", "options"]
    pagination_class = None

    def get_queryset(self):
        return (
            StudySession.objects.filter(user=self.request.user)
            .select_related("task__subject")
            .order_by("-completed_at")[:30]
        )

    def list(self, request, *args, **kwargs):
        sessions = self.get_queryset()
        return Response(
            {
                "summary": get_focus_summary(request.user),
                "data": StudySessionSerializer(sessions, many=True).data,
            }
        )

    def create(self, request, *args, **kwargs):
        duration = max(1, min(720, int(request.data.get("duration_minutes") or 25)))
        planned = max(duration, min(720, int(request.data.get("planned_minutes") or duration)))
        remaining = max(0, int(request.data.get("remaining_seconds") or 0))
        mode = StudySession.Mode.BREAK if request.data.get("mode") == "BREAK" else StudySession.Mode.FOCUS
        note = str(request.data.get("note") or "").strip()[:200]
        task_id = request.data.get("task") or request.data.get("task_id")
        resumed_from_id = request.data.get("resumed_from_id")

        task = None
        if task_id and str(task_id).isdigit():
            task = Task.objects.filter(id=int(task_id), user=request.user).first()
        if resumed_from_id and str(resumed_from_id).isdigit():
            StudySession.objects.filter(id=int(resumed_from_id), user=request.user).update(
                remaining_seconds=0, status=StudySession.SessionStatus.COMPLETED
            )

        session = StudySession.objects.create(
            user=request.user,
            task=task,
            duration_minutes=duration,
            planned_minutes=planned,
            remaining_seconds=remaining,
            status=StudySession.SessionStatus.PARTIAL if remaining > 0 else StudySession.SessionStatus.COMPLETED,
            mode=mode,
            note=note,
            completed_at=timezone.now(),
        )
        return Response(
            {"data": StudySessionSerializer(session).data, "summary": get_focus_summary(request.user)},
            status=status.HTTP_201_CREATED,
        )


class StudentAnalyticsAPIView(APIView):
    permission_classes = [IsStudent]

    def get(self, request):
        return Response({"data": get_student_analytics_summary(request.user)})


class StudentCalendarAPIView(APIView):
    permission_classes = [IsStudent]

    def get(self, request):
        tasks = Task.objects.filter(user=request.user, due_date__isnull=False).select_related("subject")
        schedules = ClassSchedule.objects.filter(subject__user=request.user).select_related("subject")
        return Response(
            {
                "tasks": TaskSerializer(tasks, many=True).data,
                "class_schedules": [
                    {
                        "id": sc.id,
                        "subject_id": sc.subject_id,
                        "subject_name": sc.subject.name,
                        "subject_code": sc.subject.code,
                        "color": sc.subject.color,
                        "semester": sc.subject.semester,
                        "day_of_week": sc.day_of_week,
                        "day_name": sc.get_day_of_week_display(),
                        "start_time": sc.start_time.strftime("%H:%M"),
                        "end_time": sc.end_time.strftime("%H:%M"),
                        "formatted_label": sc.formatted_label,
                    }
                    for sc in schedules
                ],
            }
        )


class NotificationsAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        include_dismissed = request.query_params.get("include_dismissed") == "true"
        if request.user.is_admin_role:
            open_support = sync_admin_notifications(request.user)
            qs = Notification.objects.filter(
                user=request.user,
                type__in=[Notification.Type.SUPPORT, Notification.Type.NEW_STUDENT, Notification.Type.SYSTEM],
            )
            if not include_dismissed:
                qs = qs.filter(is_dismissed=False)
            rows = list(qs)
            unread = sum(1 for n in rows if not n.is_read and not n.is_dismissed)
            return Response(
                {
                    "unread_count": unread,
                    "open_support_count": open_support,
                    "data": NotificationSerializer(rows, many=True).data,
                }
            )

        meta = sync_student_notifications(request.user)
        qs = Notification.objects.filter(user=request.user).select_related("task__subject", "announcement")
        if not include_dismissed:
            qs = qs.filter(is_dismissed=False)
        visible = []
        for n in qs:
            if n.type in (Notification.Type.OVERDUE, Notification.Type.DUE_SOON):
                if meta["reminders_disabled"] or not n.task or n.task.deleted_at or n.task.status == Task.Status.COMPLETED:
                    continue
            elif n.type == Notification.Type.ANNOUNCEMENT:
                if n.announcement_id not in meta["visible_announcements"]:
                    continue
            visible.append(n)
        unread = sum(1 for n in visible if not n.is_read and not n.is_dismissed)
        unread_support = SupportTicket.objects.filter(student=request.user, has_unread_admin_reply=True).count()
        return Response(
            {
                "unread_count": unread,
                "unread_support_count": unread_support,
                "reminders_disabled": meta["reminders_disabled"],
                "reminder_hours": meta["reminder_hours"],
                "data": NotificationSerializer(visible, many=True).data,
            }
        )


class NotificationActionAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, notif_id: int, action_type: str):
        notif = get_object_or_404(Notification, id=notif_id, user=request.user)
        if action_type == "read":
            notif.is_read = bool(request.data.get("is_read", True))
            notif.save(update_fields=["is_read", "updated_at"])
        elif action_type == "dismiss":
            notif.is_dismissed = True
            notif.is_read = True
            notif.save(update_fields=["is_dismissed", "is_read", "updated_at"])
        return Response({"data": NotificationSerializer(notif).data})


class NotificationBulkActionAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, action_type: str):
        if action_type == "read-all":
            Notification.objects.filter(user=request.user, is_dismissed=False, is_read=False).update(is_read=True)
            return Response({"message": "All notifications marked read."})
        if action_type == "restore-dismissed":
            Notification.objects.filter(user=request.user, is_dismissed=True).update(is_dismissed=False)
            return Response({"message": "Dismissed notifications restored."})
        return Response({"error": "Invalid action."}, status=status.HTTP_400_BAD_REQUEST)


# ---------------------------------------------------------------------------
# Student Support Endpoints
# ---------------------------------------------------------------------------
class StudentSupportViewSet(viewsets.ModelViewSet):
    permission_classes = [IsStudent]
    serializer_class = SupportTicketSerializer
    parser_classes = [JSONParser, MultiPartParser, FormParser]
    http_method_names = ["get", "post", "patch", "head", "options"]

    def get_queryset(self):
        qs = SupportTicket.objects.filter(student=self.request.user).prefetch_related("messages__sender")
        st = self.request.query_params.get("status", "ALL").upper()
        if st in (SupportTicket.Status.OPEN, SupportTicket.Status.RESOLVED):
            qs = qs.filter(status=st)
        return qs

    def create(self, request, *args, **kwargs):
        try:
            ticket = create_support_ticket(
                student=request.user,
                subject=request.data.get("subject", ""),
                description=request.data.get("description", ""),
                attachment_file=request.FILES.get("attachment"),
            )
        except DjangoValidationError as exc:
            return Response({"error": exc.message}, status=status.HTTP_400_BAD_REQUEST)
        return Response(
            {"data": SupportTicketSerializer(ticket, context={"request": request}).data},
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=["post"])
    def reply(self, request, pk=None):
        ticket = self.get_object()
        try:
            msg = reply_to_ticket(
                ticket=ticket,
                sender=request.user,
                body=request.data.get("body", ""),
                attachment_file=request.FILES.get("attachment"),
            )
        except DjangoValidationError as exc:
            return Response({"error": exc.message}, status=status.HTTP_400_BAD_REQUEST)
        return Response(
            {"data": SupportMessageSerializer(msg, context={"request": request}).data},
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=["patch"], url_path="mark-seen")
    def mark_seen(self, request, pk=None):
        ticket = self.get_object()
        ticket.has_unread_admin_reply = False
        ticket.save(update_fields=["has_unread_admin_reply", "updated_at"])
        return Response({"ok": True})


# ---------------------------------------------------------------------------
# Lightweight Admin Mobile API Endpoints (Support Inbox & Announcements)
# ---------------------------------------------------------------------------
class AdminSupportViewSet(viewsets.ReadOnlyModelViewSet):
    permission_classes = [IsAdminRole]
    serializer_class = SupportTicketSerializer
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get_queryset(self):
        qs = SupportTicket.objects.select_related("student").prefetch_related("messages__sender")
        st = self.request.query_params.get("status", "OPEN").upper()
        if st in (SupportTicket.Status.OPEN, SupportTicket.Status.RESOLVED):
            qs = qs.filter(status=st)
        return qs

    @action(detail=True, methods=["post"])
    def reply(self, request, pk=None):
        ticket = self.get_object()
        try:
            msg = reply_to_ticket(
                ticket=ticket,
                sender=request.user,
                body=request.data.get("body", ""),
                attachment_file=request.FILES.get("attachment"),
            )
        except DjangoValidationError as exc:
            return Response({"error": exc.message}, status=status.HTTP_400_BAD_REQUEST)
        return Response(
            {"data": SupportMessageSerializer(msg, context={"request": request}).data},
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=["patch"])
    def resolve(self, request, pk=None):
        ticket = self.get_object()
        try:
            ticket = resolve_support_ticket(
                ticket=ticket,
                admin_user=request.user,
                resolution=request.data.get("resolution", ""),
            )
        except DjangoValidationError as exc:
            return Response({"error": exc.message}, status=status.HTTP_400_BAD_REQUEST)
        return Response({"data": SupportTicketSerializer(ticket, context={"request": request}).data})


class AdminAnnouncementViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAdminRole]
    serializer_class = AnnouncementSerializer
    pagination_class = None

    def get_queryset(self):
        return Announcement.objects.select_related("created_by").order_by("-created_at")

    def perform_create(self, serializer):
        ann = serializer.save(
            created_by=self.request.user,
            target_course=normalize_audience_label(serializer.validated_data.get("target_course", "")),
            target_year_level=normalize_audience_label(serializer.validated_data.get("target_year_level", "")),
        )
        AdminActivity.objects.create(
            actor_id=self.request.user.id,
            actor_username=self.request.user.username[:100],
            target_type=AdminActivity.TargetType.ANNOUNCEMENT,
            target_id=ann.id,
            target_username=(ann.audience_display or "All Students")[:100],
            action="ANNOUNCEMENT_CREATED",
            previous_value="NONE",
            new_value=ann.level,
            reason=ann.title[:500],
        )

    @action(detail=True, methods=["patch"])
    def toggle(self, request, pk=None):
        ann = self.get_object()
        prev = "ACTIVE" if ann.is_active else "ARCHIVED"
        ann.is_active = not ann.is_active
        ann.save(update_fields=["is_active", "updated_at"])
        AdminActivity.objects.create(
            actor_id=request.user.id,
            actor_username=request.user.username[:100],
            target_type=AdminActivity.TargetType.ANNOUNCEMENT,
            target_id=ann.id,
            target_username=(ann.audience_display or "All Students")[:100],
            action="ANNOUNCEMENT_UPDATED",
            previous_value=prev,
            new_value="ACTIVE" if ann.is_active else "ARCHIVED",
            reason=ann.title[:500],
        )
        return Response({"data": AnnouncementSerializer(ann).data})

    def perform_update(self, serializer):
        prev_lvl = self.get_object().level
        ann = serializer.save(
            target_course=normalize_audience_label(serializer.validated_data.get("target_course", "")),
            target_year_level=normalize_audience_label(serializer.validated_data.get("target_year_level", "")),
        )
        AdminActivity.objects.create(
            actor_id=self.request.user.id,
            actor_username=self.request.user.username[:100],
            target_type=AdminActivity.TargetType.ANNOUNCEMENT,
            target_id=ann.id,
            target_username=(ann.audience_display or "All Students")[:100],
            action="ANNOUNCEMENT_UPDATED",
            previous_value=prev_lvl,
            new_value=ann.level,
            reason=ann.title[:500],
        )

    def perform_destroy(self, instance):
        ann_id, title, level, audience = instance.id, instance.title, instance.level, instance.audience_display
        instance.delete()
        AdminActivity.objects.create(
            actor_id=self.request.user.id,
            actor_username=self.request.user.username[:100],
            target_type=AdminActivity.TargetType.ANNOUNCEMENT,
            target_id=ann_id,
            target_username=(audience or "All Students")[:100],
            action="ANNOUNCEMENT_DELETED",
            previous_value=level,
            new_value="DELETED",
            reason=title[:500],
        )

    @action(detail=False, methods=["get"])
    def audiences(self, request):
        students = User.objects.filter(role=User.Role.STUDENT, is_active=True).values("course", "year_level").distinct()
        courses = sorted({normalize_audience_label(s["course"]) for s in students if normalize_audience_label(s["course"])})
        year_levels = sorted(
            {normalize_audience_label(s["year_level"]) for s in students if normalize_audience_label(s["year_level"])}
        )
        return Response({"courses": courses, "year_levels": year_levels})


# ---------------------------------------------------------------------------
# Full Admin Mobile API Endpoints (Overview, Users, Engagement, Activity, Reports)
# ---------------------------------------------------------------------------
ADMIN_ACTIVITY_GROUPS = {
    "ACCOUNT": ["ACCOUNT_ACTIVATED", "ACCOUNT_DEACTIVATED", "ROLE_CHANGED"],
    "SUPPORT": ["SUPPORT_REPLIED", "SUPPORT_RESOLVED"],
    "ANNOUNCEMENT": ["ANNOUNCEMENT_CREATED", "ANNOUNCEMENT_UPDATED", "ANNOUNCEMENT_DELETED"],
}


class AdminOverviewAPIView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request):
        stats = get_admin_overview_stats()
        recent_users = (
            User.objects.annotate(task_count=Count("tasks", filter=Q(tasks__deleted_at__isnull=True)))
            .order_by("-date_joined")[:5]
        )
        recent_announcements = Announcement.objects.order_by("-created_at")[:5]
        return Response(
            {
                "data": stats,
                "recent_users": [
                    {
                        "id": u.id,
                        "username": u.username,
                        "short_name": u.short_name,
                        "email": u.email,
                        "role": u.role,
                        "is_active": u.is_active,
                        "task_count": u.task_count,
                    }
                    for u in recent_users
                ],
                "recent_announcements": AnnouncementSerializer(recent_announcements, many=True).data,
            }
        )


class AdminUsersAPIView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request):
        status_filter = request.query_params.get("status", "ALL").upper()
        mode_filter = request.query_params.get("mode", "ALL").upper()
        q = request.query_params.get("q", "").strip()
        sort = request.query_params.get("sort", "newest").strip()

        base_qs = User.objects.filter(role=User.Role.STUDENT).annotate(
            task_count=Count("tasks", filter=Q(tasks__deleted_at__isnull=True), distinct=True),
            completed_count=Count(
                "tasks",
                filter=Q(tasks__deleted_at__isnull=True, tasks__status=Task.Status.COMPLETED),
                distinct=True,
            ),
            subject_count=Count("subjects", distinct=True),
        )

        total_count = base_qs.count()
        active_count = base_qs.filter(is_active=True).count()
        deactivated_count = total_count - active_count
        student_mode_count = base_qs.filter(account_mode=User.AccountMode.STUDENT).count()
        general_mode_count = base_qs.filter(account_mode=User.AccountMode.GENERAL).count()

        qs = base_qs
        if status_filter == "ACTIVE":
            qs = qs.filter(is_active=True)
        elif status_filter == "DEACTIVATED":
            qs = qs.filter(is_active=False)

        if mode_filter in (User.AccountMode.STUDENT, User.AccountMode.GENERAL):
            qs = qs.filter(account_mode=mode_filter)

        if q:
            qs = qs.filter(
                Q(username__icontains=q)
                | Q(email__icontains=q)
                | Q(first_name__icontains=q)
                | Q(last_name__icontains=q)
                | Q(course__icontains=q)
                | Q(occupation__icontains=q)
            )

        focus_map = dict(
            StudySession.objects.filter(mode=StudySession.Mode.FOCUS)
            .values("user_id")
            .annotate(mins=Sum("duration_minutes"))
            .values_list("user_id", "mins")
        )

        if sort == "name":
            qs = qs.order_by("first_name", "last_name", "username")
        elif sort == "tasks":
            qs = qs.order_by("-task_count", "-date_joined")
        else:
            qs = qs.order_by("-date_joined")

        items = []
        for u in qs[:100]:
            items.append(
                {
                    "id": u.id,
                    "username": u.username,
                    "email": u.email,
                    "display_name": u.display_name,
                    "short_name": u.short_name,
                    "first_name": u.first_name,
                    "middle_name": u.middle_name,
                    "last_name": u.last_name,
                    "date_of_birth": u.date_of_birth.isoformat() if u.date_of_birth else None,
                    "course": u.course,
                    "year_level": u.year_level,
                    "account_mode": u.account_mode,
                    "occupation": u.occupation,
                    "role": u.role,
                    "is_active": u.is_active,
                    "avatar_url": request.build_absolute_uri(u.avatar.url) if u.avatar else None,
                    "task_count": u.task_count,
                    "completed_count": u.completed_count,
                    "subject_count": u.subject_count,
                    "focus_minutes": int(focus_map.get(u.id) or 0),
                    "date_joined": u.date_joined.isoformat(),
                }
            )
        if sort == "focus":
            items.sort(key=lambda r: r["focus_minutes"], reverse=True)

        return Response(
            {
                "counts": {
                    "all": total_count,
                    "active": active_count,
                    "deactivated": deactivated_count,
                    "student": student_mode_count,
                    "general": general_mode_count,
                },
                "data": items,
            }
        )


class AdminUserStatusAPIView(APIView):
    permission_classes = [IsAdminRole]

    def patch(self, request, user_id: int):
        if user_id == request.user.id:
            return Response({"error": "You cannot deactivate your own admin account."}, status=status.HTTP_400_BAD_REQUEST)
        reason = str(request.data.get("reason") or "").strip()
        with transaction.atomic():
            target = get_object_or_404(User.objects.select_for_update(), id=user_id)
            next_active = (
                bool(request.data["is_active"])
                if "is_active" in request.data
                else (not target.is_active)
            )
            if not next_active and (not reason or len(reason) > 500):
                return Response(
                    {"error": "Enter a deactivation reason between 1 and 500 characters."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if next_active != target.is_active:
                prev_val = "ACTIVE" if target.is_active else "DEACTIVATED"
                target.is_active = next_active
                target.save(update_fields=["is_active"])
                AdminActivity.objects.create(
                    actor_id=request.user.id,
                    actor_username=request.user.username[:100],
                    target_type=AdminActivity.TargetType.USER,
                    target_id=target.id,
                    target_username=target.username[:100],
                    action="ACCOUNT_ACTIVATED" if next_active else "ACCOUNT_DEACTIVATED",
                    previous_value=prev_val,
                    new_value="ACTIVE" if next_active else "DEACTIVATED",
                    reason="" if next_active else reason[:500],
                )
        return Response({"id": target.id, "is_active": target.is_active})


class AdminUserRoleAPIView(APIView):
    permission_classes = [IsAdminRole]

    def patch(self, request, user_id: int):
        if user_id == request.user.id:
            return Response({"error": "You cannot change your own role."}, status=status.HTTP_400_BAD_REQUEST)
        next_role = User.Role.ADMIN if request.data.get("role") == User.Role.ADMIN else User.Role.STUDENT
        with transaction.atomic():
            target = get_object_or_404(User.objects.select_for_update(), id=user_id)
            if target.role != next_role:
                prev_role = target.role
                target.role = next_role
                target.is_staff = next_role == User.Role.ADMIN
                target.save(update_fields=["role", "is_staff"])
                AdminActivity.objects.create(
                    actor_id=request.user.id,
                    actor_username=request.user.username[:100],
                    target_type=AdminActivity.TargetType.USER,
                    target_id=target.id,
                    target_username=target.username[:100],
                    action="ROLE_CHANGED",
                    previous_value=prev_role,
                    new_value=next_role,
                )
        return Response({"id": target.id, "role": target.role})


class AdminEngagementAPIView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request):
        days = 30 if request.query_params.get("days") == "30" else 7
        data = get_admin_engagement_data(days=days)
        for st in data["top_students"]:
            if st.get("last_active_at") and hasattr(st["last_active_at"], "isoformat"):
                st["last_active_at"] = st["last_active_at"].isoformat()
        return Response({"data": data})


class AdminActivityAPIView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request):
        category = request.query_params.get("category", "ALL").upper()
        q = request.query_params.get("q", "").strip()
        sort = request.query_params.get("sort", "newest").lower()

        base = AdminActivity.objects.all()
        summary = {
            "total": base.count(),
            "account": base.filter(action__in=ADMIN_ACTIVITY_GROUPS["ACCOUNT"]).count(),
            "support": base.filter(action__in=ADMIN_ACTIVITY_GROUPS["SUPPORT"]).count(),
            "announcement": base.filter(action__in=ADMIN_ACTIVITY_GROUPS["ANNOUNCEMENT"]).count(),
        }

        qs = base
        if category in ADMIN_ACTIVITY_GROUPS:
            qs = qs.filter(action__in=ADMIN_ACTIVITY_GROUPS[category])
        if q:
            qs = qs.filter(
                Q(actor_username__icontains=q)
                | Q(target_username__icontains=q)
                | Q(reason__icontains=q)
                | Q(action__icontains=q)
            )

        if sort == "oldest":
            qs = qs.order_by("created_at", "id")
        elif sort == "action":
            qs = qs.order_by("action", "-created_at")
        else:
            qs = qs.order_by("-created_at", "-id")

        rows = [
            {
                "id": e.id,
                "actor_username": e.actor_username,
                "target_type": e.target_type,
                "target_username": e.target_username,
                "action": e.action,
                "previous_value": e.previous_value,
                "new_value": e.new_value,
                "reason": e.reason,
                "created_at": e.created_at.isoformat(),
            }
            for e in qs[:100]
        ]
        return Response({"summary": summary, "data": rows})


class AdminReportsAPIView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request):
        range_key = request.query_params.get("range", "all")
        if range_key not in ("all", "7d", "30d"):
            range_key = "all"
        report = get_admin_reports_data(range_key=range_key)

        student_progress = [
            {
                **r,
                "joined_at": r["joined_at"].isoformat() if hasattr(r["joined_at"], "isoformat") else r["joined_at"],
            }
            for r in report["student_progress"]
        ]
        support_tickets = [
            {
                "id": t.id,
                "subject": t.subject,
                "status": t.status,
                "reply_count": t.reply_count,
                "resolution": t.resolution,
                "student_username": t.student.username,
                "student_name": t.student.short_name,
                "created_at": t.created_at.isoformat(),
            }
            for t in report["support_tickets"]
        ]
        activity_logs = [
            {
                "id": l.id,
                "actor_username": l.actor_username,
                "target_username": l.target_username,
                "action": l.action,
                "previous_value": l.previous_value,
                "new_value": l.new_value,
                "reason": l.reason,
                "created_at": l.created_at.isoformat(),
            }
            for l in report["activity_logs"]
        ]

        return Response(
            {
                "data": {
                    "generated_at": report["generated_at"].isoformat(),
                    "range": report["range"],
                    "summary": report["summary"],
                    "student_progress": student_progress,
                    "task_by_category": report["task_by_category"],
                    "support_tickets": support_tickets,
                    "activity_logs": activity_logs,
                }
            }
        )
