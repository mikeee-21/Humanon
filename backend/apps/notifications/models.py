from django.conf import settings
from django.db import models
from django.utils import timezone


class Announcement(models.Model):
    class Level(models.TextChoices):
        INFO = "INFO", "Info"
        WARNING = "WARNING", "Warning"
        URGENT = "URGENT", "Urgent"

    class TargetMode(models.TextChoices):
        ALL = "", "All Users"
        STUDENT = "STUDENT", "Students Only"
        GENERAL = "GENERAL", "Personal / Work Only"

    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_announcements",
    )
    title = models.CharField(max_length=160)
    body = models.TextField()
    level = models.CharField(
        max_length=20,
        choices=Level.choices,
        default=Level.INFO,
    )
    is_active = models.BooleanField(default=True, db_index=True)
    publish_at = models.DateTimeField(null=True, blank=True)
    expires_at = models.DateTimeField(null=True, blank=True)
    target_mode = models.CharField(max_length=20, choices=TargetMode.choices, blank=True, default="")
    target_course = models.CharField(max_length=100, blank=True, default="")
    target_year_level = models.CharField(max_length=50, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "humanon_announcements"
        ordering = ["-created_at"]

    @property
    def status_label(self) -> str:
        now = timezone.now()
        if not self.is_active:
            return "Archived"
        if self.publish_at and self.publish_at > now:
            return "Scheduled"
        if self.expires_at and self.expires_at <= now:
            return "Expired"
        return "Published"

    @property
    def audience_display(self) -> str:
        parts = []
        if self.target_mode == self.TargetMode.STUDENT:
            parts.append("Students Only")
        elif self.target_mode == self.TargetMode.GENERAL:
            parts.append("Personal / Work")
        if self.target_course:
            parts.append(self.target_course)
        if self.target_year_level:
            parts.append(self.target_year_level)
        return " · ".join(parts) if parts else "All Users"

    def __str__(self) -> str:
        return f"[{self.level}] {self.title}"


class Notification(models.Model):
    class Type(models.TextChoices):
        OVERDUE = "OVERDUE", "Overdue"
        DUE_SOON = "DUE_SOON", "Due Soon"
        ANNOUNCEMENT = "ANNOUNCEMENT", "Announcement"
        SYSTEM = "SYSTEM", "System"
        SUPPORT = "SUPPORT", "Support Request"
        NEW_STUDENT = "NEW_STUDENT", "New Student"
        SUPPORT_REPLY = "SUPPORT_REPLY", "Support Reply"
        SUPPORT_RESOLVED = "SUPPORT_RESOLVED", "Support Resolved"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="notifications",
    )
    task = models.ForeignKey(
        "academics.Task",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="notifications",
    )
    announcement = models.ForeignKey(
        Announcement,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="notifications",
    )
    dedupe_key = models.CharField(max_length=140)
    title = models.CharField(max_length=200)
    message = models.TextField(blank=True, default="")
    type = models.CharField(
        max_length=30,
        choices=Type.choices,
        default=Type.DUE_SOON,
        db_index=True,
    )
    is_read = models.BooleanField(default=False, db_index=True)
    is_dismissed = models.BooleanField(default=False, db_index=True)
    due_date = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "humanon_notifications"
        ordering = ["is_read", "-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "dedupe_key"],
                name="unique_notification_per_user_dedupe_key",
            )
        ]

    def __str__(self) -> str:
        return f"{self.user.username}: {self.title}"
