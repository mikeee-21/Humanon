from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from apps.academics.models import ClassSchedule, StudySession, Subject, Task
from apps.academics.services import sanitize_subtasks
from apps.accounts.forms import USERNAME_RE, validate_dob, validate_password_strength
from apps.accounts.models import DevicePushToken, User
from apps.notifications.models import Announcement, Notification
from apps.support.models import SupportMessage, SupportTicket


class UserSerializer(serializers.ModelSerializer):
    display_name = serializers.ReadOnlyField()
    short_name = serializers.ReadOnlyField()
    avatar_url = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "email",
            "first_name",
            "middle_name",
            "last_name",
            "display_name",
            "short_name",
            "date_of_birth",
            "avatar_url",
            "role",
            "account_mode",
            "is_active",
            "course",
            "year_level",
            "occupation",
            "theme",
            "enable_reminders",
            "reminder_hours",
            "default_estimated_minutes",
            "browser_notifications",
            "timezone",
            "date_joined",
        ]
        read_only_fields = ["id", "role", "is_active", "date_joined"]

    def get_avatar_url(self, obj):
        if not obj.avatar:
            return None
        request = self.context.get("request")
        return request.build_absolute_uri(obj.avatar.url) if request else obj.avatar.url


class RegisterSerializer(serializers.Serializer):
    account_mode = serializers.ChoiceField(
        choices=User.AccountMode.choices,
        required=False,
        default=User.AccountMode.STUDENT,
    )
    first_name = serializers.CharField(max_length=60)
    middle_name = serializers.CharField(max_length=60, required=False, allow_blank=True, default="")
    last_name = serializers.CharField(max_length=60)
    date_of_birth = serializers.DateField()
    course = serializers.CharField(max_length=100, required=False, allow_blank=True, default="")
    year_level = serializers.CharField(max_length=50, required=False, allow_blank=True, default="")
    occupation = serializers.CharField(max_length=100, required=False, allow_blank=True, default="")
    username = serializers.CharField(max_length=30)
    email = serializers.EmailField(max_length=150)
    password = serializers.CharField(write_only=True, min_length=8)

    def validate_username(self, value):
        v = value.strip()
        if not USERNAME_RE.match(v):
            raise serializers.ValidationError("Username must be 3–30 characters (letters, numbers, dots, underscores).")
        if User.objects.filter(username__iexact=v).exists():
            raise serializers.ValidationError("That username is already taken.")
        return v

    def validate_email(self, value):
        v = value.strip().lower()
        if User.objects.filter(email__iexact=v).exists():
            raise serializers.ValidationError("An account with that email already exists.")
        return v

    def validate_date_of_birth(self, value):
        try:
            return validate_dob(value, required=True)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.message)

    def validate_password(self, value):
        try:
            return validate_password_strength(value)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.message)


class UserSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = [
            "account_mode",
            "theme",
            "enable_reminders",
            "reminder_hours",
            "default_estimated_minutes",
            "browser_notifications",
            "timezone",
        ]


class DevicePushTokenSerializer(serializers.ModelSerializer):
    class Meta:
        model = DevicePushToken
        fields = ["expo_push_token", "platform"]


class ClassScheduleSerializer(serializers.ModelSerializer):
    day_name = serializers.CharField(source="get_day_of_week_display", read_only=True)
    formatted_label = serializers.ReadOnlyField()

    class Meta:
        model = ClassSchedule
        fields = ["id", "day_of_week", "day_name", "start_time", "end_time", "formatted_label"]


class SubjectSerializer(serializers.ModelSerializer):
    schedules = ClassScheduleSerializer(many=True, required=False)
    schedule_summary = serializers.ReadOnlyField()
    total_tasks = serializers.IntegerField(read_only=True, default=0)
    pending_tasks = serializers.IntegerField(read_only=True, default=0)
    completed_tasks = serializers.IntegerField(read_only=True, default=0)
    overdue_tasks = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Subject
        fields = [
            "id",
            "name",
            "code",
            "color",
            "instructor",
            "semester",
            "schedule_summary",
            "schedules",
            "total_tasks",
            "pending_tasks",
            "completed_tasks",
            "overdue_tasks",
            "created_at",
            "updated_at",
        ]


class SubjectCompactSerializer(serializers.ModelSerializer):
    class Meta:
        model = Subject
        fields = ["id", "name", "code", "color"]


