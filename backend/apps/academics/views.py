import csv
from datetime import datetime, time, timedelta
import json

from django.contrib import messages
from django.core.exceptions import ValidationError
from django.core.paginator import Paginator
from django.db.models import Count, F, Q
from django.http import HttpResponse, JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from django.views.decorators.http import require_POST

from apps.accounts.decorators import student_required
from apps.accounts.workspace import get_workspace_labels
from apps.analytics.services import get_student_analytics_summary
from apps.notifications.services import sync_student_notifications
from .models import ClassSchedule, StudySession, Subject, Task
from .services import (
    get_focus_summary,
    get_study_suggestions,
    sanitize_subtasks,
    save_subject_with_schedules,
    update_task_status,
)

SWATCHES = [
    "#4f46e5", "#2563eb", "#0ea5e9", "#06b6d4",
    "#10b981", "#84cc16", "#f59e0b", "#f97316",
    "#ef4444", "#ec4899", "#8b5cf6", "#334155",
]


def _parse_due_datetime(raw: str):
    if not raw:
        return None
    dt = parse_datetime(raw)
    if dt is None:
        try:
            dt = datetime.fromisoformat(raw)
        except ValueError:
            return None
    if timezone.is_naive(dt):
        dt = timezone.make_aware(dt, timezone.get_current_timezone())
    return dt


@student_required
def dashboard_view(request):
    sync_student_notifications(request.user)
    ws = get_workspace_labels(request.user)
    now = timezone.now()
    today = timezone.localdate()
    start_of_today = timezone.make_aware(datetime.combine(today, time.min))
    end_of_today = timezone.make_aware(datetime.combine(today, time.max))
    end_of_week = start_of_today + timedelta(days=7)

    tasks_qs = Task.objects.filter(user=request.user).select_related("subject")
    total_tasks = tasks_qs.count()
    completed_tasks = tasks_qs.filter(status=Task.Status.COMPLETED).count()
    active_qs = tasks_qs.exclude(status=Task.Status.COMPLETED)
    pending_tasks = active_qs.count()
    overdue_tasks = active_qs.filter(due_date__isnull=False, due_date__lt=now).count()
    completion_pct = round((completed_tasks / total_tasks) * 100) if total_tasks else 0

    due_today = active_qs.filter(due_date__range=(start_of_today, end_of_today)).count()
    due_week = active_qs.filter(due_date__range=(start_of_today, end_of_week)).count()

    subjects = (
        Subject.objects.filter(user=request.user)
        .prefetch_related("schedules")
        .annotate(
            pending_count=Count(
                "tasks",
                filter=Q(tasks__deleted_at__isnull=True) & ~Q(tasks__status=Task.Status.COMPLETED),
            )
        )[:6]
    )
    all_subjects = Subject.objects.filter(user=request.user).order_by("name")
    suggestions = get_study_suggestions(request.user, limit=4)
    upcoming = active_qs.order_by(F("due_date").asc(nulls_last=True), "-priority")[:6]
    has_focus = StudySession.objects.filter(user=request.user).exists()
    show_onboarding = (all_subjects.count() == 0) or (total_tasks == 0)

    return render(
        request,
        "academics/dashboard.html",
        {
            "page_title": "Dashboard",
            "page_subtitle": ws["dashboard_subtitle"],
            "stat_total": total_tasks,
            "stat_pending": pending_tasks,
            "stat_overdue": overdue_tasks,
            "stat_completed": completed_tasks,
            "completion_pct": completion_pct,
            "due_today": due_today,
            "due_week": due_week,
            "subjects": subjects,
            "all_subjects": all_subjects,
            "suggestions": suggestions,
            "upcoming_tasks": upcoming,
            "show_onboarding": show_onboarding,
            "onboarding_has_groups": all_subjects.count() > 0,
            "onboarding_has_tasks": total_tasks > 0,
            "onboarding_has_focus": has_focus,
        },
    )


