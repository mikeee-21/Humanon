from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.http import JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.http import require_POST

from apps.academics.models import Task
from .models import Notification
from .services import sync_admin_notifications, sync_student_notifications


@login_required
def notifications_view(request):
    tab = request.GET.get("tab", "ALL").upper()
    is_admin = request.user.is_admin_role

    if is_admin:
        open_support = sync_admin_notifications(request.user)
        base_qs = Notification.objects.filter(
            user=request.user,
            type__in=[Notification.Type.SUPPORT, Notification.Type.NEW_STUDENT, Notification.Type.SYSTEM],
        )
        all_rows = list(base_qs)
        active = [n for n in all_rows if not n.is_dismissed]
        unread = [n for n in active if not n.is_read]
        support_items = [n for n in active if n.type == Notification.Type.SUPPORT]
        student_items = [n for n in active if n.type == Notification.Type.NEW_STUDENT]
        dismissed = [n for n in all_rows if n.is_dismissed]

        items_map = {
            "ALL": active,
            "UNREAD": unread,
            "SUPPORT": support_items,
            "NEW_STUDENT": student_items,
            "DISMISSED": dismissed,
        }
        items = items_map.get(tab, active)
        return render(
            request,
            "notifications/list.html",
            {
                "page_title": "Notifications",
                "page_subtitle": "New student support requests and account registrations",
                "is_admin_view": True,
                "tab": tab,
                "items": items,
                "unread_count": len(unread),
                "open_support": open_support,
                "counts": {
                    "ALL": len(active),
                    "UNREAD": len(unread),
                    "SUPPORT": len(support_items),
                    "NEW_STUDENT": len(student_items),
                    "DISMISSED": len(dismissed),
                },
            },
        )

    meta = sync_student_notifications(request.user)
    rows = list(
        Notification.objects.filter(user=request.user)
        .select_related("task__subject", "announcement")
    )

    visible = []
    for n in rows:
        if n.type in (Notification.Type.OVERDUE, Notification.Type.DUE_SOON):
            if meta["reminders_disabled"]:
                continue
            if not n.task or n.task.deleted_at is not None or n.task.status == Task.Status.COMPLETED:
                continue
        elif n.type == Notification.Type.ANNOUNCEMENT:
            if n.announcement_id not in meta["visible_announcements"]:
                continue
        visible.append(n)

    active = [n for n in visible if not n.is_dismissed]
    unread = [n for n in active if not n.is_read]
    anns = [n for n in active if n.type == Notification.Type.ANNOUNCEMENT]
    dismissed = [n for n in visible if n.is_dismissed]

    items_map = {
        "ALL": active,
        "UNREAD": unread,
        "ANNOUNCEMENTS": anns,
        "DISMISSED": dismissed,
    }
    items = items_map.get(tab, active)

    return render(
        request,
        "notifications/list.html",
        {
            "page_title": "Notifications",
            "page_subtitle": "See deadline reminders, school announcements, and support updates",
            "is_admin_view": False,
            "tab": tab,
            "items": items,
            "unread_count": len(unread),
            "reminders_disabled": meta["reminders_disabled"],
            "reminder_hours": meta["reminder_hours"],
            "counts": {
                "ALL": len(active),
                "UNREAD": len(unread),
                "ANNOUNCEMENTS": len(anns),
                "DISMISSED": len(dismissed),
            },
        },
    )


@login_required
def notifications_poll_json(request):
    """Lightweight session-authenticated feed for Web desktop browser notifications."""
    user = request.user
    if user.is_admin_role:
        sync_admin_notifications(user)
        rows = list(
            Notification.objects.filter(
                user=user,
                is_dismissed=False,
                is_read=False,
                type__in=[Notification.Type.SUPPORT, Notification.Type.NEW_STUDENT, Notification.Type.SYSTEM],
            )[:10]
        )
    else:
        meta = sync_student_notifications(user)
        qs = Notification.objects.filter(
            user=user,
            is_dismissed=False,
            is_read=False,
        ).select_related("task", "announcement")[:20]
        rows = []
        for n in qs:
            if n.type in (Notification.Type.OVERDUE, Notification.Type.DUE_SOON):
                if meta["reminders_disabled"] or not n.task or n.task.deleted_at or n.task.status == Task.Status.COMPLETED:
                    continue
            elif n.type == Notification.Type.ANNOUNCEMENT:
                if n.announcement_id not in meta["visible_announcements"]:
                    continue
            rows.append(n)

    return JsonResponse(
        {
            "browser_notifications": bool(user.browser_notifications),
            "unread_count": len(rows),
            "items": [
                {
                    "id": n.id,
                    "dedupe_key": n.dedupe_key,
                    "title": n.title,
                    "message": n.message,
                    "type": n.type,
                }
                for n in rows[:8]
            ],
        }
    )


@login_required
@require_POST
def mark_read_view(request, notif_id: int):
    notif = get_object_or_404(Notification, id=notif_id, user=request.user)
    notif.is_read = not notif.is_read
    notif.save(update_fields=["is_read", "updated_at"])
    return redirect(request.META.get("HTTP_REFERER") or "notifications:list")


@login_required
@require_POST
def mark_all_read_view(request):
    Notification.objects.filter(user=request.user, is_dismissed=False, is_read=False).update(is_read=True)
    messages.success(request, "All notifications marked as read.")
    return redirect(request.META.get("HTTP_REFERER") or "notifications:list")


@login_required
@require_POST
def dismiss_view(request, notif_id: int):
    notif = get_object_or_404(Notification, id=notif_id, user=request.user)
    notif.is_dismissed = True
    notif.is_read = True
    notif.save(update_fields=["is_dismissed", "is_read", "updated_at"])
    messages.info(request, "Notification dismissed.")
    return redirect(request.META.get("HTTP_REFERER") or "notifications:list")


@login_required
@require_POST
def restore_dismissed_view(request):
    Notification.objects.filter(user=request.user, is_dismissed=True).update(is_dismissed=False)
    messages.success(request, "Dismissed notifications restored.")
    return redirect("notifications:list")
