import json

from django.contrib import messages
from django.contrib.auth import login, logout, update_session_auth_hash
from django.contrib.auth.decorators import login_required
from django.core.exceptions import ValidationError
from django.db.models import Q
from django.http import JsonResponse
from django.shortcuts import redirect, render
from django.views.decorators.http import require_POST

from .forms import LoginForm, ProfileForm, RegisterForm, SettingsForm
from .models import User
from .utils import normalize_uploaded_image


def landing_view(request):
    return render(request, "landing.html")


def login_view(request):
    if request.user.is_authenticated:
        return redirect("admin_console:dashboard" if request.user.is_admin_role else "academics:dashboard")

    form = LoginForm(request.POST or None)
    if request.method == "POST" and form.is_valid():
        identifier = form.cleaned_data["identifier"].strip()
        password = form.cleaned_data["password"]
        user = User.objects.filter(Q(username__iexact=identifier) | Q(email__iexact=identifier.lower())).first()
        if not user or not user.check_password(password):
            form.add_error(None, "Incorrect username, email, or password.")
        elif not user.is_active:
            form.add_error(None, "Account is deactivated. Please contact an administrator.")
        else:
            login(request, user)
            next_url = request.GET.get("next")
            if next_url and next_url.startswith("/"):
                return redirect(next_url)
            return redirect("admin_console:dashboard" if user.is_admin_role else "academics:dashboard")

    return render(request, "accounts/login.html", {"form": form})


def register_view(request):
    if request.user.is_authenticated:
        return redirect("admin_console:dashboard" if request.user.is_admin_role else "academics:dashboard")

    form = RegisterForm(request.POST or None)
    if request.method == "POST" and form.is_valid():
        data = form.cleaned_data
        is_first_user = not User.objects.exists()
        role = User.Role.ADMIN if is_first_user else User.Role.STUDENT

        user = User.objects.create_user(
            username=data["username"],
            email=data["email"],
            password=data["password"],
            first_name=data["first_name"],
            middle_name=data.get("middle_name", "").strip(),
            last_name=data["last_name"],
            date_of_birth=data["date_of_birth"],
            account_mode=data.get("account_mode", User.AccountMode.STUDENT),
            course=" ".join(data.get("course", "").strip().split()),
            year_level=" ".join(data.get("year_level", "").strip().split()),
            occupation=" ".join(data.get("occupation", "").strip().split()),
            role=role,
            is_staff=is_first_user,
            is_superuser=is_first_user,
        )
        login(request, user)
        messages.success(
            request,
            "Admin account created! Welcome to Humanon." if is_first_user else "Welcome to Humanon! Your account is ready.",
        )
        return redirect("admin_console:dashboard" if user.is_admin_role else "academics:dashboard")

    return render(request, "accounts/register.html", {"form": form})


@require_POST
def logout_view(request):
    logout(request)
    messages.info(request, "You have been signed out.")
    return redirect("accounts:login")


@login_required
def profile_view(request):
    user = request.user
    if request.method == "POST":
        action = request.POST.get("action", "save_profile")
        if action == "upload_avatar":
            file_obj = request.FILES.get("avatar")
            if file_obj:
                try:
                    img = normalize_uploaded_image(file_obj, max_dim=640, prefix=f"avatar_{user.id}")
                    user.avatar.save(img.name, img, save=True)
                    messages.success(request, "Profile photo saved!")
                except ValidationError as exc:
                    messages.error(request, exc.message)
            return redirect("accounts:profile")

        if action == "remove_avatar":
            if user.avatar:
                user.avatar.delete(save=True)
                messages.success(request, "Profile photo removed.")
            return redirect("accounts:profile")

        form = ProfileForm(request.POST, instance=user)
        if form.is_valid():
            updated = form.save(commit=False)
            updated.course = " ".join((updated.course or "").strip().split())
            updated.year_level = " ".join((updated.year_level or "").strip().split())
            updated.occupation = " ".join((updated.occupation or "").strip().split())
            new_pw = form.cleaned_data.get("new_password")
            if new_pw:
                updated.set_password(new_pw)
            updated.save()
            if new_pw:
                update_session_auth_hash(request, updated)
            messages.success(request, "Profile updated successfully!")
            return redirect("accounts:profile")
    else:
        form = ProfileForm(instance=user)

    return render(
        request,
        "accounts/profile.html",
        {
            "form": form,
            "page_title": "My Profile",
            "page_subtitle": "Manage your personal details, academic info, and password",
        },
    )


@login_required
def settings_view(request):
    user = request.user
    if request.method == "POST":
        form = SettingsForm(request.POST, instance=user)
        if form.is_valid():
            form.save()
            messages.success(request, "Preferences saved!")
            return redirect("accounts:settings")
    else:
        form = SettingsForm(instance=user)

    return render(
        request,
        "accounts/settings.html",
        {
            "form": form,
            "page_title": "Settings",
            "page_subtitle": (
                "Choose your theme and console preferences"
                if user.is_admin_role
                else "Switch workspace mode (Student / Personal & Work), theme, reminders, and timezone"
            ),
        },
    )


@login_required
@require_POST
def toggle_theme_view(request):
    try:
        payload = json.loads(request.body.decode("utf-8")) if request.body else {}
    except json.JSONDecodeError:
        payload = {}
    requested = payload.get("theme")
    next_theme = requested if requested in ("light", "dark") else (
        "light" if request.user.theme == "dark" else "dark"
    )
    request.user.theme = next_theme
    request.user.save(update_fields=["theme"])
    return JsonResponse({"theme": next_theme})