@student_required
def tasks_list_view(request):
    now = timezone.now()
    today = timezone.localdate()
    start_of_today = timezone.make_aware(datetime.combine(today, time.min))
    end_of_today = timezone.make_aware(datetime.combine(today, time.max))
    end_of_week = start_of_today + timedelta(days=7)

    quick = request.GET.get("quick", "ALL").upper()
    view_mode = request.GET.get("view", request.session.get("humanon_tasks_view", "LIST")).upper()
    if view_mode in ("LIST", "KANBAN"):
        request.session["humanon_tasks_view"] = view_mode

    q = request.GET.get("q", "").strip()
    subject_id = request.GET.get("subject_id", "").strip()
    priority = request.GET.get("priority", "").strip()
    status_filter = request.GET.get("status", "").strip()
    sort = request.GET.get("sort", "due_date").strip()

    base_active = Task.objects.filter(user=request.user).select_related("subject")
    if q:
        base_active = base_active.filter(Q(title__icontains=q) | Q(description__icontains=q))
    if subject_id.isdigit():
        base_active = base_active.filter(subject_id=int(subject_id))
    if priority in ("1", "2", "3"):
        base_active = base_active.filter(priority=int(priority))
    if status_filter == "OVERDUE":
        base_active = base_active.exclude(status=Task.Status.COMPLETED).filter(due_date__isnull=False, due_date__lt=now)
    elif status_filter in (Task.Status.PENDING, Task.Status.IN_PROGRESS, Task.Status.COMPLETED):
        base_active = base_active.filter(status=status_filter)

    trash_qs = Task.all_objects.filter(user=request.user, deleted_at__isnull=False).select_related("subject")

    counts = {
        "ALL": base_active.count(),
        "TODAY": base_active.exclude(status=Task.Status.COMPLETED)
        .filter(due_date__range=(start_of_today, end_of_today))
        .count(),
        "WEEK": base_active.exclude(status=Task.Status.COMPLETED)
        .filter(due_date__range=(start_of_today, end_of_week))
        .count(),
        "OVERDUE": base_active.exclude(status=Task.Status.COMPLETED).filter(due_date__isnull=False, due_date__lt=now).count(),
        "COMPLETED": base_active.filter(status=Task.Status.COMPLETED).count(),
        "TRASH": trash_qs.count(),
    }

    if quick == "TRASH":
        qs = trash_qs.order_by("-deleted_at")
    else:
        qs = base_active
        if quick == "TODAY":
            qs = qs.exclude(status=Task.Status.COMPLETED).filter(due_date__range=(start_of_today, end_of_today))
        elif quick == "WEEK":
            qs = qs.exclude(status=Task.Status.COMPLETED).filter(due_date__range=(start_of_today, end_of_week))
        elif quick == "OVERDUE":
            qs = qs.exclude(status=Task.Status.COMPLETED).filter(due_date__isnull=False, due_date__lt=now)
        elif quick == "COMPLETED":
            qs = qs.filter(status=Task.Status.COMPLETED)

        order_map = {
            "due_date": [F("due_date").asc(nulls_last=True), "-priority"],
            "-priority": ["-priority", F("due_date").asc(nulls_last=True)],
            "priority": ["priority", F("due_date").asc(nulls_last=True)],
        }
        qs = qs.order_by(*order_map.get(sort, [F("due_date").asc(nulls_last=True), "-priority"]))

    paginator = Paginator(qs, 24)
    page_obj = paginator.get_page(request.GET.get("page", 1))
    all_subjects = Subject.objects.filter(user=request.user).order_by("name")

    kanban_columns = [
        {"status": Task.Status.PENDING, "label": "To Do", "dot": "bg-slate-400", "tasks": []},
        {"status": Task.Status.IN_PROGRESS, "label": "In Progress", "dot": "bg-amber-500", "tasks": []},
        {"status": Task.Status.COMPLETED, "label": "Done", "dot": "bg-emerald-500", "tasks": []},
    ]
    if quick != "TRASH" and view_mode == "KANBAN":
        col_map = {c["status"]: c["tasks"] for c in kanban_columns}
        for t in qs[:100]:
            if t.status in col_map:
                col_map[t.status].append(t)

    task_subtasks_map = {str(t.id): (t.subtasks or []) for t in page_obj.object_list}
    if quick != "TRASH" and view_mode == "KANBAN":
        for c in kanban_columns:
            for t in c["tasks"]:
                task_subtasks_map[str(t.id)] = t.subtasks or []

    return render(
        request,
        "academics/tasks.html",
        {
            "page_title": "My Tasks",
            "page_subtitle": "Add tasks, organize priorities, or switch between List and Board view",
            "page_obj": page_obj,
            "tasks": page_obj.object_list,
            "task_subtasks_map": task_subtasks_map,
            "kanban_columns": kanban_columns,
            "counts": counts,
            "quick": quick,
            "view_mode": view_mode,
            "q": q,
            "subject_id": subject_id,
            "priority": priority,
            "status_filter": status_filter,
            "sort": sort,
            "all_subjects": all_subjects,
        },
    )


