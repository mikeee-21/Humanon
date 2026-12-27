from django.urls import include, path
from rest_framework.routers import DefaultRouter
from rest_framework_simplejwt.views import TokenRefreshView

from . import views

router = DefaultRouter()
router.register("subjects", views.SubjectViewSet, basename="api-subjects")
router.register("tasks", views.TaskViewSet, basename="api-tasks")
router.register("sessions", views.StudySessionViewSet, basename="api-sessions")
router.register("support", views.StudentSupportViewSet, basename="api-support")
router.register("admin/support", views.AdminSupportViewSet, basename="api-admin-support")
router.register("admin/announcements", views.AdminAnnouncementViewSet, basename="api-admin-announcements")

urlpatterns = [
    # Auth & Account
    path("auth/login/", views.LoginAPIView.as_view(), name="api-login"),
    path("auth/register/", views.RegisterAPIView.as_view(), name="api-register"),
    path("auth/refresh/", TokenRefreshView.as_view(), name="api-refresh"),
    path("auth/logout/", views.LogoutAPIView.as_view(), name="api-logout"),
    path("auth/profile/", views.ProfileAPIView.as_view(), name="api-profile"),
    path("auth/settings/", views.SettingsAPIView.as_view(), name="api-settings"),
    path("auth/push-token/", views.PushTokenAPIView.as_view(), name="api-push-token"),
    # Student composite endpoints
    path("dashboard/", views.StudentDashboardAPIView.as_view(), name="api-dashboard"),
    path("calendar/", views.StudentCalendarAPIView.as_view(), name="api-calendar"),
    path("analytics/summary/", views.StudentAnalyticsAPIView.as_view(), name="api-analytics"),
    # Shared notifications
    path("notifications/", views.NotificationsAPIView.as_view(), name="api-notifications"),
    path(
        "notifications/<int:notif_id>/<str:action_type>/",
        views.NotificationActionAPIView.as_view(),
        name="api-notification-action",
    ),
    path(
        "notifications/bulk/<str:action_type>/",
        views.NotificationBulkActionAPIView.as_view(),
        name="api-notification-bulk",
    ),
    # Full Admin Mobile endpoints
    path("admin/overview/", views.AdminOverviewAPIView.as_view(), name="api-admin-overview"),
    path("admin/users/", views.AdminUsersAPIView.as_view(), name="api-admin-users"),
    path("admin/users/<int:user_id>/status/", views.AdminUserStatusAPIView.as_view(), name="api-admin-user-status"),
    path("admin/users/<int:user_id>/role/", views.AdminUserRoleAPIView.as_view(), name="api-admin-user-role"),
    path("admin/engagement/", views.AdminEngagementAPIView.as_view(), name="api-admin-engagement"),
    path("admin/activity/", views.AdminActivityAPIView.as_view(), name="api-admin-activity"),
    path("admin/reports/", views.AdminReportsAPIView.as_view(), name="api-admin-reports"),
    path("", include(router.urls)),
]
