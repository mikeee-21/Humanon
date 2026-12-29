from django.utils import timezone
from apps.accounts.workspace import get_workspace_labels
from apps.notifications.models import Notification
from apps.support.models import SupportTicket


def navigation_context(request):
    user = getattr(request, "user", None)
    if not user or not user.is_authenticated:
        return {}

    today_text = timezone.localtime().strftime("%a, %b %d")
    is_admin = user.is_admin_role

    unread_notifications = Notification.objects.filter(
        user=user,
        is_read=False,
        is_dismissed=False,
    ).count()

    if is_admin:
        support_badge_count = SupportTicket.objects.filter(status=SupportTicket.Status.OPEN).count()
        latest_banner = None
    else:
        support_badge_count = SupportTicket.objects.filter(
            student=user,
            has_unread_admin_reply=True,
        ).count()
        latest_banner = (
            Notification.objects.filter(
                user=user,
                type=Notification.Type.ANNOUNCEMENT,
                is_read=False,
                is_dismissed=False,
            )
            .select_related("announcement")
            .first()
        )

    return {
        "today_text": today_text,
        "unread_notifications_count": unread_notifications,
        "support_badge_count": support_badge_count,
        "latest_announcement_banner": latest_banner,
        "ws": get_workspace_labels(user),
    }