@student_required
@require_POST
def task_save_view(request):
    task_id = request.POST.get("task_id", "").strip()
    title = request.POST.get("title", "").strip()
    description = request.POST.get("description", "").strip()[:2000]
    task_type = request.POST.get("task_type", Task.TaskType.ASSIGNMENT)
    priority = int(request.POST.get("priority") or 2)
    status = request.POST.get("status", Task.Status.PENDING)
    recurrence = request.POST.get("recurrence", Task.Recurrence.NONE)
    subject_id = request.POST.get("subject_id", "").strip()
    due_raw = request.POST.get("due_date", "").strip()
    remind_mode = request.POST.get("reminder_mode", "DEFAULT").strip().upper()
    remind_raw = request.POST.get("remind_at", "").strip()
    est_hours = int(request.POST.get("est_hours") or 0)
    est_mins = int(request.POST.get("est_minutes") or 0)
    subtasks_json = request.POST.get("subtasks_json", "[]")

    next_url = request.POST.get("next") or request.META.get("HTTP_REFERER") or "/tasks/"

    if len(title) < 2:
        messages.error(request, "Task title must be at least 2 characters.")
        return redirect(next_url)

    due_dt = _parse_due_datetime(due_raw) if due_raw else None
    if due_raw and not due_dt:
        messages.error(request, "Please choose a valid due date and time.")
        return redirect(next_url)

    if due_dt and not task_id and status == Task.Status.PENDING and due_dt < timezone.now() - timedelta(minutes=1):
        messages.error(request, "Due date and time cannot be in the past for a new To Do task.")
        return redirect(next_url)

    reminder_enabled = remind_mode != "OFF"
    remind_dt = None
    if reminder_enabled:
        if remind_mode == "CUSTOM" and remind_raw:
            remind_dt = _parse_due_datetime(remind_raw)
            if not remind_dt:
                messages.error(request, "Please choose a valid custom reminder date and time.")
                return redirect(next_url)
        elif remind_mode == "15M" and due_dt:
            remind_dt = due_dt - timedelta(minutes=15)
        elif remind_mode == "1H" and due_dt:
            remind_dt = due_dt - timedelta(hours=1)
        elif remind_mode == "1D" and due_dt:
            remind_dt = due_dt - timedelta(days=1)

    subject = None
    if subject_id.isdigit():
        subject = Subject.objects.filter(id=int(subject_id), user=request.user).first()

    try:
        subtasks = sanitize_subtasks(json.loads(subtasks_json))
    except json.JSONDecodeError:
        subtasks = []

    total_mins = max(0, min(1440, est_hours * 60 + est_mins))
    valid_types = {c[0] for c in Task.TaskType.choices}
    valid_statuses = {c[0] for c in Task.Status.choices}
    valid_recurrence = {c[0] for c in Task.Recurrence.choices}

    task_type = task_type if task_type in valid_types else Task.TaskType.ASSIGNMENT
    status = status if status in valid_statuses else Task.Status.PENDING
    recurrence = recurrence if recurrence in valid_recurrence else Task.Recurrence.NONE
    priority = min(3, max(1, priority))

    if task_id.isdigit():
        task = get_object_or_404(Task, id=int(task_id), user=request.user)
        task.title = title[:200]
        task.description = description
        task.task_type = task_type
        task.priority = priority
        task.subject = subject
        task.due_date = due_dt
        task.remind_at = remind_dt
        task.reminder_enabled = reminder_enabled
        task.estimated_minutes = total_mins
        task.subtasks = subtasks
        task.recurrence = recurrence
        task.save()
        _, spawned = update_task_status(task, status)
        messages.success(
            request,
            "Task updated! Next recurring task created." if spawned else "Task updated!",
        )
    else:
        Task.objects.create(
            user=request.user,
            subject=subject,
            title=title[:200],
            description=description,
            task_type=task_type,
            priority=priority,
            status=status,
            due_date=due_dt,
            remind_at=remind_dt,
            reminder_enabled=reminder_enabled,
            estimated_minutes=total_mins,
            subtasks=subtasks,
            recurrence=recurrence,
            completed_at=timezone.now() if status == Task.Status.COMPLETED else None,
        )
        messages.success(request, "Task saved!")

    return redirect(next_url)


