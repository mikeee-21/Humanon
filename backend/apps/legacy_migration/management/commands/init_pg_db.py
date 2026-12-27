import os

from django.core.management.base import BaseCommand
import psycopg
from psycopg import sql


class Command(BaseCommand):
    help = "Ensure the target Django PostgreSQL database exists (creates it if missing)."

    def handle(self, *args, **options):
        db_name = os.getenv("DB_NAME", "humanon_django_db")
        db_user = os.getenv("DB_USER", "postgres")
        db_password = os.getenv("DB_PASSWORD", "12345")
        db_host = os.getenv("DB_HOST", "127.0.0.1")
        db_port = int(os.getenv("DB_PORT", "5432"))

        conn = psycopg.connect(
            host=db_host,
            port=db_port,
            dbname="postgres",
            user=db_user,
            password=db_password,
            autocommit=True,
        )
        try:
            with conn.cursor() as cur:
                cur.execute("SELECT 1 FROM pg_database WHERE datname = %s", [db_name])
                if cur.fetchone():
                    self.stdout.write(self.style.SUCCESS(f"Database '{db_name}' already exists."))
                else:
                    cur.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(db_name)))
                    self.stdout.write(self.style.SUCCESS(f"Created PostgreSQL database '{db_name}'."))
        finally:
            conn.close()
