from django.db import models
from django.utils import timezone


class AdminActivity(models.Model):
    class TargetType(models.TextChoices):
        USER = "USER", "User"
        ANNOUNCEMENT = "ANNOUNCEMENT", "Announcement"
        TICKET = "TICKET", "Support Ticket"

    actor_id = models.IntegerField()
    actor_username = models.CharField(max_length=100)
    target_type = models.CharField(
        max_length=20,
        choices=TargetType.choices,
        default=TargetType.USER,
    )
    target_id = models.IntegerField()
    target_username = models.CharField(max_length=100)
    action = models.CharField(max_length=32, db_index=True)
    previous_value = models.CharField(max_length=24)
    new_value = models.CharField(max_length=24)
    reason = models.CharField(max_length=500, blank=True, default="")
    created_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        db_table = "humanon_admin_activities"
        ordering = ["-created_at", "-id"]
        indexes = [models.Index(fields=["created_at", "id"])]

    def __str__(self) -> str:
        return f"{self.actor_username} {self.action} -> {self.target_username}"
