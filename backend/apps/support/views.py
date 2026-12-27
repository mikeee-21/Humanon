import csv

from django.contrib import messages
from django.core.exceptions import ValidationError
from django.core.paginator import Paginator
from django.db.models import Q
from django.http import HttpResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.utils import timezone
from django.views.decorators.http import require_POST

from apps.accounts.decorators import student_required
from .models import SupportTicket
from .services import create_support_ticket, reply_to_ticket


@student_required
def student_support_view(request):
    status_filter = request.GET.get("status", "ALL").upper()
    q = request.GET.get("q", "").strip()
    selected_id = request.GET.get("ticket", "").strip()

    base_qs = SupportTicket.objects.filter(student=request.user).prefetch_related("messages__sender")
    open_count = base_qs.filter(status=SupportTicket.Status.OPEN).count()
    resolved_count = base_qs.filter(status=SupportTicket.Status.RESOLVED).count()

    qs = base_qs
    if status_filter in (SupportTicket.Status.OPEN, SupportTicket.Status.RESOLVED):
        qs = qs.filter(status=status_filter)
    if q:
        qs = qs.filter(Q(subject__icontains=q) | Q(description__icontains=q) | Q(resolution__icontains=q))

    paginator = Paginator(qs, 20)
    page_obj = paginator.get_page(request.GET.get("page", 1))

    active_ticket = None
    if selected_id.isdigit():
        active_ticket = base_qs.filter(id=int(selected_id)).first()
        if active_ticket and active_ticket.has_unread_admin_reply:
            active_ticket.has_unread_admin_reply = False
            active_ticket.save(update_fields=["has_unread_admin_reply", "updated_at"])

    return render(
        request,
        "support/student_support.html",
        {
            "page_title": "Student Support",
            "page_subtitle": "Report an issue, ask a question, or chat with the admin team",
            "tickets": page_obj.object_list,
            "page_obj": page_obj,
            "active_ticket": active_ticket,
            "status_filter": status_filter,
            "q": q,
            "open_count": open_count,
            "resolved_count": resolved_count,
            "total_count": open_count + resolved_count,
            "topics": ["Bug Report", "Account Help", "Tasks & Subjects", "Suggestion", "Feedback"],
        },
    )


@student_required
@require_POST
def student_create_ticket_view(request):
    try:
        ticket = create_support_ticket(
            student=request.user,
            subject=request.POST.get("subject", ""),
            description=request.POST.get("description", ""),
            attachment_file=request.FILES.get("attachment"),
        )
        messages.success(request, f"Support Request #{ticket.id} submitted! You'll be alerted when Admin replies.")
        return redirect(f"/support/?ticket={ticket.id}")
    except ValidationError as exc:
        messages.error(request, exc.message)
        return redirect("support:student_support")


@student_required
@require_POST
def student_reply_ticket_view(request, ticket_id: int):
    ticket = get_object_or_404(SupportTicket, id=ticket_id, student=request.user)
    try:
        reply_to_ticket(
            ticket=ticket,
            sender=request.user,
            body=request.POST.get("body", ""),
            attachment_file=request.FILES.get("attachment"),
        )
        messages.success(request, "Reply sent!")
    except ValidationError as exc:
        messages.error(request, exc.message)
    return redirect(f"/support/?ticket={ticket.id}")
