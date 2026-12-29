import csv
from datetime import datetime
import json

from django.contrib import messages
from django.core.exceptions import ValidationError
from django.core.paginator import Paginator
from django.db import transaction
from django.db.models import Count, Q, Sum
from django.http import HttpResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from django.views.decorators.http import require_POST

from apps.academics.models import StudySession, Task
from apps.accounts.decorators import admin_role_required
from apps.accounts.models import User
from apps.analytics.services import (
    get_admin_engagement_data,
    get_admin_overview_stats,
    get_admin_reports_data,
)
from apps.notifications.models import Announcement
from apps.notifications.services import normalize_audience_label
from apps.support.models import SupportTicket
from apps.support.services import reply_to_ticket, resolve_support_ticket
from .models import AdminActivity

ACTIVITY_GROUPS = {
    "ACCOUNT": ["ACCOUNT_ACTIVATED", "ACCOUNT_DEACTIVATED", "ROLE_CHANGED"],
    "SUPPORT": ["SUPPORT_REPLIED", "SUPPORT_RESOLVED"],
    "ANNOUNCEMENT": ["ANNOUNCEMENT_CREATED", "ANNOUNCEMENT_UPDATED", "ANNOUNCEMENT_DELETED"],
}


def _parse_optional_dt(raw: str):
    if not raw:
        return None
    dt = parse_datetime(raw)
    if dt is None:
        try:
            dt = datetime.fromisoformat(raw)
        except ValueError:
            return None
    if timezone.is_naive(dt):
        dt = timezone.make_aware(dt, timezone.get_current_timezone())
    return dt


def _get_audience_options() -> dict:
    students = User.objects.filter(role=User.Role.STUDENT, is_active=True).values("course", "year_level").distinct()
    courses = sorted({normalize_audience_label(s["course"]) for s in students if normalize_audience_label(s["course"])})
    year_levels = sorted(
        {normalize_audience_label(s["year_level"]) for s in students if normalize_audience_label(s["year_level"])}
    )
    return {"courses": courses, "year_levels": year_levels}


@admin_role_required
def dashboard_view(request):
    stats = get_admin_overview_stats()
    recent_users = (
        User.objects.annotate(task_count=Count("tasks", filter=Q(tasks__deleted_at__isnull=True)))
        .order_by("-date_joined")[:5]
    )
    recent_announcements = Announcement.objects.order_by("-created_at")[:5]

    return render(
        request,
        "admin_console/dashboard.html",
        {
            "page_title": "Admin Dashboard",
            "page_subtitle": "Platform totals, 7-day activity charts, recent accounts, and announcements",
            "stats": stats,
            "weekly_json": json.dumps(stats["weekly_activity"]),
            "task_status_json": json.dumps(
                [stats["pending_tasks"], stats["in_progress_tasks"], stats["completed_tasks"]]
            ),
            "recent_users": recent_users,
            "recent_announcements": recent_announcements,
        },
    )


@admin_role_required
def users_view(request):
    status_filter = request.GET.get("status", "ALL").upper()
    mode_filter = request.GET.get("mode", "ALL").upper()
    q = request.GET.get("q", "").strip()
    sort = request.GET.get("sort", "newest").strip()

    base_qs = User.objects.filter(role=User.Role.STUDENT).annotate(
        task_count=Count("tasks", filter=Q(tasks__deleted_at__isnull=True), distinct=True),
        completed_count=Count(
            "tasks",
            filter=Q(tasks__deleted_at__isnull=True, tasks__status=Task.Status.COMPLETED),
            distinct=True,
        ),
        subject_count=Count("subjects", distinct=True),
    )

    all_count = base_qs.count()
    active_count = base_qs.filter(is_active=True).count()
    deactivated_count = all_count - active_count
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

    users_list = list(qs)
    for u in users_list:
        u.focus_minutes = int(focus_map.get(u.id) or 0)
    if sort == "focus":
        users_list.sort(key=lambda u: u.focus_minutes, reverse=True)

    paginator = Paginator(users_list, 20)
    page_obj = paginator.get_page(request.GET.get("page", 1))

    return render(
        request,
        "admin_console/users.html",
        {
            "page_title": "User Management",
            "page_subtitle": "View all Student and Personal / Work accounts and manage access",
            "users": page_obj.object_list,
            "page_obj": page_obj,
            "status_filter": status_filter,
            "mode_filter": mode_filter,
            "q": q,
            "sort": sort,
            "counts": {
                "ALL": all_count,
                "ACTIVE": active_count,
                "DEACTIVATED": deactivated_count,
                "STUDENT": student_mode_count,
                "GENERAL": general_mode_count,
            },
        },
    )


