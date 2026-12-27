import os

from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction
from django.utils import timezone
import psycopg

from apps.academics.models import ClassSchedule, StudySession, Subject, Task
from apps.academics.services import normalize_semester, parse_legacy_schedule_string, sanitize_subtasks
from apps.accounts.models import User
from apps.accounts.utils import decode_base64_image
from apps.admin_console.models import AdminActivity
from apps.notifications.models import Announcement, Notification
from apps.support.models import SupportMessage, SupportTicket


class Command(BaseCommand):
    help = (
        "Idempotently migrate data from the legacy Node.js/Sequelize PostgreSQL database "
        "(read-only) into the new Django PostgreSQL schema."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Inspect and validate legacy records without writing to the Django database.",
        )

    def _connect_legacy(self):
        host = os.getenv("LEGACY_DB_HOST", os.getenv("DB_HOST", "127.0.0.1"))
        port = int(os.getenv("LEGACY_DB_PORT", os.getenv("DB_PORT", "5432")))
        dbname = os.getenv("LEGACY_DB_NAME", "humanon_db")
        user = os.getenv("LEGACY_DB_USER", os.getenv("DB_USER", "postgres"))
        password = os.getenv("LEGACY_DB_PASSWORD", os.getenv("DB_PASSWORD", ""))

        try:
            return psycopg.connect(host=host, port=port, dbname=dbname, user=user, password=password)
        except Exception as exc:
            raise CommandError(f"Could not connect to legacy PostgreSQL database '{dbname}': {exc}")

    def _fetch_table(self, conn, table_name: str):
        with conn.cursor() as cur:
            cur.execute(
                "SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name=%s)",
                [table_name],
            )
            if not cur.fetchone()[0]:
                return []
            cur.execute(f'SELECT * FROM "{table_name}" ORDER BY id ASC')
            cols = [desc[0] for desc in cur.description]
            return [dict(zip(cols, row)) for row in cur.fetchall()]

    def _reset_pg_sequences(self):
        if connection.vendor != "postgresql":
            return
        tables = [
            "humanon_users",
            "humanon_subjects",
            "humanon_class_schedules",
            "humanon_tasks",
            "humanon_study_sessions",
            "humanon_announcements",
            "humanon_notifications",
            "humanon_support_tickets",
            "humanon_support_messages",
            "humanon_admin_activities",
        ]
        with connection.cursor() as cur:
            for tbl in tables:
                cur.execute(
                    f"SELECT setval(pg_get_serial_sequence('{tbl}', 'id'), "
                    f"COALESCE((SELECT MAX(id) FROM {tbl}), 1), "
                    f"COALESCE((SELECT MAX(id) FROM {tbl}), 0) > 0);"
                )

    def handle(self, *args, **options):
        dry_run = options["dry_run"]
        conn = self._connect_legacy()
        self.stdout.write(self.style.NOTICE(f"Connected to legacy PostgreSQL database (dry_run={dry_run})."))

        try:
            users_rows = self._fetch_table(conn, "Users")
            subjects_rows = self._fetch_table(conn, "subjects")
            tasks_rows = self._fetch_table(conn, "Tasks")
            sessions_rows = self._fetch_table(conn, "StudySessions")
            anns_rows = self._fetch_table(conn, "Announcements")
            tickets_rows = self._fetch_table(conn, "SupportTickets")
            msgs_rows = self._fetch_table(conn, "SupportMessages")
            notifs_rows = self._fetch_table(conn, "Notifications")
            activity_rows = self._fetch_table(conn, "AdminActivities")
        finally:
            conn.close()

        self.stdout.write(
            f"Legacy counts: Users={len(users_rows)}, Subjects={len(subjects_rows)}, "
            f"Tasks={len(tasks_rows)}, Sessions={len(sessions_rows)}, Announcements={len(anns_rows)}, "
            f"Tickets={len(tickets_rows)}, Messages={len(msgs_rows)}, Notifications={len(notifs_rows)}, "
            f"AdminActivities={len(activity_rows)}"
        )

        if dry_run:
            parsed_schedules = sum(len(parse_legacy_schedule_string(s.get("schedule") or "")) for s in subjects_rows)
            avatars = sum(1 for u in users_rows if u.get("profilePicture"))
            self.stdout.write(
                self.style.SUCCESS(
                    f"[DRY RUN] Verified! Would parse {parsed_schedules} structured ClassSchedule slots "
                    f"and decode {avatars} Base64 avatars into MEDIA_ROOT."
                )
            )
            return

        with transaction.atomic():
            # 1. Users
            for row in users_rows:
                pw_hash = row.get("passwordHash") or ""
                if pw_hash.startswith("$2"):
                    pw_hash = f"bcrypt${pw_hash}"

                role = row.get("role") if row.get("role") in ("STUDENT", "ADMIN") else "STUDENT"
                user, created = User.objects.update_or_create(
                    id=row["id"],
                    defaults={
                        "username": row["username"],
                        "email": (row.get("email") or "").lower(),
                        "first_name": row.get("firstName") or row.get("name") or "",
                        "middle_name": row.get("middleName") or "",
                        "last_name": row.get("lastName") or "",
                        "date_of_birth": row.get("dateOfBirth"),
                        "password": pw_hash,
                        "role": role,
                        "is_active": bool(row.get("isActive", True)),
                        "is_staff": role == "ADMIN",
                        "is_superuser": role == "ADMIN",
                        "course": row.get("course") or "",
                        "year_level": row.get("yearLevel") or "",
                        "theme": "dark" if row.get("theme") == "dark" else "light",
                        "enable_reminders": bool(row.get("enableReminders", True)),
                        "reminder_hours": int(row.get("reminderHours") or 48),
                        "default_estimated_minutes": int(row.get("defaultEstimatedMinutes") or 60),
                        "browser_notifications": bool(row.get("browserNotifications", False)),
                        "date_joined": row.get("createdAt") or timezone.now(),
                    },
                )
                if row.get("profilePicture") and not user.avatar:
                    img = decode_base64_image(row["profilePicture"], max_dim=640, prefix=f"avatar_{user.id}")
                    if img:
                        user.avatar.save(img.name, img, save=True)

            valid_user_ids = set(User.objects.values_list("id", flat=True))

            # 2. Subjects + ClassSchedules
            for row in subjects_rows:
                if row.get("userId") not in valid_user_ids:
                    continue
                subj, _ = Subject.objects.update_or_create(
                    id=row["id"],
                    defaults={
                        "user_id": row["userId"],
                        "name": (row.get("name") or "Untitled Subject")[:100],
                        "code": (row.get("code") or "")[:30],
                        "color": (row.get("color") or "#4f46e5")[:20],
                        "instructor": (row.get("instructor") or "")[:100],
                        "semester": normalize_semester(row.get("semester")),
                    },
                )
                slots = parse_legacy_schedule_string(row.get("schedule") or "")
                if slots:
                    subj.schedules.all().delete()
                    ClassSchedule.objects.bulk_create(
                        [
                            ClassSchedule(
                                subject=subj,
                                day_of_week=s["day_of_week"],
                                start_time=s["start_time"],
                                end_time=s["end_time"],
                            )
                            for s in slots
                        ]
                    )

            valid_subject_ids = set(Subject.objects.values_list("id", flat=True))

            # 3. Tasks (including soft-deleted rows)
            for row in tasks_rows:
                if row.get("userId") not in valid_user_ids:
                    continue
                sid = row.get("subjectId")
                Task.all_objects.update_or_create(
                    id=row["id"],
                    defaults={
                        "user_id": row["userId"],
                        "subject_id": sid if sid in valid_subject_ids else None,
                        "title": (row.get("title") or "Untitled Task")[:200],
                        "description": row.get("description") or "",
                        "task_type": row.get("taskType") or "ASSIGNMENT",
                        "priority": min(3, max(1, int(row.get("priority") or 2))),
                        "status": row.get("status") or "PENDING",
                        "due_date": row.get("dueDate") or timezone.now(),
                        "estimated_minutes": max(0, int(row.get("estimatedMinutes") or 0)),
                        "subtasks": sanitize_subtasks(row.get("subtasks")),
                        "recurrence": row.get("recurrence") or "NONE",
                        "completed_at": row.get("completedAt"),
                        "deleted_at": row.get("deletedAt"),
                    },
                )

            valid_task_ids = set(Task.all_objects.values_list("id", flat=True))

            # 4. StudySessions
            for row in sessions_rows:
                if row.get("userId") not in valid_user_ids:
                    continue
                tid = row.get("taskId")
                mins = max(1, int(row.get("durationMinutes") or 25))
                StudySession.objects.update_or_create(
                    id=row["id"],
                    defaults={
                        "user_id": row["userId"],
                        "task_id": tid if tid in valid_task_ids else None,
                        "duration_minutes": mins,
                        "planned_minutes": mins,
                        "remaining_seconds": 0,
                        "status": StudySession.SessionStatus.COMPLETED,
                        "mode": "BREAK" if row.get("mode") == "BREAK" else "FOCUS",
                        "note": (row.get("note") or "")[:200],
                        "completed_at": row.get("completedAt") or timezone.now(),
                    },
                )

            # 5. Announcements
            for row in anns_rows:
                creator_id = row.get("createdById")
                Announcement.objects.update_or_create(
                    id=row["id"],
                    defaults={
                        "created_by_id": creator_id if creator_id in valid_user_ids else None,
                        "title": (row.get("title") or "Announcement")[:160],
                        "body": row.get("body") or "",
                        "level": row.get("level") if row.get("level") in ("INFO", "WARNING", "URGENT") else "INFO",
                        "is_active": bool(row.get("isActive", True)),
                        "publish_at": row.get("publishAt"),
                        "expires_at": row.get("expiresAt"),
                        "target_course": (row.get("targetCourse") or "")[:100],
                        "target_year_level": (row.get("targetYearLevel") or "")[:50],
                    },
                )

            valid_ann_ids = set(Announcement.objects.values_list("id", flat=True))

            # 6. SupportTickets & SupportMessages
            for row in tickets_rows:
                if row.get("studentId") not in valid_user_ids:
                    continue
                ticket, _ = SupportTicket.objects.update_or_create(
                    id=row["id"],
                    defaults={
                        "student_id": row["studentId"],
                        "subject": (row.get("subject") or "Support Request")[:120],
                        "description": row.get("description") or "",
                        "status": "RESOLVED" if row.get("status") == "RESOLVED" else "OPEN",
                        "has_unread_admin_reply": bool(row.get("hasUnreadAdminReply", False)),
                        "resolution": (row.get("resolution") or "")[:500],
                        "resolved_at": row.get("resolvedAt"),
                    },
                )
                if row.get("attachment") and not ticket.attachment:
                    img = decode_base64_image(row["attachment"], prefix=f"ticket_{ticket.id}")
                    if img:
                        ticket.attachment.save(img.name, img, save=True)

            valid_ticket_ids = set(SupportTicket.objects.values_list("id", flat=True))

            for row in msgs_rows:
                if row.get("ticketId") not in valid_ticket_ids or row.get("senderId") not in valid_user_ids:
                    continue
                msg, _ = SupportMessage.objects.update_or_create(
                    id=row["id"],
                    defaults={
                        "ticket_id": row["ticketId"],
                        "sender_id": row["senderId"],
                        "sender_role": "ADMIN" if row.get("senderRole") == "ADMIN" else "STUDENT",
                        "body": row.get("body") or "",
                    },
                )
                if row.get("attachment") and not msg.attachment:
                    img = decode_base64_image(row["attachment"], prefix=f"reply_{msg.id}")
                    if img:
                        msg.attachment.save(img.name, img, save=True)

            # 7. Notifications
            for row in notifs_rows:
                if row.get("userId") not in valid_user_ids:
                    continue
                tid = row.get("taskId")
                aid = row.get("announcementId")
                Notification.objects.update_or_create(
                    user_id=row["userId"],
                    dedupe_key=(row.get("dedupeKey") or f"legacy-{row['id']}")[:140],
                    defaults={
                        "task_id": tid if tid in valid_task_ids else None,
                        "announcement_id": aid if aid in valid_ann_ids else None,
                        "title": (row.get("title") or "Notification")[:200],
                        "message": row.get("message") or "",
                        "type": (row.get("type") or "SYSTEM")[:30],
                        "is_read": bool(row.get("isRead", False)),
                        "is_dismissed": bool(row.get("isDismissed", False)),
                        "due_date": row.get("dueDate"),
                    },
                )

            # 8. AdminActivities
            for row in activity_rows:
                action = (row.get("action") or "UNKNOWN")[:32]
                if action.startswith("ANNOUNCEMENT"):
                    t_type = AdminActivity.TargetType.ANNOUNCEMENT
                elif action.startswith("SUPPORT"):
                    t_type = AdminActivity.TargetType.TICKET
                else:
                    t_type = AdminActivity.TargetType.USER
                AdminActivity.objects.update_or_create(
                    id=row["id"],
                    defaults={
                        "actor_id": int(row.get("actorId") or 0),
                        "actor_username": (row.get("actorUsername") or "Administrator")[:100],
                        "target_type": t_type,
                        "target_id": int(row.get("targetId") or 0),
                        "target_username": (row.get("targetUsername") or "")[:100],
                        "action": action,
                        "previous_value": (row.get("previousValue") or "")[:24],
                        "new_value": (row.get("newValue") or "")[:24],
                        "reason": (row.get("reason") or "")[:500],
                        "created_at": row.get("createdAt") or timezone.now(),
                    },
                )

            self._reset_pg_sequences()

        self.stdout.write(self.style.SUCCESS("Legacy PostgreSQL data migration completed successfully!"))
