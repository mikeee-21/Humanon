from datetime import timedelta

from django.db import connection
from django.db.models import Count, F, Q, Sum
from django.utils import timezone

from apps.academics.models import StudySession, Subject, Task
from apps.academics.services import calculate_streak_days
from apps.accounts.models import User
from apps.admin_console.models import AdminActivity
from apps.notifications.services import get_published_announcements_qs
from apps.support.models import SupportTicket


def _dictfetchall(cursor):
    columns = [col[0] for col in cursor.description]
    return [dict(zip(columns, row)) for row in cursor.fetchall()]


def get_student_analytics_summary(user: User) -> dict:
    """SQL-aggregated student productivity summary (no full-table Python filtering)."""
    now = timezone.now()
    task_agg = Task.objects.filter(user=user).aggregate(
        total=Count("id"),
        completed=Count("id", filter=Q(status=Task.Status.COMPLETED)),
        active=Count("id", filter=~Q(status=Task.Status.COMPLETED)),
        overdue=Count("id", filter=~Q(status=Task.Status.COMPLETED) & Q(due_date__isnull=False) & Q(due_date__lt=now)),
        on_time=Count(
            "id",
            filter=Q(status=Task.Status.COMPLETED)
            & Q(completed_at__isnull=False)
            & (Q(due_date__isnull=True) | Q(completed_at__lte=F("due_date"))),
        ),
    )

    session_agg = StudySession.objects.filter(user=user, mode=StudySession.Mode.FOCUS).aggregate(
        total_minutes=Sum("duration_minutes"),
        total_sessions=Count("id"),
    )

    total_tasks = task_agg["total"] or 0
    completed_tasks = task_agg["completed"] or 0
    on_time_count = task_agg["on_time"] or 0
    late_count = max(0, completed_tasks - on_time_count)
    on_time_rate = round((on_time_count / completed_tasks) * 100) if completed_tasks else None
    completion_rate = round((completed_tasks / total_tasks) * 100) if total_tasks else 0
    total_focus_minutes = session_agg["total_minutes"] or 0

    activity_dates = list(
        StudySession.objects.filter(user=user, mode=StudySession.Mode.FOCUS).values_list("completed_at", flat=True)
    ) + list(
        Task.objects.filter(user=user, status=Task.Status.COMPLETED, completed_at__isnull=False).values_list(
            "completed_at", flat=True
        )
    )
    streak_days = calculate_streak_days(activity_dates)

    # 7-day trend
    today = timezone.localdate()
    seven_days_ago = timezone.now() - timedelta(days=7)
    recent_completed = list(
        Task.objects.filter(
            user=user, status=Task.Status.COMPLETED, completed_at__gte=seven_days_ago
        ).values_list("completed_at", flat=True)
    )
    recent_sessions = list(
        StudySession.objects.filter(
            user=user, mode=StudySession.Mode.FOCUS, completed_at__gte=seven_days_ago
        ).values("completed_at", "duration_minutes")
    )

    completed_by_day = {}
    for dt in recent_completed:
        d = timezone.localtime(dt).date()
        completed_by_day[d] = completed_by_day.get(d, 0) + 1

    focus_by_day = {}
    for s in recent_sessions:
        d = timezone.localtime(s["completed_at"]).date()
        focus_by_day[d] = focus_by_day.get(d, 0) + int(s["duration_minutes"] or 0)

    weekly_trend = []
    for i in range(6, -1, -1):
        d = today - timedelta(days=i)
        weekly_trend.append(
            {
                "key": d.isoformat(),
                "label": d.strftime("%a"),
                "completed": completed_by_day.get(d, 0),
                "focus_minutes": focus_by_day.get(d, 0),
            }
        )

    # Subject breakdown via ORM SQL aggregation
    subjects = (
        Subject.objects.filter(user=user)
        .annotate(
            total=Count("tasks", filter=Q(tasks__deleted_at__isnull=True), distinct=True),
            completed=Count(
                "tasks",
                filter=Q(tasks__deleted_at__isnull=True, tasks__status=Task.Status.COMPLETED),
                distinct=True,
            ),
            estimated_minutes=Sum("tasks__estimated_minutes", filter=Q(tasks__deleted_at__isnull=True)),
        )
        .order_by("name")
    )
    actual_by_subject = dict(
        StudySession.objects.filter(user=user, mode=StudySession.Mode.FOCUS)
        .values("task__subject_id")
        .annotate(mins=Sum("duration_minutes"))
        .values_list("task__subject_id", "mins")
    )

    by_subject = []
    for subj in subjects:
        actual = int(actual_by_subject.get(subj.id) or 0)
        if subj.total > 0 or actual > 0:
            by_subject.append(
                {
                    "id": subj.id,
                    "name": subj.name,
                    "color": subj.color or "#4f46e5",
                    "total": subj.total,
                    "completed": subj.completed,
                    "pct": round((subj.completed / subj.total) * 100) if subj.total else 0,
                    "estimated_minutes": int(subj.estimated_minutes or 0),
                    "actual_minutes": actual,
                }
            )

    no_subj_agg = Task.objects.filter(user=user, subject__isnull=True).aggregate(
        total=Count("id"),
        completed=Count("id", filter=Q(status=Task.Status.COMPLETED)),
        estimated_minutes=Sum("estimated_minutes"),
    )
    no_subj_actual = int(actual_by_subject.get(None) or 0)
    if (no_subj_agg["total"] or 0) > 0 or no_subj_actual > 0:
        t_cnt = no_subj_agg["total"] or 0
        c_cnt = no_subj_agg["completed"] or 0
        by_subject.append(
            {
                "id": None,
                "name": "No Subject",
                "color": "#64748b",
                "total": t_cnt,
                "completed": c_cnt,
                "pct": round((c_cnt / t_cnt) * 100) if t_cnt else 0,
                "estimated_minutes": int(no_subj_agg["estimated_minutes"] or 0),
                "actual_minutes": no_subj_actual,
            }
        )

    return {
        "totals": {
            "total_tasks": total_tasks,
            "completed_tasks": completed_tasks,
            "active_tasks": task_agg["active"] or 0,
            "overdue_tasks": task_agg["overdue"] or 0,
            "on_time_count": on_time_count,
            "late_count": late_count,
            "on_time_rate": on_time_rate,
            "completion_rate": completion_rate,
            "total_focus_minutes": total_focus_minutes,
            "total_focus_hours": round(total_focus_minutes / 60, 1),
            "total_sessions": session_agg["total_sessions"] or 0,
            "streak_days": streak_days,
        },
        "weekly_trend": weekly_trend,
        "by_subject": by_subject,
    }