@admin_role_required
@require_POST
def user_toggle_status_view(request, user_id: int):
    if user_id == request.user.id:
        messages.error(request, "You cannot deactivate your own admin account.")
        return redirect("admin_console:users")

    reason = request.POST.get("reason", "").strip()
    with transaction.atomic():
        target = get_object_or_404(User.objects.select_for_update(), id=user_id)
        next_active = not target.is_active
        if not next_active and (not reason or len(reason) > 500):
            messages.error(request, "Enter a deactivation reason between 1 and 500 characters.")
            return redirect("admin_console:users")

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

    messages.success(
        request,
        f"@{target.username} has been {'activated' if next_active else 'deactivated'}.",
    )
    return redirect("admin_console:users")


@admin_role_required
def users_export_csv(request):
    students = User.objects.filter(role=User.Role.STUDENT).annotate(
        task_count=Count("tasks", filter=Q(tasks__deleted_at__isnull=True), distinct=True),
        completed_count=Count(
            "tasks",
            filter=Q(tasks__deleted_at__isnull=True, tasks__status=Task.Status.COMPLETED),
            distinct=True,
        ),
        subject_count=Count("subjects", distinct=True),
    )
    focus_map = dict(
        StudySession.objects.filter(mode=StudySession.Mode.FOCUS)
        .values("user_id")
        .annotate(mins=Sum("duration_minutes"))
        .values_list("user_id", "mins")
    )

    response = HttpResponse(content_type="text/csv")
    response["Content-Disposition"] = 'attachment; filename="humanon-users.csv"'
    writer = csv.writer(response)
    writer.writerow(["Name", "Username", "Email", "Account Mode", "Course", "Year Level", "Occupation", "Status", "Tasks", "Completed", "Spaces/Subjects", "Focus Minutes"])
    for u in students:
        writer.writerow([
            u.display_name,
            u.username,
            u.email,
            u.get_account_mode_display(),
            u.course,
            u.year_level,
            u.occupation,
            "ACTIVE" if u.is_active else "DEACTIVATED",
            u.task_count,
            u.completed_count,
            u.subject_count,
            int(focus_map.get(u.id) or 0),
        ])
    return response


@admin_role_required
def engagement_view(request):
    days = 30 if request.GET.get("days") == "30" else 7
    data = get_admin_engagement_data(days=days)
    return render(
        request,
        "admin_console/engagement.html",
        {
            "page_title": "Student Engagement",
            "page_subtitle": "Track daily student study time, task completions, and active learners",
            "data": data,
            "daily_json": json.dumps(data["daily"]),
            "daily_reversed": list(reversed(data["daily"])),
        },
    )


@admin_role_required
def engagement_export_csv(request):
    days = 30 if request.GET.get("days") == "30" else 7
    data = get_admin_engagement_data(days=days)
    response = HttpResponse(content_type="text/csv")
    response["Content-Disposition"] = f'attachment; filename="humanon-engagement-{days}d.csv"'
    writer = csv.writer(response)
    writer.writerow(["Date", "Tasks Completed", "Focus Minutes", "Task Students", "Focus Students"])
    for d in data["daily"]:
        writer.writerow([d["day"], d["completed_tasks_count"], d["focus_minutes"], d["task_students"], d["focus_students"]])
    return response


@admin_role_required
def announcements_view(request):
    status_filter = request.GET.get("status", "ALL")
    q = request.GET.get("q", "").strip()
    edit_id = request.GET.get("edit", "").strip()

    all_anns = list(Announcement.objects.select_related("created_by").order_by("-created_at"))
    counts = {"ALL": len(all_anns), "Published": 0, "Scheduled": 0, "Expired": 0, "Archived": 0}
    for ann in all_anns:
        st = ann.status_label
        if st in counts:
            counts[st] += 1

    filtered = all_anns
    if status_filter in ("Published", "Scheduled", "Expired", "Archived"):
        filtered = [a for a in filtered if a.status_label == status_filter]
    if q:
        ql = q.lower()
        filtered = [
            a for a in filtered
            if ql in a.title.lower() or ql in a.body.lower() or ql in a.audience_display.lower()
        ]

    editing_ann = Announcement.objects.filter(id=int(edit_id)).first() if edit_id.isdigit() else None
    audiences = _get_audience_options()

    return render(
        request,
        "admin_console/announcements.html",
        {
            "page_title": "Announcements",
            "page_subtitle": "Publish, schedule, edit, and target updates by Course or Year Level",
            "announcements": filtered,
            "counts": counts,
            "status_filter": status_filter,
            "q": q,
            "editing_ann": editing_ann,
            "courses": audiences["courses"],
            "year_levels": audiences["year_levels"],
        },
    )


