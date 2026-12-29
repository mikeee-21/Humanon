export type UserRole = "STUDENT" | "ADMIN";
export type AccountMode = "STUDENT" | "GENERAL";
export type ThemeMode = "light" | "dark";

export interface User {
  id: number;
  username: string;
  email: string;
  first_name: string;
  middle_name: string;
  last_name: string;
  display_name: string;
  short_name: string;
  date_of_birth: string | null;
  avatar_url: string | null;
  role: UserRole;
  account_mode: AccountMode;
  is_active: boolean;
  course: string;
  year_level: string;
  occupation: string;
  theme: ThemeMode;
  enable_reminders: boolean;
  reminder_hours: number;
  default_estimated_minutes: number;
  browser_notifications: boolean;
  timezone: string;
}

export interface ClassSchedule {
  id?: number;
  day_of_week: number;
  day_name?: string;
  start_time: string;
  end_time: string;
  formatted_label?: string;
}

export interface Subject {
  id: number;
  name: string;
  code: string;
  color: string;
  instructor: string;
  semester: "1st Semester" | "2nd Semester" | "Year-Round";
  schedule_summary: string;
  schedules: ClassSchedule[];
  total_tasks: number;
  pending_tasks: number;
  completed_tasks: number;
  overdue_tasks: number;
}

export interface Subtask {
  id: string;
  title: string;
  done: boolean;
}

export interface Task {
  id: number;
  subject: number | null;
  subject_detail: { id: number; name: string; code: string; color: string } | null;
  title: string;
  description: string;
  task_type:
    | "ASSIGNMENT"
    | "QUIZ"
    | "EXAM"
    | "PROJECT"
    | "WORK"
    | "PERSONAL"
    | "MEETING"
    | "ERRAND"
    | "HABIT"
    | "OTHERS";
  priority: 1 | 2 | 3;
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED";
  due_date: string | null;
  remind_at: string | null;
  reminder_enabled: boolean;
  estimated_minutes: number;
  subtasks: Subtask[];
  subtasks_total: number;
  subtasks_done: number;
  recurrence: "NONE" | "DAILY" | "WEEKLY" | "MONTHLY";
  is_overdue: boolean;
  completed_at: string | null;
  deleted_at: string | null;
}

export interface StudySession {
  id: number;
  task: number | null;
  task_title: string | null;
  subject_detail: { id: number; name: string; code: string; color: string } | null;
  duration_minutes: number;
  planned_minutes: number;
  remaining_seconds: number;
  status: "COMPLETED" | "PARTIAL";
  is_resumable: boolean;
  mode: "FOCUS" | "BREAK";
  note: string;
  completed_at: string;
}

export interface NotificationItem {
  id: number;
  task: number | null;
  announcement: number | null;
  title: string;
  message: string;
  type: string;
  announcement_level: string | null;
  is_read: boolean;
  is_dismissed: boolean;
  due_date: string | null;
  created_at: string;
}

export interface AnnouncementItem {
  id: number;
  title: string;
  body: string;
  level: "INFO" | "WARNING" | "URGENT";
  is_active: boolean;
  status_label: string;
  publish_at: string | null;
  expires_at: string | null;
  target_mode: "" | "STUDENT" | "GENERAL";
  target_course: string;
  target_year_level: string;
  audience_display: string;
  created_at: string;
}

export interface SupportMessage {
  id: number;
  sender: { id: number; username: string; short_name: string; role: UserRole; email: string; avatar_url: string | null };
  sender_role: UserRole;
  body: string;
  attachment_url: string | null;
  created_at: string;
}

export interface SupportTicket {
  id: number;
  student: { id: number; username: string; short_name: string; role: UserRole; email: string; avatar_url: string | null };
  subject: string;
  description: string;
  attachment_url: string | null;
  status: "OPEN" | "RESOLVED";
  has_unread_admin_reply: boolean;
  resolution: string;
  resolved_at: string | null;
  messages: SupportMessage[];
  created_at: string;
}
