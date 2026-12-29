from datetime import date
import re
from zoneinfo import available_timezones

from django import forms
from django.core.exceptions import ValidationError

from .models import User

NAME_RE = re.compile(r"^[a-zA-Z\u00C0-\u00FF\s'.-]{2,60}$")
USERNAME_RE = re.compile(r"^[a-zA-Z0-9._]{3,30}$")

COMMON_TIMEZONES = [
    ("Asia/Manila", "Asia/Manila (PHT, UTC+8)"),
    ("Asia/Singapore", "Asia/Singapore (SGT, UTC+8)"),
    ("Asia/Tokyo", "Asia/Tokyo (JST, UTC+9)"),
    ("UTC", "UTC"),
    ("America/New_York", "America/New_York (ET)"),
    ("America/Los_Angeles", "America/Los_Angeles (PT)"),
    ("Europe/London", "Europe/London (GMT/BST)"),
]


def validate_dob(dob: date | None, required: bool = True):
    if not dob:
        if required:
            raise ValidationError("Date of birth is required.")
        return None
    today = date.today()
    if dob > today:
        raise ValidationError("Date of birth cannot be in the future.")
    age = today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))
    if age < 13:
        raise ValidationError("You must be at least 13 years old to create an account.")
    if age > 120:
        raise ValidationError("Please enter a valid date of birth.")
    return dob


def validate_password_strength(password: str):
    if len(password) < 8:
        raise ValidationError("Password must be at least 8 characters.")
    if not re.search(r"[a-zA-Z]", password) or not re.search(r"[0-9]", password):
        raise ValidationError("Password must include at least 1 letter and 1 number.")
    return password


class LoginForm(forms.Form):
    identifier = forms.CharField(max_length=150, label="Username or Email")
    password = forms.CharField(widget=forms.PasswordInput, label="Password")


class RegisterForm(forms.Form):
    account_mode = forms.ChoiceField(
        choices=User.AccountMode.choices,
        required=False,
        initial=User.AccountMode.STUDENT,
    )
    first_name = forms.CharField(max_length=60)
    middle_name = forms.CharField(max_length=60, required=False)
    last_name = forms.CharField(max_length=60)
    date_of_birth = forms.DateField(widget=forms.DateInput(attrs={"type": "date"}))
    course = forms.CharField(max_length=100, required=False)
    year_level = forms.CharField(max_length=50, required=False)
    occupation = forms.CharField(max_length=100, required=False)
    username = forms.CharField(max_length=30)
    email = forms.EmailField(max_length=150)
    password = forms.CharField(widget=forms.PasswordInput)
    confirm_password = forms.CharField(widget=forms.PasswordInput)

    def clean_account_mode(self):
        v = (self.cleaned_data.get("account_mode") or User.AccountMode.STUDENT).upper()
        return v if v in (User.AccountMode.STUDENT, User.AccountMode.GENERAL) else User.AccountMode.STUDENT

    def clean_first_name(self):
        v = self.cleaned_data["first_name"].strip()
        if not NAME_RE.match(v):
            raise ValidationError("Please enter a valid first name (at least 2 letters).")
        return v

    def clean_last_name(self):
        v = self.cleaned_data["last_name"].strip()
        if not NAME_RE.match(v):
            raise ValidationError("Please enter a valid last name (at least 2 letters).")
        return v

    def clean_date_of_birth(self):
        return validate_dob(self.cleaned_data.get("date_of_birth"), required=True)

    def clean_username(self):
        v = self.cleaned_data["username"].strip()
        if not USERNAME_RE.match(v):
            raise ValidationError("Username must be 3–30 characters (letters, numbers, dots, or underscores).")
        if User.objects.filter(username__iexact=v).exists():
            raise ValidationError("That username is already taken.")
        return v

    def clean_email(self):
        v = self.cleaned_data["email"].strip().lower()
        if User.objects.filter(email__iexact=v).exists():
            raise ValidationError("An account with that email already exists.")
        return v

    def clean_password(self):
        return validate_password_strength(self.cleaned_data["password"])

    def clean(self):
        cleaned = super().clean()
        if cleaned.get("password") and cleaned.get("confirm_password"):
            if cleaned["password"] != cleaned["confirm_password"]:
                self.add_error("confirm_password", "Passwords do not match.")
        return cleaned


class ProfileForm(forms.ModelForm):
    current_password = forms.CharField(required=False, widget=forms.PasswordInput)
    new_password = forms.CharField(required=False, widget=forms.PasswordInput)

    class Meta:
        model = User
        fields = [
            "first_name",
            "middle_name",
            "last_name",
            "date_of_birth",
            "account_mode",
            "course",
            "year_level",
            "occupation",
            "username",
            "email",
        ]

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        is_student = self.instance.is_student if self.instance and self.instance.pk else True
        self.fields["first_name"].required = is_student
        self.fields["last_name"].required = is_student
        self.fields["date_of_birth"].required = is_student

    def clean_username(self):
        v = self.cleaned_data["username"].strip()
        if not USERNAME_RE.match(v):
            raise ValidationError("Username must be 3–30 characters (letters, numbers, dots, or underscores).")
        if User.objects.filter(username__iexact=v).exclude(pk=self.instance.pk).exists():
            raise ValidationError("That username is already taken.")
        return v

    def clean_email(self):
        v = self.cleaned_data["email"].strip().lower()
        if User.objects.filter(email__iexact=v).exclude(pk=self.instance.pk).exists():
            raise ValidationError("An account with that email already exists.")
        return v

    def clean_date_of_birth(self):
        is_student = self.instance.is_student if self.instance and self.instance.pk else True
        return validate_dob(self.cleaned_data.get("date_of_birth"), required=is_student)

    def clean(self):
        cleaned = super().clean()
        new_pw = cleaned.get("new_password")
        cur_pw = cleaned.get("current_password")
        if new_pw:
            if not cur_pw:
                self.add_error("current_password", "Enter your current password to set a new password.")
            elif not self.instance.check_password(cur_pw):
                self.add_error("current_password", "Current password is incorrect.")
            else:
                try:
                    validate_password_strength(new_pw)
                except ValidationError as exc:
                    self.add_error("new_password", exc)
        return cleaned


class SettingsForm(forms.ModelForm):
    timezone = forms.ChoiceField(choices=COMMON_TIMEZONES)
    reminder_hours = forms.TypedChoiceField(
        choices=[
            (1, "1 Hour Before"),
            (12, "12 Hours Before"),
            (24, "24 Hours Before"),
            (48, "48 Hours Before"),
            (72, "3 Days Before"),
            (168, "7 Days Before"),
        ],
        coerce=int,
    )

    class Meta:
        model = User
        fields = [
            "account_mode",
            "theme",
            "enable_reminders",
            "reminder_hours",
            "default_estimated_minutes",
            "browser_notifications",
            "timezone",
        ]

    def clean_timezone(self):
        tz = self.cleaned_data["timezone"]
        if tz not in available_timezones():
            raise ValidationError("Invalid timezone.")
        return tz

    def clean_default_estimated_minutes(self):
        val = int(self.cleaned_data.get("default_estimated_minutes") or 60)
        if val < 5 or val > 1440:
            raise ValidationError("Default study time must be between 5 and 1440 minutes.")
        return val