def get_admin_overview_stats() -> dict:
    now = timezone.now()
    user_agg = User.objects.aggregate(
        total=Count("id"),
        active=Count("id", filter=Q(is_active=True)),
        students=Count("id", filter=Q(role=User.Role.STUDENT)),
        admins=Count("id", filter=Q(role=User.Role.ADMIN)),
    )
    task_agg = Task.objects.aggregate(
        total=Count("id"),
        pending=Count("id", filter=Q(status=Task.Status.PENDING)),
        in_progress=Count("id", filter=Q(status=Task.Status.IN_PROGRESS)),
        completed=Count("id", filter=Q(status=Task.Status.COMPLETED)),
        overdue=Count("id", filter=~Q(status=Task.Status.COMPLETED) & Q(due_date__lt=now)),
    )
    ticket_agg = SupportTicket.objects.aggregate(
        total=Count("id"),
        open=Count("id", filter=Q(status=SupportTicket.Status.OPEN)),
        resolved=Count("id", filter=Q(status=SupportTicket.Status.RESOLVED)),
    )
    total_focus_minutes = (
        StudySession.objects.filter(mode=StudySession.Mode.FOCUS).aggregate(total=Sum("duration_minutes"))["total"]
        or 0
    )

    today = timezone.localdate()
    week_ago = now - timedelta(days=7)
    recent_tasks = list(Task.objects.filter(created_at__gte=week_ago).values_list("created_at", flat=True))
    recent_sessions = list(
        StudySession.objects.filter(mode=StudySession.Mode.FOCUS, completed_at__gte=week_ago).values(
            "completed_at", "duration_minutes"
        )
    )

    tasks_by_day = {}
    for dt in recent_tasks:
        d = timezone.localtime(dt).date()
        tasks_by_day[d] = tasks_by_day.get(d, 0) + 1

    focus_by_day = {}
    for s in recent_sessions:
        d = timezone.localtime(s["completed_at"]).date()
        focus_by_day[d] = focus_by_day.get(d, 0) + int(s["duration_minutes"] or 0)

    weekly_activity = []
    for i in range(6, -1, -1):
        d = today - timedelta(days=i)
        weekly_activity.append(
            {
                "label": d.strftime("%a"),
                "tasks_created": tasks_by_day.get(d, 0),
                "focus_minutes": focus_by_day.get(d, 0),
            }
        )

    return {
        "total_users": user_agg["total"] or 0,
        "active_users": user_agg["active"] or 0,
        "student_count": user_agg["students"] or 0,
        "admin_count": user_agg["admins"] or 0,
        "total_tasks": task_agg["total"] or 0,
        "pending_tasks": task_agg["pending"] or 0,
        "in_progress_tasks": task_agg["in_progress"] or 0,
        "completed_tasks": task_agg["completed"] or 0,
        "overdue_tasks": task_agg["overdue"] or 0,
        "total_subjects": Subject.objects.count(),
        "total_focus_minutes": total_focus_minutes,
        "active_announcements": get_published_announcements_qs(now).count(),
        "open_support_tickets": ticket_agg["open"] or 0,
        "resolved_support_tickets": ticket_agg["resolved"] or 0,
        "total_support_tickets": ticket_agg["total"] or 0,
        "weekly_activity": weekly_activity,
    }