@student_required
@require_POST
def task_toggle_view(request, task_id: int):
    task = get_object_or_404(Task, id=task_id, user=request.user)
    next_status = (
        Task.Status.PENDING if task.status == Task.Status.COMPLETED else Task.Status.COMPLETED
    )
    _, spawned = update_task_status(task, next_status)
    if request.headers.get("X-Requested-With") == "XMLHttpRequest":
        return JsonResponse({"status": task.status, "spawned_next": spawned})
    messages.success(
        request,
        "Task completed! Next recurring task created."
        if spawned
        else ("Task marked done!" if next_status == Task.Status.COMPLETED else "Task reopened."),
    )
    return redirect(request.META.get("HTTP_REFERER") or "academics:tasks")


@student_required
@require_POST
def task_status_view(request, task_id: int):
    task = get_object_or_404(Task, id=task_id, user=request.user)
    if request.content_type == "application/json":
        payload = json.loads(request.body.decode("utf-8") or "{}")
        new_status = payload.get("status", task.status)
    else:
        new_status = request.POST.get("status", task.status)

    if new_status not in {c[0] for c in Task.Status.choices}:
        return JsonResponse({"error": "Invalid status"}, status=400)

    _, spawned = update_task_status(task, new_status)
    if request.content_type == "application/json" or request.headers.get("X-Requested-With") == "XMLHttpRequest":
        return JsonResponse({"ok": True, "status": task.status, "spawned_next": spawned})
    messages.success(request, "Task status updated.")
    return redirect(request.META.get("HTTP_REFERER") or "academics:tasks")


@student_required
@require_POST
def task_subtask_toggle_view(request, task_id: int):
    task = get_object_or_404(Task, id=task_id, user=request.user)
    payload = json.loads(request.body.decode("utf-8") or "{}")
    idx = int(payload.get("index", -1))
    done = bool(payload.get("done", False))
    subs = list(task.subtasks or [])
    if 0 <= idx < len(subs):
        subs[idx]["done"] = done
        task.subtasks = subs
        task.save(update_fields=["subtasks", "updated_at"])
        any_done = any(s.get("done") for s in subs)
        all_done = all(s.get("done") for s in subs)
        next_status = (
            Task.Status.COMPLETED if all_done else Task.Status.IN_PROGRESS if any_done else Task.Status.PENDING
        )
        _, spawned = update_task_status(task, next_status)
        return JsonResponse({"ok": True, "status": task.status, "spawned_next": spawned})
    return JsonResponse({"error": "Invalid subtask index"}, status=400)