@admin_role_required
@require_POST
def announcement_save_view(request):
    ann_id = request.POST.get("announcement_id", "").strip()
    title = request.POST.get("title", "").strip()[:160]
    body = request.POST.get("body", "").strip()
    level = request.POST.get("level", Announcement.Level.INFO)
    target_mode = request.POST.get("target_mode", "").strip().upper()
    if target_mode not in ("", "STUDENT", "GENERAL"):
        target_mode = ""
    target_course = normalize_audience_label(request.POST.get("target_course", ""))[:100]
    target_year_level = normalize_audience_label(request.POST.get("target_year_level", ""))[:50]
    publish_at = _parse_optional_dt(request.POST.get("publish_at", "").strip())
    expires_at = _parse_optional_dt(request.POST.get("expires_at", "").strip())

    if not title or not body:
        messages.error(request, "Announcement title and message are required.")
        return redirect("admin_console:announcements")

    now = timezone.now()
    if expires_at and expires_at <= max(now, publish_at or now):
        messages.error(request, "Expiration must be after the publish time.")
        return redirect("admin_console:announcements")

    if level not in {c[0] for c in Announcement.Level.choices}:
        level = Announcement.Level.INFO

    if ann_id.isdigit():
        ann = get_object_or_404(Announcement, id=int(ann_id))
        prev_lvl = ann.level
        ann.title = title
        ann.body = body
        ann.level = level
        ann.target_mode = target_mode
        ann.target_course = target_course
        ann.target_year_level = target_year_level
        ann.publish_at = publish_at
        ann.expires_at = expires_at
        ann.save()
        AdminActivity.objects.create(
            actor_id=request.user.id,
            actor_username=request.user.username[:100],
            target_type=AdminActivity.TargetType.ANNOUNCEMENT,
            target_id=ann.id,
            target_username=(ann.audience_display or "All Students")[:100],
            action="ANNOUNCEMENT_UPDATED",
            previous_value=prev_lvl,
            new_value=level,
            reason=ann.title[:500],
        )
        messages.success(request, "Announcement updated!")
    else:
        ann = Announcement.objects.create(
            created_by=request.user,
            title=title,
            body=body,
            level=level,
            target_mode=target_mode,
            is_active=True,
            publish_at=publish_at,
            expires_at=expires_at,
            target_course=target_course,
            target_year_level=target_year_level,
        )
        AdminActivity.objects.create(
            actor_id=request.user.id,
            actor_username=request.user.username[:100],
            target_type=AdminActivity.TargetType.ANNOUNCEMENT,
            target_id=ann.id,
            target_username=(ann.audience_display or "All Students")[:100],
            action="ANNOUNCEMENT_CREATED",
            previous_value="NONE",
            new_value=level,
            reason=ann.title[:500],
        )
        messages.success(request, "Announcement scheduled!" if (publish_at and publish_at > now) else "Announcement published!")

    return redirect("admin_console:announcements")


@admin_role_required
@require_POST
def announcement_toggle_view(request, ann_id: int):
    ann = get_object_or_404(Announcement, id=ann_id)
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
    messages.success(request, "Announcement activated." if ann.is_active else "Announcement archived.")
    return redirect("admin_console:announcements")


@admin_role_required
@require_POST
def announcement_delete_view(request, ann_id: int):
    ann = get_object_or_404(Announcement, id=ann_id)
    title = ann.title
    level = ann.level
    audience = ann.audience_display
    ann.delete()
    AdminActivity.objects.create(
        actor_id=request.user.id,
        actor_username=request.user.username[:100],
        target_type=AdminActivity.TargetType.ANNOUNCEMENT,
        target_id=ann_id,
        target_username=(audience or "All Students")[:100],
        action="ANNOUNCEMENT_DELETED",
        previous_value=level,
        new_value="DELETED",
        reason=title[:500],
    )
    messages.success(request, "Announcement deleted.")
    return redirect("admin_console:announcements")


