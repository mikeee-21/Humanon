# Humanon — Cross-Platform Study & Task Planner

Monorepo containing:

- `backend/` — Django web application (Django Templates + compiled Tailwind CSS + HTMX/Alpine.js) and Django REST Framework (`/api/v1/`) backed by PostgreSQL.
- `mobile/` — Expo React Native (TypeScript) + NativeWind mobile application (full Student experience + lightweight Admin Support Inbox & Announcements).

## Quick Start

### Backend (Django + Tailwind)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
npm install
npm run build:css
python manage.py migrate
python manage.py runserver
```

### Legacy PostgreSQL Migration (Optional)
```powershell
python manage.py migrate_legacy_data --dry-run
python manage.py migrate_legacy_data
```

### Mobile (Expo + NativeWind)
```powershell
cd mobile
npm install
npx expo start
```
