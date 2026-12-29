from django.conf import settings
from django.db import models
from django.db.models import F, Q
from django.utils import timezone


class Subject(models.Model):
    class Semester(models.TextChoices):
        FIRST = "1st Semester", "1st Semester"
        SECOND = "2nd Semester", "2nd Semester"
        YEAR_ROUND = "Year-Round", "Year-Round / Ongoing"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="subjects",
    )
    name = models.CharField(max_length=100)
    code = models.CharField(max_length=30, blank=True, default="")
    color = models.CharField(max_length=20, default="#4f46e5")
    instructor = models.CharField(max_length=100, blank=True, default="")
    semester = models.CharField(
        max_length=30,
        choices=Semester.choices,
        default=Semester.FIRST,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "humanon_subjects"
        ordering = ["name"]
        indexes = [models.Index(fields=["user", "semester"])]

    @property
    def schedule_summary(self) -> str:
        slots = list(self.schedules.all())
        return ", ".join(slot.formatted_label for slot in slots)

    def __str__(self) -> str:
        return f"{self.name} ({self.code})" if self.code else self.name


class ClassSchedule(models.Model):
    class DayOfWeek(models.IntegerChoices):
        MONDAY = 0, "Monday"
        TUESDAY = 1, "Tuesday"
        WEDNESDAY = 2, "Wednesday"
        THURSDAY = 3, "Thursday"
        FRIDAY = 4, "Friday"
        SATURDAY = 5, "Saturday"
        SUNDAY = 6, "Sunday"

    subject = models.ForeignKey(
        Subject,
        on_delete=models.CASCADE,
        related_name="schedules",
    )
    day_of_week = models.PositiveSmallIntegerField(choices=DayOfWeek.choices)
    start_time = models.TimeField()
    end_time = models.TimeField()

    class Meta:
        db_table = "humanon_class_schedules"
        ordering = ["day_of_week", "start_time"]
        constraints = [
            models.CheckConstraint(
                condition=Q(end_time__gt=F("start_time")),
                name="class_schedule_end_after_start",
            )
        ]

    @property
    def formatted_label(self) -> str:
        day_name = self.get_day_of_week_display()
        start_str = self.start_time.strftime("%I:%M %p").lstrip("0")
        end_str = self.end_time.strftime("%I:%M %p").lstrip("0")
        return f"{day_name} {start_str} - {end_str}"

    def __str__(self) -> str:
        return f"{self.subject.name}: {self.formatted_label}"


class ActiveTaskManager(models.Manager):
    def get_queryset(self):
        return super().get_queryset().filter(deleted_at__isnull=True)


class Task(models.Model):
    class TaskType(models.TextChoices):
        ASSIGNMENT = "ASSIGNMENT", "Assignment"
        QUIZ = "QUIZ", "Quiz"
        EXAM = "EXAM", "Exam"
        PROJECT = "PROJECT", "Project"
        WORK = "WORK", "Work"
        PERSONAL = "PERSONAL", "Personal"
        MEETING = "MEETING", "Meeting"
        ERRAND = "ERRAND", "Errand"
        HABIT = "HABIT", "Habit / Health"
        OTHERS = "OTHERS", "Others"

    class Priority(models.IntegerChoices):
        LOW = 1, "Low"
        MEDIUM = 2, "Medium"
        HIGH = 3, "High"

    class Status(models.TextChoices):
        PENDING = "PENDING", "To Do"
        IN_PROGRESS = "IN_PROGRESS", "In Progress"
        COMPLETED = "COMPLETED", "Done"

    class Recurrence(models.TextChoices):
        NONE = "NONE", "Does not repeat"
        DAILY = "DAILY", "Daily"
        WEEKLY = "WEEKLY", "Weekly"
        MONTHLY = "MONTHLY", "Monthly"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="tasks",
    )
    subject = models.ForeignKey(
        Subject,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="tasks",
    )
    title = models.CharField(max_length=200)
    description = models.TextField(blank=True, default="")
    task_type = models.CharField(
        max_length=30,
        choices=TaskType.choices,
        default=TaskType.ASSIGNMENT,
    )
    priority = models.PositiveSmallIntegerField(
        choices=Priority.choices,
        default=Priority.MEDIUM,
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PENDING,
        db_index=True,
    )
    due_date = models.DateTimeField(null=True, blank=True, db_index=True)
    remind_at = models.DateTimeField(null=True, blank=True, db_index=True)
    reminder_enabled = models.BooleanField(default=True)
    estimated_minutes = models.PositiveIntegerField(default=0)
    subtasks = models.JSONField(default=list, blank=True)
    recurrence = models.CharField(
        max_length=20,
        choices=Recurrence.choices,
        default=Recurrence.NONE,
    )
    completed_at = models.DateTimeField(null=True, blank=True)
    deleted_at = models.DateTimeField(null=True, blank=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = ActiveTaskManager()
    all_objects = models.Manager()

    class Meta:
        db_table = "humanon_tasks"
        ordering = ["due_date"]
        indexes = [
            models.Index(fields=["user", "status", "due_date"]),
            models.Index(fields=["user", "deleted_at"]),
        ]

    @property
    def is_overdue(self) -> bool:
        return bool(self.due_date and self.status != self.Status.COMPLETED and self.due_date < timezone.now())

    @property
    def subtasks_total(self) -> int:
        return len(self.subtasks) if isinstance(self.subtasks, list) else 0

    @property
    def subtasks_done(self) -> int:
        if not isinstance(self.subtasks, list):
            return 0
        return sum(1 for item in self.subtasks if isinstance(item, dict) and item.get("done"))

    def soft_delete(self):
        self.deleted_at = timezone.now()
        self.save(update_fields=["deleted_at", "updated_at"])

    def restore(self):
        self.deleted_at = None
        self.save(update_fields=["deleted_at", "updated_at"])

    def __str__(self) -> str:
        return self.title


class StudySession(models.Model):
    class Mode(models.TextChoices):
        FOCUS = "FOCUS", "Study"
        BREAK = "BREAK", "Break"

    class SessionStatus(models.TextChoices):
        COMPLETED = "COMPLETED", "Completed"
        PARTIAL = "PARTIAL", "Partial (Resumable)"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="study_sessions",
    )
    task = models.ForeignKey(
        Task,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="study_sessions",
    )
    duration_minutes = models.PositiveIntegerField(default=25)
    planned_minutes = models.PositiveIntegerField(default=25)
    remaining_seconds = models.PositiveIntegerField(default=0)
    status = models.CharField(
        max_length=20,
        choices=SessionStatus.choices,
        default=SessionStatus.COMPLETED,
    )
    mode = models.CharField(
        max_length=20,
        choices=Mode.choices,
        default=Mode.FOCUS,
    )
    note = models.CharField(max_length=200, blank=True, default="")
    completed_at = models.DateTimeField(default=timezone.now, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "humanon_study_sessions"
        ordering = ["-completed_at"]
        indexes = [models.Index(fields=["user", "mode", "completed_at"])]

    @property
    def is_resumable(self) -> bool:
        return self.status == self.SessionStatus.PARTIAL and self.remaining_seconds > 0

    def __str__(self) -> str:
        return f"{self.user.username} - {self.mode} ({self.duration_minutes}m)"