def get_admin_engagement_data(days: int = 7) -> dict:
    """
    Uses parameterized Raw SQL on PostgreSQL for high-performance cohort time-series
    and student leaderboard aggregation, with an ORM fallback for SQLite test runs.
    """
    days = 30 if int(days) == 30 else 7
    now = timezone.now()
    today = timezone.localdate()
    start_date = today - timedelta(days=days - 1)
    start_dt = now - timedelta(days=days)
    total_students = User.objects.filter(role=User.Role.STUDENT).count()

    if connection.vendor == "postgresql":
        with connection.cursor() as cursor:
            cursor.execute(
                """
                WITH date_series AS (
                    SELECT generate_series(%s::date, %s::date, interval '1 day')::date AS day
                ),
                task_daily AS (
                    SELECT
                        (t.completed_at AT TIME ZONE 'UTC')::date AS day,
                        COUNT(t.id) AS completed_tasks_count,
                        COUNT(DISTINCT t.user_id) AS task_students
                    FROM humanon_tasks t
                    JOIN humanon_users u ON u.id = t.user_id
                    WHERE u.role = 'STUDENT'
                      AND t.deleted_at IS NULL
                      AND t.status = 'COMPLETED'
                      AND t.completed_at >= %s
                    GROUP BY 1
                ),
                focus_daily AS (
                    SELECT
                        (s.completed_at AT TIME ZONE 'UTC')::date AS day,
                        COALESCE(SUM(s.duration_minutes), 0) AS focus_minutes,
                        COUNT(DISTINCT s.user_id) AS focus_students
                    FROM humanon_study_sessions s
                    JOIN humanon_users u ON u.id = s.user_id
                    WHERE u.role = 'STUDENT'
                      AND s.mode = 'FOCUS'
                      AND s.completed_at >= %s
                    GROUP BY 1
                )
                SELECT
                    ds.day::text AS day,
                    COALESCE(td.completed_tasks_count, 0) AS completed_tasks_count,
                    COALESCE(td.task_students, 0) AS task_students,
                    COALESCE(fd.focus_minutes, 0) AS focus_minutes,
                    COALESCE(fd.focus_students, 0) AS focus_students
                FROM date_series ds
                LEFT JOIN task_daily td ON td.day = ds.day
                LEFT JOIN focus_daily fd ON fd.day = ds.day
                ORDER BY ds.day ASC
                """,
                [start_date, today, start_dt, start_dt],
            )
            daily = _dictfetchall(cursor)

            cursor.execute(
                """
                SELECT
                    u.id,
                    u.first_name,
                    u.last_name,
                    u.username,
                    u.avatar,
                    COALESCE(t_agg.completed_tasks, 0) AS completed_tasks,
                    COALESCE(s_agg.focus_minutes, 0) AS focus_minutes,
                    GREATEST(t_agg.last_task_at, s_agg.last_focus_at) AS last_active_at
                FROM humanon_users u
                LEFT JOIN (
                    SELECT user_id, COUNT(id) AS completed_tasks, MAX(completed_at) AS last_task_at
                    FROM humanon_tasks
                    WHERE deleted_at IS NULL AND status = 'COMPLETED' AND completed_at >= %s
                    GROUP BY user_id
                ) t_agg ON t_agg.user_id = u.id
                LEFT JOIN (
                    SELECT user_id, SUM(duration_minutes) AS focus_minutes, MAX(completed_at) AS last_focus_at
                    FROM humanon_study_sessions
                    WHERE mode = 'FOCUS' AND completed_at >= %s
                    GROUP BY user_id
                ) s_agg ON s_agg.user_id = u.id
                WHERE u.role = 'STUDENT'
                  AND (COALESCE(t_agg.completed_tasks, 0) > 0 OR COALESCE(s_agg.focus_minutes, 0) > 0)
                ORDER BY (COALESCE(s_agg.focus_minutes, 0) + COALESCE(t_agg.completed_tasks, 0) * 15) DESC
                LIMIT 8
                """,
                [start_dt, start_dt],
            )
            top_raw = _dictfetchall(cursor)

            cursor.execute(
                """
                SELECT
                    COUNT(DISTINCT CASE WHEN t.id IS NOT NULL THEN u.id END) AS task_students,
                    COUNT(DISTINCT CASE WHEN s.id IS NOT NULL THEN u.id END) AS focus_students,
                    COUNT(DISTINCT CASE WHEN t.id IS NOT NULL OR s.id IS NOT NULL THEN u.id END) AS engaged_students
                FROM humanon_users u
                LEFT JOIN humanon_tasks t
                    ON t.user_id = u.id AND t.deleted_at IS NULL AND t.status = 'COMPLETED' AND t.completed_at >= %s
                LEFT JOIN humanon_study_sessions s
                    ON s.user_id = u.id AND s.mode = 'FOCUS' AND s.completed_at >= %s
                WHERE u.role = 'STUDENT'
                """,
                [start_dt, start_dt],
            )
            cohort_row = _dictfetchall(cursor)[0]

        top_students = [
            {
                "id": r["id"],
                "name": " ".join(p for p in [r["first_name"], r["last_name"]] if p) or r["username"],
                "username": r["username"],
                "avatar": r["avatar"] or "",
                "completed_tasks": int(r["completed_tasks"] or 0),
                "focus_minutes": int(r["focus_minutes"] or 0),
                "last_active_at": r["last_active_at"],
            }
            for r in top_raw
        ]
        total_completed = sum(int(d["completed_tasks_count"]) for d in daily)
        total_focus = sum(int(d["focus_minutes"]) for d in daily)
        active_days = sum(1 for d in daily if d["focus_minutes"] > 0 or d["completed_tasks_count"] > 0)
        return {
            "days": days,
            "total_students": total_students,
            "task_students": int(cohort_row["task_students"] or 0),
            "focus_students": int(cohort_row["focus_students"] or 0),
            "engaged_students": int(cohort_row["engaged_students"] or 0),
            "engaged_pct": round((int(cohort_row["engaged_students"] or 0) / total_students) * 100) if total_students else 0,
            "total_completed_tasks": total_completed,
            "total_focus_minutes": total_focus,
            "avg_focus_per_active_day": round(total_focus / active_days) if active_days else 0,
            "active_days": active_days,
            "daily": daily,
            "top_students": top_students,
        }

    # Fallback path (SQLite tests)
    daily_map = {
        (start_date + timedelta(days=i)).isoformat(): {
            "day": (start_date + timedelta(days=i)).isoformat(),
            "completed_tasks_count": 0,
            "task_students": set(),
            "focus_minutes": 0,
            "focus_students": set(),
        }
        for i in range(days)
    }
    task_rows = list(
        Task.objects.filter(
            user__role=User.Role.STUDENT, status=Task.Status.COMPLETED, completed_at__gte=start_dt
        ).select_related("user")
    )
    sess_rows = list(
        StudySession.objects.filter(
            user__role=User.Role.STUDENT, mode=StudySession.Mode.FOCUS, completed_at__gte=start_dt
        ).select_related("user")
    )
    student_map = {}
    for t in task_rows:
        key = timezone.localtime(t.completed_at).date().isoformat()
        if key in daily_map:
            daily_map[key]["completed_tasks_count"] += 1
            daily_map[key]["task_students"].add(t.user_id)
        entry = student_map.setdefault(
            t.user_id,
            {
                "id": t.user_id,
                "name": t.user.short_name,
                "username": t.user.username,
                "avatar": t.user.avatar.url if t.user.avatar else "",
                "completed_tasks": 0,
                "focus_minutes": 0,
                "last_active_at": None,
            },
        )
        entry["completed_tasks"] += 1
        if not entry["last_active_at"] or t.completed_at > entry["last_active_at"]:
            entry["last_active_at"] = t.completed_at

    for s in sess_rows:
        key = timezone.localtime(s.completed_at).date().isoformat()
        if key in daily_map:
            daily_map[key]["focus_minutes"] += s.duration_minutes
            daily_map[key]["focus_students"].add(s.user_id)
        entry = student_map.setdefault(
            s.user_id,
            {
                "id": s.user_id,
                "name": s.user.short_name,
                "username": s.user.username,
                "avatar": s.user.avatar.url if s.user.avatar else "",
                "completed_tasks": 0,
                "focus_minutes": 0,
                "last_active_at": None,
            },
        )
        entry["focus_minutes"] += s.duration_minutes
        if not entry["last_active_at"] or s.completed_at > entry["last_active_at"]:
            entry["last_active_at"] = s.completed_at

    daily = [
        {
            "day": v["day"],
            "completed_tasks_count": v["completed_tasks_count"],
            "task_students": len(v["task_students"]),
            "focus_minutes": v["focus_minutes"],
            "focus_students": len(v["focus_students"]),
        }
        for v in daily_map.values()
    ]
    task_students = {t.user_id for t in task_rows}
    focus_students = {s.user_id for s in sess_rows}
    engaged = len(task_students | focus_students)
    total_focus = sum(s.duration_minutes for s in sess_rows)
    active_days = sum(1 for d in daily if d["focus_minutes"] > 0 or d["completed_tasks_count"] > 0)
    top_students = sorted(
        student_map.values(),
        key=lambda x: x["focus_minutes"] + x["completed_tasks"] * 15,
        reverse=True,
    )[:8]

    return {
        "days": days,
        "total_students": total_students,
        "task_students": len(task_students),
        "focus_students": len(focus_students),
        "engaged_students": engaged,
        "engaged_pct": round((engaged / total_students) * 100) if total_students else 0,
        "total_completed_tasks": len(task_rows),
        "total_focus_minutes": total_focus,
        "avg_focus_per_active_day": round(total_focus / active_days) if active_days else 0,
        "active_days": active_days,
        "daily": daily,
        "top_students": top_students,
    }