class TaskSerializer(serializers.ModelSerializer):
    subject_detail = SubjectCompactSerializer(source="subject", read_only=True)
    is_overdue = serializers.ReadOnlyField()
    subtasks_total = serializers.ReadOnlyField()
    subtasks_done = serializers.ReadOnlyField()

    class Meta:
        model = Task
        fields = [
            "id",
            "subject",
            "subject_detail",
            "title",
            "description",
            "task_type",
            "priority",
            "status",
            "due_date",
            "remind_at",
            "reminder_enabled",
            "estimated_minutes",
            "subtasks",
            "subtasks_total",
            "subtasks_done",
            "recurrence",
            "is_overdue",
            "completed_at",
            "deleted_at",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "completed_at", "deleted_at", "created_at", "updated_at"]

    def validate_subtasks(self, value):
        return sanitize_subtasks(value)

    def validate_subject(self, value):
        request = self.context.get("request")
        if value and request and value.user_id != request.user.id:
            raise serializers.ValidationError("Selected subject was not found.")
        return value


class StudySessionSerializer(serializers.ModelSerializer):
    task_title = serializers.CharField(source="task.title", read_only=True, default=None)
    subject_detail = SubjectCompactSerializer(source="task.subject", read_only=True, default=None)
    is_resumable = serializers.ReadOnlyField()

    class Meta:
        model = StudySession
        fields = [
            "id",
            "task",
            "task_title",
            "subject_detail",
            "duration_minutes",
            "planned_minutes",
            "remaining_seconds",
            "status",
            "is_resumable",
            "mode",
            "note",
            "completed_at",
            "created_at",
        ]
        read_only_fields = ["id", "completed_at", "created_at"]


class AnnouncementSerializer(serializers.ModelSerializer):
    status_label = serializers.ReadOnlyField()
    audience_display = serializers.ReadOnlyField()
    created_by_username = serializers.CharField(source="created_by.username", read_only=True, default=None)

    class Meta:
        model = Announcement
        fields = [
            "id",
            "title",
            "body",
            "level",
            "is_active",
            "status_label",
            "publish_at",
            "expires_at",
            "target_mode",
            "target_course",
            "target_year_level",
            "audience_display",
            "created_by_username",
            "created_at",
            "updated_at",
        ]


class NotificationSerializer(serializers.ModelSerializer):
    subject = SubjectCompactSerializer(source="task.subject", read_only=True, default=None)
    announcement_level = serializers.CharField(source="announcement.level", read_only=True, default=None)

    class Meta:
        model = Notification
        fields = [
            "id",
            "task",
            "announcement",
            "title",
            "message",
            "type",
            "announcement_level",
            "is_read",
            "is_dismissed",
            "due_date",
            "subject",
            "created_at",
        ]


class SupportSenderSerializer(serializers.ModelSerializer):
    short_name = serializers.ReadOnlyField()
    avatar_url = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ["id", "username", "short_name", "role", "email", "avatar_url"]

    def get_avatar_url(self, obj):
        if not obj.avatar:
            return None
        request = self.context.get("request")
        return request.build_absolute_uri(obj.avatar.url) if request else obj.avatar.url


class SupportMessageSerializer(serializers.ModelSerializer):
    sender = SupportSenderSerializer(read_only=True)
    attachment_url = serializers.SerializerMethodField()

    class Meta:
        model = SupportMessage
        fields = ["id", "sender", "sender_role", "body", "attachment_url", "created_at"]

    def get_attachment_url(self, obj):
        if not obj.attachment:
            return None
        request = self.context.get("request")
        return request.build_absolute_uri(obj.attachment.url) if request else obj.attachment.url


class SupportTicketSerializer(serializers.ModelSerializer):
    student = SupportSenderSerializer(read_only=True)
    messages = SupportMessageSerializer(many=True, read_only=True)
    attachment_url = serializers.SerializerMethodField()

    class Meta:
        model = SupportTicket
        fields = [
            "id",
            "student",
            "subject",
            "description",
            "attachment_url",
            "status",
            "has_unread_admin_reply",
            "resolution",
            "resolved_at",
            "messages",
            "created_at",
            "updated_at",
        ]

    def get_attachment_url(self, obj):
        if not obj.attachment:
            return None
        request = self.context.get("request")
        return request.build_absolute_uri(obj.attachment.url) if request else obj.attachment.url