@admin_role_required
def support_inbox_view(request):
    status_filter = request.GET.get("status", "OPEN").upper()
    q = request.GET.get("q", "").strip()
    selected_id = request.GET.get("ticket", "").strip()

    base_qs = SupportTicket.objects.select_related("student").prefetch_related("messages__sender")
    open_count = base_qs.filter(status=SupportTicket.Status.OPEN).count()
    resolved_count = base_qs.filter(status=SupportTicket.Status.RESOLVED).count()

    qs = base_qs
    if status_filter in (SupportTicket.Status.OPEN, SupportTicket.Status.RESOLVED):
        qs = qs.filter(status=status_filter)
    if q:
        qs = qs.filter(
            Q(subject__icontains=q)
            | Q(description__icontains=q)
            | Q(student__username__icontains=q)
            | Q(student__first_name__icontains=q)
            | Q(student__last_name__icontains=q)
        )

    paginator = Paginator(qs, 25)
    page_obj = paginator.get_page(request.GET.get("page", 1))
    active_ticket = base_qs.filter(id=int(selected_id)).first() if selected_id.isdigit() else None

    return render(
        request,
        "admin_console/support_inbox.html",
        {
            "page_title": "Support Inbox",
            "page_subtitle": "Discuss student support requests and resolve issues with custom notes",
            "tickets": page_obj.object_list,
            "page_obj": page_obj,
            "active_ticket": active_ticket,
            "status_filter": status_filter,
            "q": q,
            "open_count": open_count,
            "resolved_count": resolved_count,
            "total_count": open_count + resolved_count,
        },
    )


@admin_role_required
@require_POST
def admin_support_reply_view(request, ticket_id: int):
    ticket = get_object_or_404(SupportTicket, id=ticket_id)
    try:
        reply_to_ticket(
            ticket=ticket,
            sender=request.user,
            body=request.POST.get("body", ""),
            attachment_file=request.FILES.get("attachment"),
        )
        messages.success(request, "Reply sent to student!")
    except ValidationError as exc:
        messages.error(request, exc.message)
    return redirect(f"/admin-console/support/?ticket={ticket.id}")


@admin_role_required
@require_POST
def admin_support_resolve_view(request, ticket_id: int):
    ticket = get_object_or_404(SupportTicket, id=ticket_id)
    try:
        resolve_support_ticket(
            ticket=ticket,
            admin_user=request.user,
            resolution=request.POST.get("resolution", ""),
        )
        messages.success(request, f"Ticket #{ticket.id} marked as resolved.")
    except ValidationError as exc:
        messages.error(request, exc.message)
    return redirect("admin_console:support_inbox")


@admin_role_required
def support_export_csv(request):
    tickets = SupportTicket.objects.select_related("student").annotate(reply_count=Count("messages")).order_by("-id")
    response = HttpResponse(content_type="text/csv")
    response["Content-Disposition"] = 'attachment; filename="humanon-support-requests.csv"'
    writer = csv.writer(response)
    writer.writerow(["ID", "Student", "Username", "Subject", "Replies", "Status", "Created At", "Resolved At", "Resolution"])
    for t in tickets:
        writer.writerow([
            t.id,
            t.student.short_name,
            f"@{t.student.username}",
            t.subject,
            t.reply_count,
            t.status,
            timezone.localtime(t.created_at).strftime("%Y-%m-%d %I:%M %p"),
            timezone.localtime(t.resolved_at).strftime("%Y-%m-%d %I:%M %p") if t.resolved_at else "",
            t.resolution,
        ])
    return response


@admin_role_required
def activity_log_view(request):
    category = request.GET.get("category", "ALL").upper()
    q = request.GET.get("q", "").strip()
    sort = request.GET.get("sort", "newest").lower()

    qs = AdminActivity.objects.all()
    total_all = qs.count()
    account_count = qs.filter(action__in=ACTIVITY_GROUPS["ACCOUNT"]).count()
    support_count = qs.filter(action__in=ACTIVITY_GROUPS["SUPPORT"]).count()
    ann_count = qs.filter(action__in=ACTIVITY_GROUPS["ANNOUNCEMENT"]).count()

    if category in ACTIVITY_GROUPS:
        qs = qs.filter(action__in=ACTIVITY_GROUPS[category])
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

    paginator = Paginator(qs, 25)
    page_obj = paginator.get_page(request.GET.get("page", 1))

    return render(
        request,
        "admin_console/activity.html",
        {
            "page_title": "Activity Log",
            "page_subtitle": "Chronological audit trail across account, support, and announcement actions",
            "entries": page_obj.object_list,
            "page_obj": page_obj,
            "category": category,
            "q": q,
            "sort": sort,
            "summary": {
                "total": total_all,
                "account": account_count,
                "support": support_count,
                "announcement": ann_count,
            },
        },
    )