def get_admin_reports_data(range_key: str = "all") -> dict:
    """Comprehensive SQL-aggregated Admin reports (Student Progress, Task Breakdown, Support, Audit)."""
    now = timezone.now()
    days = 7 if range_key == "7d" else 30 if range_key == "30d" else None
    since = now - timedelta(days=days) if days else None

    task_filter = Q(tasks__deleted_at__isnull=True)
    if since:
        task_filter &= Q(tasks__created_at__gte=since) | Q(tasks__completed_at__gte=since)

    session_filter = Q(study_sessions__mode=StudySession.Mode.FOCUS)
    if since:
        session_filter &= Q(study_sessions__completed_at__gte=since)

    students_qs = (
        User.objects.filter(role=User.Role.STUDENT)
        .annotate(
            total_tasks=Count("tasks", filter=task_filter, distinct=True),
            completed_tasks=Count(
                "tasks", filter=task_filter & Q(tasks__status=Task.Status.COMPLETED), distinct=True
            ),
            in_progress_tasks=Count(
                "tasks", filter=task_filter & Q(tasks__status=Task.Status.IN_PROGRESS), distinct=True
            ),
            pending_tasks=Count(
                "tasks", filter=task_filter & Q(tasks__status=Task.Status.PENDING), distinct=True
            ),
            overdue_tasks=Count(
                "tasks",
                filter=task_filter & ~Q(tasks__status=Task.Status.COMPLETED) & Q(tasks__due_date__lt=now),
                distinct=True,
            ),
            on_time_tasks=Count(
                "tasks",
                filter=task_filter
                & Q(tasks__status=Task.Status.COMPLETED)
                & Q(tasks__completed_at__isnull=False)
                & Q(tasks__completed_at__lte=F("tasks__due_date")),
                distinct=True,
            ),
            subject_count=Count("subjects", distinct=True),
            focus_sessions=Count("study_sessions", filter=session_filter, distinct=True),
        )
        .order_by("-date_joined")
    )

    focus_mins_map = dict(
        StudySession.objects.filter(
            mode=StudySession.Mode.FOCUS,
            **({"completed_at__gte": since} if since else {}),
        )
        .values("user_id")
        .annotate(mins=Sum("duration_minutes"))
        .values_list("user_id", "mins")
    )

    student_progress = []
    for s in students_qs:
        comp_rate = round((s.completed_tasks / s.total_tasks) * 100) if s.total_tasks else 0
        on_time_rate = round((s.on_time_tasks / s.completed_tasks) * 100) if s.completed_tasks else None
        student_progress.append(
            {
                "id": s.id,
                "name": s.short_name,
                "username": s.username,
                "email": s.email,
                "course": s.course,
                "year_level": s.year_level,
                "avatar": s.avatar.url if s.avatar else "",
                "is_active": s.is_active,
                "total_tasks": s.total_tasks,
                "completed_tasks": s.completed_tasks,
                "in_progress_tasks": s.in_progress_tasks,
                "pending_tasks": s.pending_tasks,
                "completion_rate": comp_rate,
                "overdue_tasks": s.overdue_tasks,
                "on_time_rate": on_time_rate,
                "subject_count": s.subject_count,
                "focus_minutes": int(focus_mins_map.get(s.id) or 0),
                "focus_sessions": s.focus_sessions,
                "joined_at": s.date_joined,
            }
        )

    tasks_base = Task.objects.all()
    if since:
        tasks_base = tasks_base.filter(Q(created_at__gte=since) | Q(completed_at__gte=since))

    task_by_category = []
    for raw_cat, label in Task.TaskType.choices:
        agg = tasks_base.filter(task_type=raw_cat).aggregate(
            total=Count("id"),
            pending=Count("id", filter=Q(status=Task.Status.PENDING)),
            in_progress=Count("id", filter=Q(status=Task.Status.IN_PROGRESS)),
            completed=Count("id", filter=Q(status=Task.Status.COMPLETED)),
            overdue=Count("id", filter=~Q(status=Task.Status.COMPLETED) & Q(due_date__lt=now)),
        )
        t_cnt = agg["total"] or 0
        c_cnt = agg["completed"] or 0
        task_by_category.append(
            {
                "category": label,
                "raw_category": raw_cat,
                "total": t_cnt,
                "pending": agg["pending"] or 0,
                "in_progress": agg["in_progress"] or 0,
                "completed": c_cnt,
                "overdue": agg["overdue"] or 0,
                "completion_rate": round((c_cnt / t_cnt) * 100) if t_cnt else 0,
            }
        )

    tickets_qs = SupportTicket.objects.select_related("student").annotate(reply_count=Count("messages"))
    if since:
        tickets_qs = tickets_qs.filter(Q(created_at__gte=since) | Q(resolved_at__gte=since))
    support_tickets = list(tickets_qs.order_by("-id")[:150])

    logs_qs = AdminActivity.objects.all()
    if since:
        logs_qs = logs_qs.filter(created_at__gte=since)
    activity_logs = list(logs_qs[:150])

    total_tasks_all = sum(r["total"] for r in task_by_category)
    total_completed_all = sum(r["completed"] for r in task_by_category)
    total_overdue_all = sum(r["overdue"] for r in task_by_category)
    total_focus_mins = sum(r["focus_minutes"] for r in student_progress)
    total_focus_sess = sum(r["focus_sessions"] for r in student_progress)

    return {
        "generated_at": now,
        "range": range_key,
        "summary": {
            "total_students": len(student_progress),
            "active_students": sum(1 for s in student_progress if s["is_active"]),
            "total_tasks": total_tasks_all,
            "completed_tasks": total_completed_all,
            "overdue_tasks": total_overdue_all,
            "completion_rate": round((total_completed_all / total_tasks_all) * 100) if total_tasks_all else 0,
            "total_focus_minutes": total_focus_mins,
            "total_focus_sessions": total_focus_sess,
            "open_tickets": sum(1 for t in support_tickets if t.status == SupportTicket.Status.OPEN),
            "resolved_tickets": sum(1 for t in support_tickets if t.status == SupportTicket.Status.RESOLVED),
            "audit_count": len(activity_logs),
        },
        "student_progress": student_progress,
        "task_by_category": task_by_category,
        "support_tickets": support_tickets,
        "activity_logs": activity_logs,
    }
