from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin

from .models import DevicePushToken, User


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    list_display = ("username", "email", "role", "course", "year_level", "is_active", "date_joined")
    list_filter = ("role", "is_active", "theme")
    fieldsets = BaseUserAdmin.fieldsets + (
        (
            "Humanon Profile",
            {
                "fields": (
                    "middle_name",
                    "date_of_birth",
                    "avatar",
                    "role",
                    "course",
                    "year_level",
                    "theme",
                    "enable_reminders",
                    "reminder_hours",
                    "default_estimated_minutes",
                    "browser_notifications",
                    "timezone",
                )
            },
        ),
    )


@admin.register(DevicePushToken)
class DevicePushTokenAdmin(admin.ModelAdmin):
    list_display = ("user", "platform", "is_active", "updated_at")
    list_filter = ("platform", "is_active")