@student_required
@require_POST
def task_delete_view(request, task_id: int):
    force = request.POST.get("force") == "true" or request.GET.get("force") == "true"
    if force:
        task = get_object_or_404(Task.all_objects, id=task_id, user=request.user)
        task.delete()
        messages.success(request, "Task permanently deleted.")
    else:
        task = get_object_or_404(Task, id=task_id, user=request.user)
        task.soft_delete()
        messages.info(request, "Task moved to Trash.")
    return redirect(request.META.get("HTTP_REFERER") or "academics:tasks")


@student_required
@require_POST
def task_restore_view(request, task_id: int):
    task = get_object_or_404(Task.all_objects, id=task_id, user=request.user, deleted_at__isnull=False)
    task.restore()
    messages.success(request, "Task restored!")
    return redirect(request.META.get("HTTP_REFERER") or "academics:tasks")


@student_required
def tasks_export_csv(request):
    tasks = Task.objects.filter(user=request.user).select_related("subject").order_by("due_date")
    response = HttpResponse(content_type="text/csv")
    response["Content-Disposition"] = 'attachment; filename="humanon-tasks.csv"'
    writer = csv.writer(response)
    writer.writerow(["Title", "Subject", "Category", "Priority", "Status", "Repeat", "Due Date", "Est. Minutes", "Notes"])
    for t in tasks:
        writer.writerow([
            t.title,
            t.subject.name if t.subject else "",
            t.get_task_type_display(),
            t.get_priority_display(),
            t.get_status_display(),
            t.get_recurrence_display(),
            timezone.localtime(t.due_date).strftime("%Y-%m-%d %I:%M %p") if t.due_date else "No deadline",
            t.estimated_minutes,
            t.description.replace("\n", " "),
        ])
    return response


@student_required
def subjects_view(request):
    now = timezone.now()
    subjects = (
        Subject.objects.filter(user=request.user)
        .prefetch_related("schedules")
        .annotate(
            total_tasks=Count("tasks", filter=Q(tasks__deleted_at__isnull=True)),
            completed_tasks=Count(
                "tasks", filter=Q(tasks__deleted_at__isnull=True, tasks__status=Task.Status.COMPLETED)
            ),
            pending_tasks=Count(
                "tasks", filter=Q(tasks__deleted_at__isnull=True) & ~Q(tasks__status=Task.Status.COMPLETED)
            ),
            overdue_tasks=Count(
                "tasks",
                filter=Q(tasks__deleted_at__isnull=True)
                & ~Q(tasks__status=Task.Status.COMPLETED)
                & Q(tasks__due_date__lt=now),
            ),
        )
        .order_by("name")
    )

    subject_cards = []
    for s in subjects:
        pct = round((s.completed_tasks / s.total_tasks) * 100) if s.total_tasks else 0
        slots_payload = [
            {
                "day_of_week": sc.day_of_week,
                "start_time": sc.start_time.strftime("%H:%M"),
                "end_time": sc.end_time.strftime("%H:%M"),
                "label": sc.formatted_label,
            }
            for sc in s.schedules.all()
        ]
        subject_cards.append({"obj": s, "pct": pct, "slots_json": json.dumps(slots_payload)})

    ws = get_workspace_labels(request.user)
    total_active = sum(s.pending_tasks for s in subjects)
    return render(
        request,
        "academics/subjects.html",
        {
            "page_title": ws["group_plural"],
            "page_subtitle": ws["group_subtitle"],
            "subject_cards": subject_cards,
            "total_subjects": len(subject_cards),
            "total_active": total_active,
            "swatches": SWATCHES,
            "day_choices": ClassSchedule.DayOfWeek.choices,
        },
    )


