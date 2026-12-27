from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone

from apps.accounts.models import User
from apps.accounts.utils import normalize_uploaded_image
from apps.admin_console.models import AdminActivity
from apps.notifications.models import Notification
from apps.notifications.services import send_expo_push
from .models import SupportMessage, SupportTicket


@transaction.atomic
def create_support_ticket(*, student: User, subject: str, description: str, attachment_file=None) -> SupportTicket:
    clean_subject = str(subject or "").strip()
    clean_desc = str(description or "").strip()
    if not clean_subject or len(clean_subject) > 120:
        raise ValidationError("Enter a subject between 1 and 120 characters.")
    if not clean_desc or len(clean_desc) > 2000:
        raise ValidationError("Enter a description between 1 and 2,000 characters.")

    attachment = normalize_uploaded_image(attachment_file, prefix="ticket") if attachment_file else None
    ticket = SupportTicket.objects.create(
        student=student,
        subject=clean_subject,
        description=clean_desc,
        attachment=attachment,
        has_unread_admin_reply=False,
    )

    # Notify active admins
    for admin in User.objects.filter(role=User.Role.ADMIN, is_active=True):
        Notification.objects.get_or_create(
            user=admin,
            dedupe_key=f"admin-support-{ticket.id}",
            defaults={
                "title": f"Support Request #{ticket.id}: {ticket.subject}"[:200],
                "message": f"Submitted by @{student.username} — {clean_desc[:160]}",
                "type": Notification.Type.SUPPORT,
            },
        )
        send_expo_push(admin, f"New Support #{ticket.id}", clean_subject, {"type": "SUPPORT", "ticketId": ticket.id})

    return ticket


@transaction.atomic
def reply_to_ticket(*, ticket: SupportTicket, sender: User, body: str, attachment_file=None) -> SupportMessage:
    clean_body = str(body or "").strip()
    if len(clean_body) > 2000:
        raise ValidationError("Reply must be 2,000 characters or fewer.")
    attachment = normalize_uploaded_image(attachment_file, prefix="reply") if attachment_file else None
    if not clean_body and not attachment:
        raise ValidationError("Enter a reply message or attach a photo.")

    is_admin = sender.is_admin_role
    if not is_admin and ticket.status == SupportTicket.Status.RESOLVED:
        raise ValidationError("This request is already marked resolved.")

    msg = SupportMessage.objects.create(
        ticket=ticket,
        sender=sender,
        sender_role=SupportMessage.SenderRole.ADMIN if is_admin else SupportMessage.SenderRole.STUDENT,
        body=clean_body or "(Photo attached)",
        attachment=attachment,
    )

    if is_admin:
        ticket.has_unread_admin_reply = True
        ticket.save(update_fields=["has_unread_admin_reply", "updated_at"])
        notif_msg = f"Admin replied on request #{ticket.id}: {clean_body[:140] if clean_body else 'Sent a photo'}"
        Notification.objects.get_or_create(
            user=ticket.student,
            dedupe_key=f"support-reply-{ticket.id}-{msg.id}",
            defaults={
                "title": f"New Support Reply: {ticket.subject}"[:200],
                "message": notif_msg,
                "type": Notification.Type.SUPPORT_REPLY,
            },
        )
        send_expo_push(
            ticket.student,
            f"Support Reply: {ticket.subject}",
            notif_msg,
            {"type": "SUPPORT_REPLY", "ticketId": ticket.id},
        )
        AdminActivity.objects.create(
            actor_id=sender.id,
            actor_username=sender.username[:100],
            target_type=AdminActivity.TargetType.TICKET,
            target_id=ticket.student_id,
            target_username=ticket.student.username[:100],
            action="SUPPORT_REPLIED",
            previous_value=ticket.status[:24],
            new_value="REPLIED",
            reason=f"#{ticket.id}: {ticket.subject}"[:500],
        )
    else:
        ticket.has_unread_admin_reply = False
        ticket.save(update_fields=["has_unread_admin_reply", "updated_at"])

    return msg


@transaction.atomic
def resolve_support_ticket(*, ticket: SupportTicket, admin_user: User, resolution: str = "") -> SupportTicket:
    clean_res = str(resolution or "").strip()
    if len(clean_res) > 500:
        raise ValidationError("Keep the resolution note to 500 characters or fewer.")

    if ticket.status == SupportTicket.Status.OPEN:
        ticket.status = SupportTicket.Status.RESOLVED
        ticket.resolution = clean_res or "Marked as resolved by Admin."
        ticket.resolved_at = timezone.now()
        ticket.has_unread_admin_reply = True
        ticket.save(update_fields=["status", "resolution", "resolved_at", "has_unread_admin_reply", "updated_at"])

        notif_msg = f"Resolution: {ticket.resolution}"
        Notification.objects.get_or_create(
            user=ticket.student,
            dedupe_key=f"support-resolved-{ticket.id}",
            defaults={
                "title": f"Support Resolved: {ticket.subject}"[:200],
                "message": notif_msg,
                "type": Notification.Type.SUPPORT_RESOLVED,
            },
        )
        send_expo_push(
            ticket.student,
            f"Support Resolved: {ticket.subject}",
            notif_msg,
            {"type": "SUPPORT_RESOLVED", "ticketId": ticket.id},
        )
        AdminActivity.objects.create(
            actor_id=admin_user.id,
            actor_username=admin_user.username[:100],
            target_type=AdminActivity.TargetType.TICKET,
            target_id=ticket.student_id,
            target_username=ticket.student.username[:100],
            action="SUPPORT_RESOLVED",
            previous_value="OPEN",
            new_value="RESOLVED",
            reason=f"#{ticket.id}: {ticket.resolution}"[:500],
        )

    return ticket
