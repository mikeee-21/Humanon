from django.urls import path
from . import views

app_name = "academics"

urlpatterns = [
    path("dashboard/", views.dashboard_view, name="dashboard"),
    path("tasks/", views.tasks_list_view, name="tasks"),
    path("tasks/save/", views.task_save_view, name="task_save"),
    path("tasks/<int:task_id>/toggle/", views.task_toggle_view, name="task_toggle"),
    path("tasks/<int:task_id>/status/", views.task_status_view, name="task_status"),
    path("tasks/<int:task_id>/subtask/", views.task_subtask_toggle_view, name="task_subtask_toggle"),
    path("tasks/<int:task_id>/delete/", views.task_delete_view, name="task_delete"),
    path("tasks/<int:task_id>/restore/", views.task_restore_view, name="task_restore"),
    path("tasks/export.csv", views.tasks_export_csv, name="tasks_export_csv"),
    path("subjects/", views.subjects_view, name="subjects"),
    path("subjects/save/", views.subject_save_view, name="subject_save"),
    path("subjects/<int:subject_id>/delete/", views.subject_delete_view, name="subject_delete"),
    path("subjects/export.csv", views.subjects_export_csv, name="subjects_export_csv"),
    path("calendar/", views.calendar_view, name="calendar"),
    path("calendar/events.json", views.calendar_events_json, name="calendar_events"),
    path("focus/", views.focus_view, name="focus"),
    path("focus/log/", views.focus_log_session_view, name="focus_log"),
    path("focus/<int:session_id>/delete/", views.focus_delete_session_view, name="focus_delete"),
    path("analytics/", views.analytics_view, name="analytics"),
]