@student_required
@require_POST
def subject_save_view(request):
    subject_id = request.POST.get("subject_id", "").strip()
    subject = get_object_or_404(Subject, id=int(subject_id), user=request.user) if subject_id.isdigit() else None
    try:
        slots = json.loads(request.POST.get("schedules_json", "[]") or "[]")
    except json.JSONDecodeError:
        slots = []

    try:
        save_subject_with_schedules(
            user=request.user,
            subject=subject,
            name=request.POST.get("name", ""),
            code=request.POST.get("code", ""),
            color=request.POST.get("color", "#4f46e5"),
            instructor=request.POST.get("instructor", ""),
            semester=request.POST.get("semester", Subject.Semester.FIRST),
            slots=slots,
        )
        messages.success(request, "Subject updated!" if subject else "Subject added!")
    except ValidationError as exc:
        messages.error(request, exc.message)

    return redirect("academics:subjects")


@student_required
@require_POST
def subject_delete_view(request, subject_id: int):
    subject = get_object_or_404(Subject, id=subject_id, user=request.user)
    subject.delete()
    messages.success(request, "Subject removed.")
    return redirect("academics:subjects")


@student_required
def subjects_export_csv(request):
    subjects = Subject.objects.filter(user=request.user).prefetch_related("schedules").order_by("name")
    response = HttpResponse(content_type="text/csv")
    response["Content-Disposition"] = 'attachment; filename="humanon-subjects.csv"'
    writer = csv.writer(response)
    writer.writerow(["Subject Name", "Code", "Instructor", "Semester", "Class Schedule", "Color"])
    for s in subjects:
        writer.writerow([s.name, s.code, s.instructor, s.semester, s.schedule_summary, s.color])
    return response


@student_required
def calendar_view(request):
    ws = get_workspace_labels(request.user)
    all_subjects = Subject.objects.filter(user=request.user).order_by("name")
    return render(
        request,
        "academics/calendar.html",
        {
            "page_title": "Calendar & Schedule",
            "page_subtitle": ws["calendar_subtitle"],
            "all_subjects": all_subjects,
        },
    )


@student_required
def calendar_events_json(request):
    """JSON feed combining task deadlines and recurring weekly class schedules for FullCalendar."""
    tasks = Task.objects.filter(user=request.user, due_date__isnull=False).select_related("subject")
    events = []
    for t in tasks:
        is_done = t.status == Task.Status.COMPLETED
        color = "#10b981" if is_done else "#e11d48" if t.is_overdue else (t.subject.color if t.subject else "#111318")
        local_due = timezone.localtime(t.due_date)
        events.append(
            {
                "id": f"task-{t.id}",
                "title": t.title,
                "start": local_due.isoformat(),
                "end": local_due.isoformat(),
                "backgroundColor": color,
                "borderColor": color,
                "textColor": "#ffffff",
                "extendedProps": {
                    "kind": "TASK",
                    "taskId": t.id,
                    "subjectId": t.subject_id or "",
                    "subjectName": t.subject.name if t.subject else "",
                    "taskType": t.task_type,
                    "priority": t.priority,
                    "status": t.status,
                    "recurrence": t.recurrence,
                    "estimatedMinutes": t.estimated_minutes,
                    "description": t.description,
                    "subtasks": t.subtasks or [],
                    "dueLocal": local_due.strftime("%Y-%m-%dT%H:%M"),
                    "remindLocal": timezone.localtime(t.remind_at).strftime("%Y-%m-%dT%H:%M") if t.remind_at else "",
                    "reminderEnabled": t.reminder_enabled,
                    "dueTime": local_due.strftime("%I:%M %p").lstrip("0"),
                    "statusLabel": "DONE" if is_done else "OVERDUE" if t.is_overdue else t.get_status_display().upper(),
                },
            }
        )

    # FullCalendar daysOfWeek: 0=Sunday, 1=Monday..6=Saturday
    if request.GET.get("include_classes", "1") != "0":
        schedules = ClassSchedule.objects.filter(subject__user=request.user).select_related("subject")
        for sc in schedules:
            fc_day = (sc.day_of_week + 1) % 7
            events.append(
                {
                    "id": f"class-{sc.id}",
                    "title": f"{sc.subject.name} ({sc.subject.code})" if sc.subject.code else sc.subject.name,
                    "daysOfWeek": [fc_day],
                    "startTime": sc.start_time.strftime("%H:%M:%S"),
                    "endTime": sc.end_time.strftime("%H:%M:%S"),
                    "backgroundColor": sc.subject.color or "#4f46e5",
                    "borderColor": sc.subject.color or "#4f46e5",
                    "textColor": "#ffffff",
                    "extendedProps": {
                        "kind": "CLASS",
                        "subjectName": sc.subject.semester,
                        "dueTime": f"{sc.start_time.strftime('%I:%M %p').lstrip('0')} - {sc.end_time.strftime('%I:%M %p').lstrip('0')}",
                        "statusLabel": "CLASS",
                    },
                }
            )

    return JsonResponse(events, safe=False)


