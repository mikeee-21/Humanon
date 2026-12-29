from calendar import monthrange
from datetime import datetime, time, timedelta
import re
from typing import Iterable

from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone

from .models import ClassSchedule, StudySession, Subject, Task

DAY_NAME_TO_INT = {
    "monday": 0,
    "tuesday": 1,
    "wednesday": 2,
    "thursday": 3,
    "friday": 4,
    "saturday": 5,
    "sunday": 6,
}

INT_TO_DAY_NAME = {v: k.capitalize() for k, v in DAY_NAME_TO_INT.items()}

SLOT_RE = re.compile(
    r"^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s+(.+?)\s*-\s*(.+)$",
    re.IGNORECASE,
)
TIME_12H_RE = re.compile(r"^(\d{1,2}):(\d{2})\s*(AM|PM)$", re.IGNORECASE)


def normalize_semester(value: str) -> str:
    s = str(value or "").strip().lower()
    if "year" in s or "ongoing" in s or "general" in s:
        return Subject.Semester.YEAR_ROUND
    return Subject.Semester.SECOND if "2" in s else Subject.Semester.FIRST


def parse_time_12h(value: str) -> time | None:
    m = TIME_12H_RE.match(str(value or "").strip())
    if not m:
        return None
    hr = int(m.group(1))
    minute = int(m.group(2))
    period = m.group(3).upper()
    if hr < 1 or hr > 12 or minute < 0 or minute > 59:
        return None
    hr24 = hr % 12 + (12 if period == "PM" else 0)
    return time(hour=hr24, minute=minute)


def parse_legacy_schedule_string(schedule_str: str) -> list[dict]:
    """Parse legacy 'Monday 9:00 AM - 10:30 AM, Wednesday ...' into structured slots."""
    if not schedule_str:
        return []
    slots = []
    for part in str(schedule_str).split(","):
        part = part.strip()
        if not part:
            continue
        m = SLOT_RE.match(part)
        if not m:
            continue
        day_int = DAY_NAME_TO_INT[m.group(1).lower()]
        start_t = parse_time_12h(m.group(2))
        end_t = parse_time_12h(m.group(3))
        if start_t and end_t and end_t > start_t:
            slots.append({"day_of_week": day_int, "start_time": start_t, "end_time": end_t})
    return slots


def validate_schedule_slots(
    *,
    user,
    semester: str,
    slots: Iterable[dict],
    exclude_subject_id: int | None = None,
) -> list[dict]:
    """Validate incoming schedule slots against themselves and existing subjects in the same semester."""
    clean_slots = []
    target_sem = normalize_semester(semester)

    for raw in slots:
        day = int(raw["day_of_week"])
        if day < 0 or day > 6:
            raise ValidationError("Invalid day of week.")
        start_t = raw["start_time"]
        end_t = raw["end_time"]
        if isinstance(start_t, str):
            start_t = time.fromisoformat(start_t)
        if isinstance(end_t, str):
            end_t = time.fromisoformat(end_t)
        if end_t <= start_t:
            raise ValidationError("Class End time must be later than Class Start time.")
        clean_slots.append({"day_of_week": day, "start_time": start_t, "end_time": end_t})

    # 1. Check intra-subject overlaps
    for i in range(len(clean_slots)):
        for j in range(i + 1, len(clean_slots)):
            a, b = clean_slots[i], clean_slots[j]
            if a["day_of_week"] == b["day_of_week"] and a["start_time"] < b["end_time"] and b["start_time"] < a["end_time"]:
                day_label = INT_TO_DAY_NAME[a["day_of_week"]]
                raise ValidationError(
                    f"Two class times overlap on {day_label} "
                    f"({a['start_time'].strftime('%I:%M %p').lstrip('0')} - {a['end_time'].strftime('%I:%M %p').lstrip('0')})."
                )

    # 2. Check cross-subject overlaps within same semester
    existing_qs = ClassSchedule.objects.filter(
        subject__user=user,
        subject__semester=target_sem,
    ).select_related("subject")
    if exclude_subject_id is not None:
        existing_qs = existing_qs.exclude(subject_id=exclude_subject_id)

    for incoming in clean_slots:
        conflict = existing_qs.filter(
            day_of_week=incoming["day_of_week"],
            start_time__lt=incoming["end_time"],
            end_time__gt=incoming["start_time"],
        ).first()
        if conflict:
            raise ValidationError(
                f'Schedule conflict in {target_sem} with "{conflict.subject.name}" on '
                f"{conflict.formatted_label}."
            )

    return clean_slots


@transaction.atomic
def save_subject_with_schedules(
    *,
    user,
    subject: Subject | None = None,
    name: str,
    code: str = "",
    color: str = "#4f46e5",
    instructor: str = "",
    semester: str = Subject.Semester.FIRST,
    slots: list[dict] | None = None,
) -> Subject:
    clean_name = str(name or "").strip()
    if len(clean_name) < 2:
        raise ValidationError("Subject name must be at least 2 characters.")
    clean_semester = normalize_semester(semester)
    clean_color = color if re.match(r"^#[0-9a-fA-F]{6}$", str(color or "")) else "#4f46e5"

    validated_slots = None
    if slots is not None:
        validated_slots = validate_schedule_slots(
            user=user,
            semester=clean_semester,
            slots=slots,
            exclude_subject_id=subject.id if subject else None,
        )

    if subject is None:
        subject = Subject.objects.create(
            user=user,
            name=clean_name[:100],
            code=str(code or "").strip()[:30],
            color=clean_color,
            instructor=str(instructor or "").strip()[:100],
            semester=clean_semester,
        )
    else:
        subject.name = clean_name[:100]
        subject.code = str(code or "").strip()[:30]
        subject.color = clean_color
        subject.instructor = str(instructor or "").strip()[:100]
        subject.semester = clean_semester
        subject.save()

    if validated_slots is not None:
        subject.schedules.all().delete()
        ClassSchedule.objects.bulk_create(
            [
                ClassSchedule(
                    subject=subject,
                    day_of_week=s["day_of_week"],
                    start_time=s["start_time"],
                    end_time=s["end_time"],
                )
                for s in validated_slots
            ]
        )

    return subject


