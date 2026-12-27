from django.urls import path
from . import views

app_name = "admin_console"

urlpatterns = [
    path("admin-console/", views.dashboard_view, name="dashboard"),
    path("admin-console/users/", views.users_view, name="users"),
    path("admin-console/users/<int:user_id>/toggle/", views.user_toggle_status_view, name="user_toggle_status"),
    path("admin-console/users/export.csv", views.users_export_csv, name="users_export_csv"),
    path("admin-console/engagement/", views.engagement_view, name="engagement"),
    path("admin-console/engagement/export.csv", views.engagement_export_csv, name="engagement_export_csv"),
    path("admin-console/announcements/", views.announcements_view, name="announcements"),
    path("admin-console/announcements/save/", views.announcement_save_view, name="announcement_save"),
    path("admin-console/announcements/<int:ann_id>/toggle/", views.announcement_toggle_view, name="announcement_toggle"),
    path("admin-console/announcements/<int:ann_id>/delete/", views.announcement_delete_view, name="announcement_delete"),
    path("admin-console/support/", views.support_inbox_view, name="support_inbox"),
    path("admin-console/support/<int:ticket_id>/reply/", views.admin_support_reply_view, name="support_reply"),
    path("admin-console/support/<int:ticket_id>/resolve/", views.admin_support_resolve_view, name="support_resolve"),
    path("admin-console/support/export.csv", views.support_export_csv, name="support_export_csv"),
    path("admin-console/activity/", views.activity_log_view, name="activity"),
    path("admin-console/activity/export.csv", views.activity_export_csv, name="activity_export_csv"),
    path("admin-console/reports/", views.reports_view, name="reports"),
    path("admin-console/reports/export.csv", views.reports_export_csv, name="reports_export_csv"),
]
