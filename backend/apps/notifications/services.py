from datetime import timedelta
import logging

from django.db.models import Q
from django.utils import timezone
import requests

from apps.accounts.models import DevicePushToken, User
from apps.academics.models import Task
from apps.support.models import SupportTicket
from .models import Announcement, Notification

logger = logging.getLogger(__name__)
EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"


def normalize_audience_label(value: str | None) -> str:
    return " ".join(str(value or "").strip().split())


def get_published_announcements_qs(now=None):
    now = now or timezone.now()
    return Announcement.objects.filter(is_active=True).filter(
        Q(publish_at__isnull=True) | Q(publish_at__lte=now),
        Q(expires_at__isnull=True) | Q(expires_at__gt=now),
    )


def matches_announcement_audience(announcement: Announcement, student: User) -> bool:
    if announcement.target_mode:
        if announcement.target_mode != getattr(student, "account_mode", User.AccountMode.STUDENT):
            return False
    if announcement.target_course:
        if normalize_audience_label(announcement.target_course).lower() != normalize_audience_label(student.course).lower():
            return False
    if announcement.target_year_level:
        if normalize_audience_label(announcement.target_year_level).lower() != normalize_audience_label(student.year_level).lower():
            return False
    return True


def send_expo_push(user: User, title: str, body: str, data: dict | None = None) -> None:
    """Best-effort Expo push delivery to registered mobile devices."""
    tokens = list(
        DevicePushToken.objects.filter(user=user, is_active=True).values_list("expo_push_token", flat=True)
    )
    if not tokens:
        return
    messages = [
        {"to": token, "title": title[:120], "body": body[:240], "sound": "default", "data": data or {}}
        for token in tokens
        if token.startswith("ExponentPushToken[") or token.startswith("ExpoPushToken[")
    ]
    if not messages:
        return
    try:
        requests.post(EXPO_PUSH_URL, json=messages, timeout=4)
    except Exception as exc:
        logger.debug("Expo push skipped/failed: %s", exc)


def sync_student_notifications(user: User, dispatch_push: bool = False) -> dict:
    """Generate due-soon, overdue, and published announcement notifications for a student."""
    now = timezone.now()
    reminder_hours = user.reminder_hours or 48
    reminders_enabled = bool(user.enable_reminders)

    if reminders_enabled:
        horizon = now + timedelta(hours=reminder_hours)
        active_tasks = Task.objects.filter(
            user=user,
            reminder_enabled=True,
        ).exclude(status=Task.Status.COMPLETED)

        # 1. Custom exact reminder timestamps (works even on tasks without a due_date)
        custom_due = active_tasks.filter(remind_at__isnull=False, remind_at__lte=now)
        for task in custom_due:
            is_overdue = bool(task.due_date and task.due_date < now)
            notif_type = Notification.Type.OVERDUE if is_overdue else Notification.Type.DUE_SOON
            stamp = task.remind_at.strftime("%Y-%m-%dT%H:%M")
            dedupe_key = f"task-{task.id}-CUSTOM-{stamp}"
            title = f"Overdue: {task.title}" if is_overdue else f"Reminder: {task.title}"
            msg = task.description[:200] if task.description else (
                f"Due {timezone.localtime(task.due_date).strftime('%b %d, %I:%M %p').lstrip('0')}"
                if task.due_date
                else "Scheduled task reminder"
            )
            _, created = Notification.objects.get_or_create(
                user=user,
                dedupe_key=dedupe_key,
                defaults={
                    "task": task,
                    "title": title[:200],
                    "message": msg,
                    "type": notif_type,
                    "due_date": task.due_date or task.remind_at,
                },
            )
            if created and dispatch_push:
                send_expo_push(user, title, msg, {"type": notif_type, "taskId": task.id})

        # 2. Default lead-time reminders for dated tasks without a custom remind_at
        due_tasks = active_tasks.filter(
            remind_at__isnull=True,
            due_date__isnull=False,
            due_date__lte=horizon,
        )

        for task in due_tasks:
            is_overdue = task.due_date < now
            notif_type = Notification.Type.OVERDUE if is_overdue else Notification.Type.DUE_SOON
            due_stamp = task.due_date.strftime("%Y-%m-%dT%H:%M")
            dedupe_key = f"task-{task.id}-{notif_type}-{due_stamp}"
            title = f"Overdue: {task.title}" if is_overdue else f"Upcoming Deadline: {task.title}"
            msg = task.description[:200] if task.description else f"{task.get_task_type_display()} due"

            _, created = Notification.objects.get_or_create(
                user=user,
                dedupe_key=dedupe_key,
                defaults={
                    "task": task,
                    "title": title[:200],
                    "message": msg,
                    "type": notif_type,
                    "due_date": task.due_date,
                },
            )
            if created and dispatch_push:
                send_expo_push(user, title, msg, {"type": notif_type, "taskId": task.id})

    visible_announcements = {}
    for ann in get_published_announcements_qs(now).order_by("-created_at"):
        if not matches_announcement_audience(ann, user):
            continue
        visible_announcements[ann.id] = ann
        _, created = Notification.objects.get_or_create(
            user=user,
            dedupe_key=f"ann-{ann.id}",
            defaults={
                "announcement": ann,
                "title": ann.title[:200],
                "message": ann.body,
                "type": Notification.Type.ANNOUNCEMENT,
                "due_date": ann.expires_at,
            },
        )
        if created and dispatch_push:
            send_expo_push(user, ann.title, ann.body[:180], {"type": "ANNOUNCEMENT", "announcementId": ann.id})

    return {
        "reminders_disabled": not reminders_enabled,
        "reminder_hours": reminder_hours,
        "visible_announcements": visible_announcements,
    }


def sync_admin_notifications(admin_user: User) -> int:
    """Sync open support tickets and recent student registrations into an admin's notification feed."""
    two_weeks_ago = timezone.now() - timedelta(days=14)
    open_tickets = list(
        SupportTicket.objects.filter(status=SupportTicket.Status.OPEN)
        .select_related("student")
        .order_by("-id")
    )
    recent_students = list(
        User.objects.filter(role=User.Role.STUDENT, date_joined__gte=two_weeks_ago).order_by("-id")[:25]
    )

    for ticket in open_tickets:
        sender = f"@{ticket.student.username}" if ticket.student else "a student"
        Notification.objects.get_or_create(
            user=admin_user,
            dedupe_key=f"admin-support-{ticket.id}",
            defaults={
                "title": f"Support Request #{ticket.id}: {ticket.subject}"[:200],
                "message": f"Submitted by {sender} — {ticket.description[:160]}",
                "type": Notification.Type.SUPPORT,
            },
        )

    for student in recent_students:
        Notification.objects.get_or_create(
            user=admin_user,
            dedupe_key=f"admin-student-{student.id}",
            defaults={
                "title": f"New Student Account: {student.short_name}"[:200],
                "message": f"@{student.username} ({student.email}) registered a student account.",
                "type": Notification.Type.NEW_STUDENT,
            },
        )

    return len(open_tickets)