def sanitize_subtasks(raw_subtasks) -> list[dict]:
    if not isinstance(raw_subtasks, list):
        return []
    cleaned = []
    for idx, item in enumerate(raw_subtasks):
        if not isinstance(item, dict):
            continue
        title = str(item.get("title", "")).strip()[:160]
        if not title:
            continue
        cleaned.append(
            {
                "id": str(item.get("id") or f"sub-{idx + 1}"),
                "title": title,
                "done": bool(item.get("done", False)),
            }
        )
    return cleaned


def compute_next_due_date(current_due: datetime, recurrence: str) -> datetime:
    if recurrence == Task.Recurrence.DAILY:
        return current_due + timedelta(days=1)
    if recurrence == Task.Recurrence.WEEKLY:
        return current_due + timedelta(days=7)
    if recurrence == Task.Recurrence.MONTHLY:
        year = current_due.year + (1 if current_due.month == 12 else 0)
        month = 1 if current_due.month == 12 else current_due.month + 1
        day = min(current_due.day, monthrange(year, month)[1])
        return current_due.replace(year=year, month=month, day=day)
    return current_due


def spawn_next_recurring_task(task: Task) -> Task | None:
    if not task.recurrence or task.recurrence == Task.Recurrence.NONE:
        return None
    reset_subs = [{**s, "done": False} for s in (task.subtasks or []) if isinstance(s, dict)]
    base_due = task.due_date or timezone.now()
    next_due = compute_next_due_date(base_due, task.recurrence)
    next_remind = None
    if task.remind_at:
        if task.due_date:
            offset = task.due_date - task.remind_at
            next_remind = next_due - offset
        else:
            next_remind = compute_next_due_date(task.remind_at, task.recurrence)
    return Task.objects.create(
        user=task.user,
        subject=task.subject,
        title=task.title,
        description=task.description,
        task_type=task.task_type,
        priority=task.priority,
        status=Task.Status.PENDING,
        due_date=next_due,
        remind_at=next_remind,
        reminder_enabled=task.reminder_enabled,
        estimated_minutes=task.estimated_minutes,
        subtasks=reset_subs,
        recurrence=task.recurrence,
        completed_at=None,
    )


@transaction.atomic
def update_task_status(task: Task, new_status: str) -> tuple[Task, bool]:
    was_completed = task.status == Task.Status.COMPLETED
    task.status = new_status
    if new_status == Task.Status.COMPLETED and not was_completed:
        task.completed_at = timezone.now()
    elif new_status != Task.Status.COMPLETED:
        task.completed_at = None
    task.save(update_fields=["status", "completed_at", "updated_at"])

    spawned = False
    if not was_completed and new_status == Task.Status.COMPLETED and task.recurrence != Task.Recurrence.NONE:
        spawn_next_recurring_task(task)
        spawned = True
    return task, spawned


def get_study_suggestions(user, limit: int = 4) -> list[Task]:
    """Rank active tasks by urgency: due_date minus (priority * 12 hours); undated tasks follow by priority."""
    active = list(
        Task.objects.filter(user=user)
        .exclude(status=Task.Status.COMPLETED)
        .select_related("subject")
    )
    far_future = (timezone.now() + timedelta(days=3650)).timestamp()
    active.sort(
        key=lambda t: (
            (t.due_date.timestamp() if t.due_date else far_future) - (t.priority * 12 * 3600)
        )
    )
    return active[:limit]


def calculate_streak_days(dates: Iterable[datetime]) -> int:
    active_days = {timezone.localtime(dt).date() for dt in dates if dt}
    if not active_days:
        return 0
    cursor = timezone.localdate()
    if cursor not in active_days:
        cursor -= timedelta(days=1)
    streak = 0
    while cursor in active_days:
        streak += 1
        cursor -= timedelta(days=1)
    return streak


def get_focus_summary(user) -> dict:
    sessions = list(
        StudySession.objects.filter(user=user, mode=StudySession.Mode.FOCUS)
        .select_related("task__subject")
        .order_by("-completed_at")[:200]
    )
    today = timezone.localdate()
    week_ago = timezone.now() - timedelta(days=7)

    today_minutes = sum(
        s.duration_minutes for s in sessions if timezone.localtime(s.completed_at).date() == today
    )
    week_minutes = sum(s.duration_minutes for s in sessions if s.completed_at >= week_ago)
    streak_days = calculate_streak_days([s.completed_at for s in sessions])

    return {
        "today_minutes": today_minutes,
        "week_minutes": week_minutes,
        "streak_days": streak_days,
        "total_sessions": len(sessions),
    }
