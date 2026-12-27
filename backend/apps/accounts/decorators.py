from functools import wraps
from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.shortcuts import redirect


def student_required(view_func):
    @login_required
    @wraps(view_func)
    def _wrapped(request, *args, **kwargs):
        if not request.user.is_active:
            messages.error(request, "Your account is deactivated. Contact an administrator.")
            return redirect("accounts:login")
        if not request.user.is_student:
            return redirect("admin_console:dashboard")
        return view_func(request, *args, **kwargs)

    return _wrapped


def admin_role_required(view_func):
    @login_required
    @wraps(view_func)
    def _wrapped(request, *args, **kwargs):
        if not request.user.is_active:
            messages.error(request, "Your account is deactivated.")
            return redirect("accounts:login")
        if not request.user.is_admin_role:
            return redirect("academics:dashboard")
        return view_func(request, *args, **kwargs)

    return _wrapped
