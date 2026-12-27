from django.conf import settings
from django.db import models


class SupportTicket(models.Model):
    class Status(models.TextChoices):
        OPEN = "OPEN", "Open"
        RESOLVED = "RESOLVED", "Resolved"

    student = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="support_tickets",
    )
    subject = models.CharField(max_length=120)
    description = models.TextField()
    attachment = models.ImageField(upload_to="support/%Y/%m/", null=True, blank=True)
    status = models.CharField(
        max_length=12,
        choices=Status.choices,
        default=Status.OPEN,
        db_index=True,
    )
    has_unread_admin_reply = models.BooleanField(default=False)
    resolution = models.CharField(max_length=500, blank=True, default="")
    resolved_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "humanon_support_tickets"
        ordering = ["-id"]
        indexes = [
            models.Index(fields=["student", "status"]),
            models.Index(fields=["status", "id"]),
        ]

    def __str__(self) -> str:
        return f"#{self.id} {self.subject} ({self.status})"


class SupportMessage(models.Model):
    class SenderRole(models.TextChoices):
        STUDENT = "STUDENT", "Student"
        ADMIN = "ADMIN", "Admin"

    ticket = models.ForeignKey(
        SupportTicket,
        on_delete=models.CASCADE,
        related_name="messages",
    )
    sender = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="support_messages",
    )
    sender_role = models.CharField(
        max_length=12,
        choices=SenderRole.choices,
        default=SenderRole.STUDENT,
    )
    body = models.TextField()
    attachment = models.ImageField(upload_to="support/%Y/%m/", null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "humanon_support_messages"
        ordering = ["id"]
        indexes = [models.Index(fields=["ticket", "id"])]

    def __str__(self) -> str:
        return f"Ticket #{self.ticket_id} - {self.sender_role}"
