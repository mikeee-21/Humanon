from django.urls import path
from . import views

app_name = "support"

urlpatterns = [
    path("support/", views.student_support_view, name="student_support"),
    path("support/create/", views.student_create_ticket_view, name="create_ticket"),
    path("support/<int:ticket_id>/reply/", views.student_reply_ticket_view, name="reply_ticket"),
]