@student_required
def focus_view(request):
    summary = get_focus_summary(request.user)
    sessions = (
        StudySession.objects.filter(user=request.user)
        .select_related("task__subject")
        .order_by("-completed_at")[:20]
    )
    active_tasks = (
        Task.objects.filter(user=request.user)
        .exclude(status=Task.Status.COMPLETED)
        .select_related("subject")
        .order_by(F("due_date").asc(nulls_last=True), "-priority")
    )
    selected_task_id = request.GET.get("taskId", "")

    return render(
        request,
        "academics/focus.html",
        {
            "page_title": "Focus Timer",
            "page_subtitle": "Stay focused, take breaks, and continue unfinished sessions across devices",
            "summary": summary,
            "sessions": sessions,
            "active_tasks": active_tasks,
            "selected_task_id": selected_task_id,
        },
    )


@student_required
@require_POST
def focus_log_session_view(request):
    payload = json.loads(request.body.decode("utf-8") or "{}")
    duration = max(1, min(720, int(payload.get("duration_minutes") or 25)))
    planned = max(duration, min(720, int(payload.get("planned_minutes") or duration)))
    remaining_secs = max(0, int(payload.get("remaining_seconds") or 0))
    mode = StudySession.Mode.BREAK if payload.get("mode") == "BREAK" else StudySession.Mode.FOCUS
    note = str(payload.get("note") or "").strip()[:200]
    task_id = payload.get("task_id")
    resumed_from_id = payload.get("resumed_from_id")

    task = None
    if task_id and str(task_id).isdigit():
        task = Task.objects.filter(id=int(task_id), user=request.user).first()

    if resumed_from_id and str(resumed_from_id).isdigit():
        StudySession.objects.filter(id=int(resumed_from_id), user=request.user).update(
            remaining_seconds=0, status=StudySession.SessionStatus.COMPLETED
        )

    session = StudySession.objects.create(
        user=request.user,
        task=task,
        duration_minutes=duration,
        planned_minutes=planned,
        remaining_seconds=remaining_secs,
        status=StudySession.SessionStatus.PARTIAL if remaining_secs > 0 else StudySession.SessionStatus.COMPLETED,
        mode=mode,
        note=note,
        completed_at=timezone.now(),
    )
    return JsonResponse({"ok": True, "id": session.id, "summary": get_focus_summary(request.user)})


@student_required
@require_POST
def focus_delete_session_view(request, session_id: int):
    session = get_object_or_404(StudySession, id=session_id, user=request.user)
    session.delete()
    messages.success(request, "Study session removed.")
    return redirect("academics:focus")


@student_required
def analytics_view(request):
    data = get_student_analytics_summary(request.user)
    return render(
        request,
        "academics/analytics.html",
        {
            "page_title": "Analytics",
            "page_subtitle": "Track your on-time rate, study hours, and subject progress",
            "analytics": data,
            "weekly_json": json.dumps(data["weekly_trend"]),
            "by_subject_json": json.dumps(data["by_subject"]),
        },
    )