@admin_role_required
def activity_export_csv(request):
    entries = AdminActivity.objects.all()[:500]
    response = HttpResponse(content_type="text/csv")
    response["Content-Disposition"] = 'attachment; filename="humanon-activity-log.csv"'
    writer = csv.writer(response)
    writer.writerow(["Date", "Admin", "Target", "Action", "Previous", "New", "Reason"])
    for e in entries:
        writer.writerow([
            timezone.localtime(e.created_at).strftime("%Y-%m-%d %I:%M %p"),
            e.actor_username,
            e.target_username,
            e.action,
            e.previous_value,
            e.new_value,
            e.reason,
        ])
    return response


@admin_role_required
def reports_view(request):
    range_key = request.GET.get("range", "all")
    if range_key not in ("all", "7d", "30d"):
        range_key = "all"
    tab = request.GET.get("tab", "students")
    if tab not in ("students", "categories", "support", "activity"):
        tab = "students"
    q = request.GET.get("q", "").strip().lower()

    report = get_admin_reports_data(range_key=range_key)

    if q:
        report["student_progress"] = [
            r for r in report["student_progress"]
            if q in r["name"].lower() or q in r["username"].lower() or q in r["email"].lower()
        ]
        report["task_by_category"] = [
            r for r in report["task_by_category"] if q in r["category"].lower()
        ]
        report["support_tickets"] = [
            t for t in report["support_tickets"]
            if q in t.subject.lower() or q in t.student.username.lower()
        ]
        report["activity_logs"] = [
            l for l in report["activity_logs"]
            if q in l.actor_username.lower() or q in l.target_username.lower() or q in l.action.lower()
        ]

    return render(
        request,
        "admin_console/reports.html",
        {
            "page_title": "Reports",
            "page_subtitle": "Generate and export student progress, task breakdown, support, and audit reports",
            "report": report,
            "tab": tab,
            "range_key": range_key,
            "q": q,
        },
    )


@admin_role_required
def reports_export_csv(request):
    range_key = request.GET.get("range", "all")
    tab = request.GET.get("tab", "students")
    report = get_admin_reports_data(range_key=range_key)

    response = HttpResponse(content_type="text/csv")
    response["Content-Disposition"] = f'attachment; filename="humanon-{tab}-report-{range_key}.csv"'
    writer = csv.writer(response)

    if tab == "categories":
        writer.writerow(["Category", "Total", "Pending", "In Progress", "Completed", "Overdue", "Completion %"])
        for r in report["task_by_category"]:
            writer.writerow([r["category"], r["total"], r["pending"], r["in_progress"], r["completed"], r["overdue"], f'{r["completion_rate"]}%'])
    elif tab == "support":
        writer.writerow(["ID", "Student", "Subject", "Replies", "Status", "Submitted", "Resolution"])
        for t in report["support_tickets"]:
            writer.writerow([t.id, f"@{t.student.username}", t.subject, t.reply_count, t.status, timezone.localtime(t.created_at).strftime("%Y-%m-%d %I:%M %p"), t.resolution])
    elif tab == "activity":
        writer.writerow(["Date", "Admin", "Target", "Action", "Previous", "New", "Reason"])
        for l in report["activity_logs"]:
            writer.writerow([timezone.localtime(l.created_at).strftime("%Y-%m-%d %I:%M %p"), l.actor_username, l.target_username, l.action, l.previous_value, l.new_value, l.reason])
    else:
        writer.writerow(["Student", "Username", "Email", "Completed", "Total", "Completion %", "Overdue", "On-Time %", "Subjects", "Focus Mins", "Status"])
        for r in report["student_progress"]:
            writer.writerow([
                r["name"], f'@{r["username"]}', r["email"], r["completed_tasks"], r["total_tasks"],
                f'{r["completion_rate"]}%', r["overdue_tasks"],
                f'{r["on_time_rate"]}%' if r["on_time_rate"] is not None else "N/A",
                r["subject_count"], r["focus_minutes"], "ACTIVE" if r["is_active"] else "DEACTIVATED",
            ])

    return response
