from django.core.management.base import BaseCommand

from apps.accounts.models import User
from apps.notifications.services import sync_student_notifications


class Command(BaseCommand):
    help = "Run scheduled deadline reminder & announcement sync for all active students (with optional Expo push)."

    def add_arguments(self, parser):
        parser.add_argument(
            "--push",
            action="store_true",
            help="Dispatch Expo push notifications for newly created alerts.",
        )

    def handle(self, *args, **options):
        dispatch_push = options["push"]
        students = User.objects.filter(role=User.Role.STUDENT, is_active=True)
        count = 0
        for student in students:
            sync_student_notifications(student, dispatch_push=dispatch_push)
            count += 1
        self.stdout.write(self.style.SUCCESS(f"Synced notifications for {count} active student(s)."))
