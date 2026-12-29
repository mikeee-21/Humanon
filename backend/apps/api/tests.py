from datetime import date, time, timedelta

import bcrypt
from django.core.exceptions import ValidationError
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from apps.academics.models import StudySession, Subject, Task
from apps.academics.services import save_subject_with_schedules, update_task_status
from apps.accounts.models import User
from apps.analytics.services import (
    get_admin_engagement_data,
    get_admin_overview_stats,
    get_admin_reports_data,
    get_student_analytics_summary,
)
from apps.notifications.models import Announcement, Notification
from apps.notifications.services import sync_student_notifications
from apps.support.models import SupportTicket
from apps.support.services import create_support_ticket, reply_to_ticket, resolve_support_ticket


class HumanonBackendTestSuite(TestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username="admin_one",
            email="admin@humanon.test",
            password="Password123",
            first_name="System",
            last_name="Admin",
            role=User.Role.ADMIN,
            is_staff=True,
        )
        self.student = User.objects.create_user(
            username="juan_dev",
            email="juan@humanon.test",
            password="Password123",
            first_name="Juan",
            last_name="Dela Cruz",
            date_of_birth=date(2003, 5, 10),
            course="BSIT",
            year_level="4th Year",
            role=User.Role.STUDENT,
        )

    def test_legacy_bcryptjs_password_login_and_upgrade(self):
        legacy_hash = bcrypt.hashpw(b"LegacyPass99", bcrypt.gensalt(rounds=10)).decode("utf-8")
        migrated = User.objects.create(
            username="legacy_user",
            email="legacy@humanon.test",
            password=f"bcrypt${legacy_hash}",
            role=User.Role.STUDENT,
            is_active=True,
        )
        self.assertTrue(migrated.check_password("LegacyPass99"))
        migrated.refresh_from_db()
        # Automatically upgraded to PBKDF2 on successful check
        self.assertTrue(migrated.password.startswith("pbkdf2_sha256$"))

    def test_role_isolation_on_web_routes(self):
        self.client.force_login(self.student)
        self.assertEqual(self.client.get(reverse("academics:dashboard")).status_code, 200)
        self.assertEqual(self.client.get(reverse("admin_console:dashboard")).status_code, 302)

        self.client.force_login(self.admin)
        self.assertEqual(self.client.get(reverse("admin_console:dashboard")).status_code, 200)
        self.assertEqual(self.client.get(reverse("academics:dashboard")).status_code, 302)

    def test_schedule_conflict_detection_per_semester(self):
        save_subject_with_schedules(
            user=self.student,
            name="Algorithms",
            semester=Subject.Semester.FIRST,
            slots=[{"day_of_week": 0, "start_time": time(9, 0), "end_time": time(10, 30)}],
        )
        # Overlapping slot in same semester must fail
        with self.assertRaises(ValidationError):
            save_subject_with_schedules(
                user=self.student,
                name="Networking",
                semester=Subject.Semester.FIRST,
                slots=[{"day_of_week": 0, "start_time": time(10, 0), "end_time": time(11, 30)}],
            )
        # Same time in 2nd Semester is allowed
        subj2 = save_subject_with_schedules(
            user=self.student,
            name="Networking 2",
            semester=Subject.Semester.SECOND,
            slots=[{"day_of_week": 0, "start_time": time(10, 0), "end_time": time(11, 30)}],
        )
        self.assertEqual(subj2.schedules.count(), 1)

    def test_recurring_task_and_soft_delete(self):
        due = timezone.now() + timedelta(days=2)
        task = Task.objects.create(
            user=self.student,
            title="Weekly Quiz",
            due_date=due,
            recurrence=Task.Recurrence.WEEKLY,
            subtasks=[{"id": "1", "title": "Review ch1", "done": True}],
        )
        _, spawned = update_task_status(task, Task.Status.COMPLETED)
        self.assertTrue(spawned)
        self.assertEqual(Task.objects.filter(user=self.student, title="Weekly Quiz").count(), 2)
        next_task = Task.objects.filter(user=self.student, status=Task.Status.PENDING).first()
        self.assertFalse(next_task.subtasks[0]["done"])

        next_task.soft_delete()
        self.assertEqual(Task.objects.filter(user=self.student).count(), 1)
        next_task.restore()
        self.assertEqual(Task.objects.filter(user=self.student).count(), 2)

    def test_targeted_announcements_and_reminder_settings(self):
        Task.objects.create(
            user=self.student,
            title="Exam Tomorrow",
            due_date=timezone.now() + timedelta(hours=18),
        )
        Announcement.objects.create(
            created_by=self.admin,
            title="BSIT 4th Year Capstone",
            body="Submit draft Friday.",
            level=Announcement.Level.URGENT,
            target_course="BSIT",
            target_year_level="4th Year",
        )
        Announcement.objects.create(
            created_by=self.admin,
            title="BSCS Only Notice",
            body="Other course.",
            target_course="BSCS",
        )
        sync_student_notifications(self.student)
        titles = set(Notification.objects.filter(user=self.student).values_list("title", flat=True))
        self.assertIn("Upcoming Deadline: Exam Tomorrow", titles)
        self.assertIn("BSIT 4th Year Capstone", titles)
        self.assertNotIn("BSCS Only Notice", titles)

    def test_support_workflow_and_sql_analytics(self):
        ticket = create_support_ticket(student=self.student, subject="Timer bug", description="Need help.")
        reply_to_ticket(ticket=ticket, sender=self.admin, body="Looking into it!")
        ticket.refresh_from_db()
        self.assertTrue(ticket.has_unread_admin_reply)

        resolve_support_ticket(ticket=ticket, admin_user=self.admin, resolution="Fixed in v2.")
        ticket.refresh_from_db()
        self.assertEqual(ticket.status, SupportTicket.Status.RESOLVED)
        self.assertEqual(ticket.resolution, "Fixed in v2.")

        StudySession.objects.create(
            user=self.student, duration_minutes=30, planned_minutes=45, remaining_seconds=900, status="PARTIAL"
        )
        self.assertEqual(get_student_analytics_summary(self.student)["totals"]["total_focus_minutes"], 30)
        self.assertGreaterEqual(get_admin_overview_stats()["total_users"], 2)
        self.assertEqual(get_admin_engagement_data(days=7)["days"], 7)
        self.assertGreaterEqual(get_admin_reports_data("all")["summary"]["total_students"], 1)

    def test_drf_jwt_student_and_admin_mobile_api(self):
        api = APIClient()
        # Student JWT login
        res = api.post("/api/v1/auth/login/", {"identifier": "juan_dev", "password": "Password123"}, format="json")
        self.assertEqual(res.status_code, 200)
        student_token = res.data["access"]
        api.credentials(HTTP_AUTHORIZATION=f"Bearer {student_token}")

        self.assertEqual(api.get("/api/v1/dashboard/").status_code, 200)
        self.assertEqual(api.get("/api/v1/admin/support/").status_code, 403)

        # Create subject & task via DRF
        subj_res = api.post(
            "/api/v1/subjects/",
            {
                "name": "Mobile Dev",
                "code": "IT-401",
                "semester": "1st Semester",
                "schedules": [{"day_of_week": 1, "start_time": "13:00", "end_time": "15:00"}],
            },
            format="json",
        )
        self.assertEqual(subj_res.status_code, 201)

        task_res = api.post(
            "/api/v1/tasks/",
            {
                "title": "Build Expo App",
                "subject": subj_res.data["id"],
                "due_date": (timezone.now() + timedelta(days=3)).isoformat(),
                "priority": 3,
                "recurrence": "WEEKLY",
            },
            format="json",
        )
        self.assertEqual(task_res.status_code, 201)

        # Admin JWT login -> full Admin mobile APIs
        admin_res = api.post("/api/v1/auth/login/", {"identifier": "admin@humanon.test", "password": "Password123"}, format="json")
        self.assertEqual(admin_res.status_code, 200)
        api.credentials(HTTP_AUTHORIZATION=f"Bearer {admin_res.data['access']}")

        self.assertEqual(api.get("/api/v1/admin/overview/").status_code, 200)
        self.assertEqual(api.get("/api/v1/admin/users/").status_code, 200)
        self.assertEqual(api.get("/api/v1/admin/engagement/?days=7").status_code, 200)
        self.assertEqual(api.get("/api/v1/admin/activity/").status_code, 200)
        self.assertEqual(api.get("/api/v1/admin/reports/?range=all").status_code, 200)
        self.assertEqual(api.get("/api/v1/admin/support/").status_code, 200)
        self.assertEqual(api.get("/api/v1/admin/announcements/").status_code, 200)
        self.assertEqual(api.get("/api/v1/dashboard/").status_code, 403)

        # Deactivate & reactivate student via mobile Admin API
        deact = api.patch(
            f"/api/v1/admin/users/{self.student.id}/status/",
            {"is_active": False, "reason": "Policy test"},
            format="json",
        )
        self.assertEqual(deact.status_code, 200)
        self.assertFalse(deact.data["is_active"])
        react = api.patch(f"/api/v1/admin/users/{self.student.id}/status/", {"is_active": True}, format="json")
        self.assertEqual(react.status_code, 200)
        self.assertTrue(react.data["is_active"])

    def test_general_personal_work_mode_and_flexible_tasks(self):
        api = APIClient()
        reg = api.post(
            "/api/v1/auth/register/",
            {
                "account_mode": "GENERAL",
                "first_name": "Alex",
                "last_name": "Reyes",
                "date_of_birth": "1998-06-20",
                "occupation": "Software Engineer",
                "username": "alex_work",
                "email": "alex@work.test",
                "password": "Password123",
            },
            format="json",
        )
        self.assertEqual(reg.status_code, 201)
        self.assertEqual(reg.data["user"]["account_mode"], "GENERAL")
        self.assertEqual(reg.data["user"]["occupation"], "Software Engineer")
        api.credentials(HTTP_AUTHORIZATION=f"Bearer {reg.data['access']}")

        # Onboarding should show for a brand new account
        dash = api.get("/api/v1/dashboard/")
        self.assertEqual(dash.status_code, 200)
        self.assertTrue(dash.data["onboarding"]["show"])

        # Year-Round category + flexible task with no deadline
        cat = api.post(
            "/api/v1/subjects/",
            {
                "name": "Client Work",
                "code": "WORK",
                "semester": "Year-Round",
                "color": "#047857",
                "schedules": [{"day_of_week": 0, "start_time": "09:00", "end_time": "11:00"}],
            },
            format="json",
        )
        self.assertEqual(cat.status_code, 201)
        self.assertEqual(cat.data["semester"], "Year-Round")

        flex = api.post(
            "/api/v1/tasks/",
            {
                "title": "Refactor deployment scripts",
                "subject": cat.data["id"],
                "task_type": "WORK",
                "priority": 2,
                "status": "PENDING",
                "due_date": None,
            },
            format="json",
        )
        self.assertEqual(flex.status_code, 201)
        self.assertIsNone(flex.data["due_date"])
        self.assertFalse(flex.data["is_overdue"])

        # Calendar excludes undated tasks cleanly, analytics works, and mode switches cleanly
        cal = api.get("/api/v1/calendar/")
        self.assertEqual(cal.status_code, 200)
        self.assertEqual(len(cal.data["tasks"]), 0)
        self.assertEqual(len(cal.data["class_schedules"]), 1)

        analytics = api.get("/api/v1/analytics/summary/")
        self.assertEqual(analytics.status_code, 200)

        # Switch back to STUDENT mode without losing data
        upd = api.put("/api/v1/auth/settings/", {"account_mode": "STUDENT"}, format="json")
        self.assertEqual(upd.status_code, 200)
        self.assertEqual(upd.data["data"]["account_mode"], "STUDENT")
        self.assertEqual(len(api.get("/api/v1/tasks/").data["results"]), 1)

    def test_custom_per_task_reminder_and_mute(self):
        api = APIClient()
        res = api.post("/api/v1/auth/login/", {"identifier": "juan_dev", "password": "Password123"}, format="json")
        api.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")

        # Undated task with custom remind_at in the past -> triggers notification immediately
        custom_task = api.post(
            "/api/v1/tasks/",
            {
                "title": "Buy running shoes",
                "task_type": "PERSONAL",
                "due_date": None,
                "remind_at": (timezone.now() - timedelta(minutes=2)).isoformat(),
                "reminder_enabled": True,
            },
            format="json",
        )
        self.assertEqual(custom_task.status_code, 201)

        # Dated task with reminder_enabled=False -> stays silent
        muted_task = api.post(
            "/api/v1/tasks/",
            {
                "title": "Silent backlog task",
                "due_date": (timezone.now() + timedelta(hours=2)).isoformat(),
                "reminder_enabled": False,
            },
            format="json",
        )
        self.assertEqual(muted_task.status_code, 201)

        notifs = api.get("/api/v1/notifications/").data["data"]
        titles = [n["title"] for n in notifs]
        self.assertTrue(any("Buy running shoes" in t for t in titles))
        self.assertFalse(any("Silent backlog task" in t for t in titles))
