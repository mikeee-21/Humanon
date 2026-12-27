# Humanon — Cross-Platform Study & Task Planner

**Humanon** is a full-stack, cross-platform academic productivity and administration platform built for students and school administrators. It brings academic tasks, conflict-checked class schedules, a cross-device focus timer, customizable deadline reminders, productivity analytics, announcements, and live support into one unified workspace across **Web** and **Mobile**.

Both platforms share a single **Django + PostgreSQL** backend and versioned **REST API (`/api/v1/`)**, ensuring real-time data consistency whether a user works on a desktop browser or the React Native mobile app.

---

## Table of Contents

- [Project Overview](#project-overview)
- [Tech Stack](#tech-stack)
- [Key Features](#key-features)
  - [Student Workspace (Web & Mobile)](#student-workspace-web--mobile)
  - [Admin Console (Web & Mobile)](#admin-console-web--mobile)
  - [UI/UX & Cross-Platform Highlights](#uiux--cross-platform-highlights)
- [Project Architecture](#project-architecture)
- [REST API Overview](#rest-api-overview)
- [Getting Started](#getting-started)
  - [Prerequisites](#prerequisites)
  - [1. Backend Setup (Django + Tailwind CSS + PostgreSQL)](#1-backend-setup-django--tailwind-css--postgresql)
  - [2. Mobile App Setup (Expo React Native + NativeWind)](#2-mobile-app-setup-expo-react-native--nativewind)
  - [3. Legacy PostgreSQL Migration (Optional)](#3-legacy-postgresql-migration-optional)
- [Testing & Verification](#testing--verification)

---

## Project Overview

Students often juggle assignments, quizzes, exams, repeating weekly tasks, overlapping class schedules, and study sessions across disconnected apps. Meanwhile, administrators need visibility into student engagement, a clean channel to broadcast targeted announcements, and a responsive support system.

Humanon solves this with two clearly defined roles:

| Role | Purpose | Supported Platforms |
| :--- | :--- | :--- |
| **Student** | Organizes subjects, weekly class timetables, tasks, recurring deadlines, focus sessions, reminders, analytics, and support requests. | Web App & Mobile App |
| **Admin** | Monitors platform health, manages student accounts, reviews engagement & activity logs, resolves support tickets, broadcasts targeted announcements, and generates reports. | Web App & Mobile App |

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Web Frontend** | Django Templates, Tailwind CSS v4 (compiled), Clean Slate & Refined Emerald UI (Light & Dark), FullCalendar, Chart.js, Lucide Icons, custom Animate-on-Scroll (`motion.js`) |
| **Backend & API** | Python, Django 5.2+/6.0, Django REST Framework (DRF), SimpleJWT (access + rotating refresh tokens with blacklisting), `drf-spectacular` (OpenAPI / Swagger UI), WhiteNoise |
| **Database** | PostgreSQL (`psycopg` v3) using Django ORM + parameterized Raw SQL for complex analytics and engagement aggregations |
| **Mobile App** | Expo SDK 58, React Native 0.88, TypeScript, NativeWind v4, React Navigation (Bottom Tabs + Native Stack), TanStack Query v5, Expo SecureStore, Expo Image Picker, Expo Notifications, Lucide React Native |

---

## Key Features

### Student Workspace (Web & Mobile)
- **Smart Today Dashboard:** Displays today's priority tasks, upcoming deadlines, smart-ranked study queue, active classes, and quick KPIs.
- **Task Management & Recurring Tasks:** Create, edit, filter, and organize assignments, quizzes, exams, and projects with priorities (*Low*, *Medium*, *High*), Kanban/list workflows, subtasks, recurring schedules (`DAILY`, `WEEKLY`, `MONTHLY`), soft-delete Trash restore, and CSV export.
- **Subjects & Conflict-Free Weekly Timetable:** Manage subjects per semester with structured Monday–Sunday class slots and automatic overlap detection to prevent double-booked classes.
- **Unified Academic Calendar:** View recurring weekly class schedules and assignment deadlines together in one calendar view.
- **Cross-Device Resumable Focus Timer:** Study & Break Pomodoro timer with database-persisted sessions so partial and completed study sessions sync across devices.
- **Productivity Analytics:** Track total study hours, task completion rates, subject breakdowns, and weekly study streaks.
- **Customizable Reminders & Notifications:** Configure deadline reminder lead times (`12h`, `24h`, `48h`, `3d`, `7d`), notification toggles, timezone preferences, and read/archive inbox actions.
- **Student Support Chat:** Submit support inquiries with optional image attachments and view real-time admin responses and resolution notes.
- **Profile & Preferences:** Manage personal/academic info (course, year level, date of birth), password changes, and synchronized light/dark theme preferences.

### Admin Console (Web & Mobile)
- **Executive Overview Dashboard:** Platform-wide KPIs covering active students, task completion metrics, study hours logged, and open support tickets.
- **User Management:** Search, filter, inspect student profiles and academic activity, and activate/deactivate accounts.
- **Student Engagement Analytics:** Identify active vs. at-risk students using SQL-backed engagement metrics.
- **Targeted Announcements:** Create, edit, and broadcast announcements to all students or targeted cohorts by course and year level.
- **Support Inbox:** Review incoming student tickets, view attached screenshots, reply in-thread, and close tickets with custom resolution notes.
- **Activity Audit Log:** Track administrative and system events with full audit visibility.
- **Platform Reports:** Review structured platform metrics and operational summaries.

### UI/UX & Cross-Platform Highlights
- **Clean Slate & Refined Emerald Design System:** Consistent White + Tailwind Slate + Refined Emerald (`#047857`) Light and Dark modes across both Web and Mobile, paired with a custom geometric Emerald `'H'` Checkmark brand icon.
- **Smooth Motion:** Animate-on-Scroll staggered reveals, directional hero entrances, KPI counter animations, and card elevation transitions on Web; animated Splash/Loading Screen, Mobile Landing Page, spring-press buttons, and smooth screen transitions on Mobile.
- **Zero-Config LAN Detection on Mobile:** Automatically resolves your local machine's IP from Expo Go when testing on a physical phone over Wi-Fi (with optional `EXPO_PUBLIC_API_URL` override).

---

## Project Architecture

```text
Humanon/
├── backend/                        # Django Web App + REST API
│   ├── config/                     # Settings, URLs, WSGI/ASGI
│   ├── apps/
│   │   ├── accounts/               # Custom User model, auth, profile, settings, timezone middleware
│   │   ├── academics/              # Subjects, ClassSchedules, Tasks, Subtasks, FocusSessions, Calendar
│   │   ├── notifications/          # In-app notifications, deadline reminders, push tokens
│   │   ├── support/                # Support tickets, messages, image uploads, resolution notes
│   │   ├── analytics/              # Student & platform analytics (ORM + parameterized Raw SQL)
│   │   ├── admin_console/          # Web Admin Console views & workflows
│   │   ├── api/                    # Versioned DRF API (/api/v1/) for Student & Admin mobile parity
│   │   └── legacy_migration/       # Management commands for DB init & legacy Node.js data import
│   ├── templates/                  # Django HTML templates (Landing, Auth, Student, Admin)
│   ├── static/                     # Tailwind CSS input/output, motion.js, brand images
│   ├── requirements.txt
│   └── package.json                # Tailwind CSS v4 build scripts
│
├── mobile/                         # Expo React Native + NativeWind App
│   ├── assets/                     # App logo & landing hero assets
│   ├── src/
│   │   ├── api/                    # API client, JWT auto-refresh, TypeScript models
│   │   ├── auth/                   # AuthContext & SecureStore token management
│   │   ├── components/             # Reusable animated Slate & Emerald UI primitives (NeuUI)
│   │   ├── navigation/             # Splash, Landing/Auth stack, Student Tabs, Admin Tabs
│   │   ├── screens/
│   │   │   ├── auth/               # SplashScreen, LandingScreen, LoginScreen, RegisterScreen
│   │   │   ├── student/            # Today, Tasks, Subjects, Focus, More/Support/Profile
│   │   │   └── admin/              # Overview, Users, Support, Announcements, Engagement/Logs/Reports
│   │   └── theme/                  # Light/Dark Slate & Emerald palette provider
│   ├── App.tsx
│   └── package.json
│
├── .gitignore
└── README.md
```

---

## REST API Overview

All mobile clients communicate with the Django backend under `/api/v1/`. Interactive OpenAPI / Swagger documentation is available locally at `http://127.0.0.1:8000/api/docs/`.

| Group | Key Endpoints |
| :--- | :--- |
| **Auth & Account** | `POST /auth/login/`, `POST /auth/register/`, `POST /auth/refresh/`, `POST /auth/logout/`, `GET/PATCH /auth/profile/`, `GET/PATCH /auth/settings/`, `POST /auth/push-token/` |
| **Student Core** | `GET /dashboard/`, `GET /calendar/`, `GET /analytics/summary/`, `/subjects/`, `/tasks/`, `/sessions/`, `/support/` |
| **Notifications** | `GET /notifications/`, `POST /notifications/<id>/<action>/`, `POST /notifications/bulk/<action>/` |
| **Admin Console** | `GET /admin/overview/`, `GET /admin/users/`, `POST /admin/users/<id>/status/`, `POST /admin/users/<id>/role/`, `GET /admin/engagement/`, `GET /admin/activity/`, `GET /admin/reports/`, `/admin/support/`, `/admin/announcements/` |

---

## Getting Started

### Prerequisites
- **Python 3.11+**
- **Node.js 18+ & npm**
- **PostgreSQL 14+**
- **Expo Go** (SDK 58) on Android or iOS for mobile testing

---

### 1. Backend Setup (Django + Tailwind CSS + PostgreSQL)

1. Navigate to `backend/` and create your environment file:
   ```powershell
   cd backend
   copy .env.example .env
   ```
   Update `.env` with your PostgreSQL credentials (`DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT`).

2. Create a Python virtual environment and install dependencies:
   ```powershell
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   ```

3. Install frontend CSS dependencies and build Tailwind CSS:
   ```powershell
   npm install
   npm run build:css
   ```

4. Initialize PostgreSQL database, apply migrations, and collect static files:
   ```powershell
   python manage.py init_pg_db
   python manage.py migrate
   python manage.py collectstatic --noinput
   ```

5. Start the Django server (bound to `0.0.0.0:8000` so both your browser and phone on the same Wi-Fi can connect):
   ```powershell
   python manage.py runserver 0.0.0.0:8000
   ```
   - Web App: `http://127.0.0.1:8000/`
   - Swagger API Docs: `http://127.0.0.1:8000/api/docs/`

---

### 2. Mobile App Setup (Expo React Native + NativeWind)

1. Navigate to `mobile/` and install packages:
   ```powershell
   cd mobile
   npm install --legacy-peer-deps
   ```

2. Start Expo Metro Bundler:
   ```powershell
   npx expo start -c
   ```

3. Make sure your phone and laptop are connected to the **same Wi-Fi network**, then scan the QR code with **Expo Go**.
   - *(Optional)* To point the mobile app at a custom server URL, create `mobile/.env` with:
     ```env
     EXPO_PUBLIC_API_URL=http://<YOUR_PC_LAN_IP>:8000/api/v1
     ```

---

### 3. Legacy PostgreSQL Migration (Optional)

If migrating existing users and records from the legacy Node.js/Sequelize database (`humanon_db`), configure `LEGACY_DB_*` in `backend/.env` and run:

```powershell
cd backend
python manage.py migrate_legacy_data --dry-run
python manage.py migrate_legacy_data
```

Migrated bcrypt password hashes remain valid and are automatically upgraded to Django's PBKDF2 hasher on login.

---

## Testing & Verification

**Backend checks & API test suite:**
```powershell
cd backend
.\.venv\Scripts\python.exe manage.py check
.\.venv\Scripts\python.exe manage.py test apps.api
```

**Mobile TypeScript verification:**
```powershell
cd mobile
npm run typecheck
```
