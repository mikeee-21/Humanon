from django.urls import path
from . import views

app_name = "notifications"

urlpatterns = [
    path("notifications/", views.notifications_view, name="list"),
    path("notifications/poll/", views.notifications_poll_json, name="poll"),
    path("notifications/<int:notif_id>/read/", views.mark_read_view, name="mark_read"),
    path("notifications/read-all/", views.mark_all_read_view, name="mark_all_read"),
    path("notifications/<int:notif_id>/dismiss/", views.dismiss_view, name="dismiss"),
    path("notifications/restore/", views.restore_dismissed_view, name="restore_dismissed"),
]
