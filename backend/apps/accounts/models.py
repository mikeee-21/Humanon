from django.contrib.auth.models import AbstractUser
from django.db import models


class User(AbstractUser):
    class Role(models.TextChoices):
        STUDENT = "STUDENT", "Student"
        ADMIN = "ADMIN", "Admin"

    class AccountMode(models.TextChoices):
        STUDENT = "STUDENT", "Student / Academic"
        GENERAL = "GENERAL", "Personal / Work"

    class Theme(models.TextChoices):
        LIGHT = "light", "Light"
        DARK = "dark", "Dark"

    email = models.EmailField(unique=True)
    middle_name = models.CharField(max_length=60, blank=True, default="")
    date_of_birth = models.DateField(null=True, blank=True)
    avatar = models.ImageField(upload_to="avatars/%Y/%m/", null=True, blank=True)

    role = models.CharField(
        max_length=20,
        choices=Role.choices,
        default=Role.STUDENT,
        db_index=True,
    )
    account_mode = models.CharField(
        max_length=20,
        choices=AccountMode.choices,
        default=AccountMode.STUDENT,
        db_index=True,
    )

    # Academic & Personal/Work profile (used for targeted announcements & workspace personalization)
    course = models.CharField(max_length=100, blank=True, default="")
    year_level = models.CharField(max_length=50, blank=True, default="")
    occupation = models.CharField(max_length=100, blank=True, default="")

    # Preferences & Settings
    theme = models.CharField(max_length=20, choices=Theme.choices, default=Theme.LIGHT)
    enable_reminders = models.BooleanField(default=True)
    reminder_hours = models.PositiveIntegerField(default=48)
    default_estimated_minutes = models.PositiveIntegerField(default=60)
    browser_notifications = models.BooleanField(default=False)
    timezone = models.CharField(max_length=64, default="Asia/Manila")

    class Meta:
        db_table = "humanon_users"
        ordering = ["-date_joined"]

    @property
    def display_name(self) -> str:
        parts = [self.first_name, self.middle_name, self.last_name]
        full = " ".join(p.strip() for p in parts if p and p.strip())
        return full or self.username

    @property
    def short_name(self) -> str:
        parts = [self.first_name, self.last_name]
        full = " ".join(p.strip() for p in parts if p and p.strip())
        return full or self.username

    @property
    def avatar_initial(self) -> str:
        base = self.first_name or self.username or "U"
        return base[0].upper()

    @property
    def is_student(self) -> bool:
        return self.role == self.Role.STUDENT

    @property
    def is_general_mode(self) -> bool:
        return self.account_mode == self.AccountMode.GENERAL

    @property
    def is_admin_role(self) -> bool:
        return self.role == self.Role.ADMIN

    def __str__(self) -> str:
        return f"{self.username} ({self.role})"


class DevicePushToken(models.Model):
    class Platform(models.TextChoices):
        IOS = "ios", "iOS"
        ANDROID = "android", "Android"
        WEB = "web", "Web"

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="push_tokens")
    expo_push_token = models.CharField(max_length=255, unique=True)
    platform = models.CharField(max_length=16, choices=Platform.choices, default=Platform.ANDROID)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "humanon_device_push_tokens"

    def __str__(self) -> str:
        return f"{self.user.username} ({self.platform})"
