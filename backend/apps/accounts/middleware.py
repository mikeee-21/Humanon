from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from django.utils import timezone


class UserTimezoneMiddleware:
    """Activate the logged-in user's preferred timezone for accurate local date/time rendering."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        user = getattr(request, "user", None)
        if user and user.is_authenticated and getattr(user, "timezone", None):
            try:
                timezone.activate(ZoneInfo(user.timezone))
            except ZoneInfoNotFoundError:
                timezone.deactivate()
        else:
            timezone.deactivate()
        return self.get_response(request)
