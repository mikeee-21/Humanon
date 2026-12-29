import { Task, User } from "../api/types";

export interface WorkspaceLabels {
  isGeneral: boolean;
  modeLabel: string;
  groupSingular: string;
  groupPlural: string;
  scheduleTab: string;
  todayScheduleHeading: string;
  queueHeading: string;
  focusModeLabel: string;
  focusGeneralLabel: string;
  estTimeLabel: string;
  taskPlaceholder: string;
  subtaskPlaceholder: string;
  supportLabel: string;
  defaultSemester: "1st Semester" | "2nd Semester" | "Year-Round";
  defaultTaskType: Task["task_type"];
  taskTypes: Array<{ value: Task["task_type"]; label: string }>;
}

const ACADEMIC_TYPES: Array<{ value: Task["task_type"]; label: string }> = [
  { value: "ASSIGNMENT", label: "Assignment" },
  { value: "QUIZ", label: "Quiz" },
  { value: "EXAM", label: "Exam" },
  { value: "PROJECT", label: "Project" },
  { value: "WORK", label: "Work" },
  { value: "PERSONAL", label: "Personal" },
  { value: "MEETING", label: "Meeting" },
  { value: "ERRAND", label: "Errand" },
  { value: "HABIT", label: "Habit" },
  { value: "OTHERS", label: "Others" },
];

const GENERAL_TYPES: Array<{ value: Task["task_type"]; label: string }> = [
  { value: "WORK", label: "Work" },
  { value: "PERSONAL", label: "Personal" },
  { value: "MEETING", label: "Meeting" },
  { value: "ERRAND", label: "Errand" },
  { value: "HABIT", label: "Habit" },
  { value: "PROJECT", label: "Project" },
  { value: "OTHERS", label: "Others" },
  { value: "ASSIGNMENT", label: "Assignment" },
  { value: "QUIZ", label: "Quiz" },
  { value: "EXAM", label: "Exam" },
];

export function getWorkspaceLabels(user: User | null | undefined): WorkspaceLabels {
  const isGeneral = user?.account_mode === "GENERAL";
  if (isGeneral) {
    return {
      isGeneral: true,
      modeLabel: "Personal / Work",
      groupSingular: "Category",
      groupPlural: "Categories",
      scheduleTab: "Weekly Routines",
      todayScheduleHeading: "Today's Routines",
      queueHeading: "Up Next",
      focusModeLabel: "Focus",
      focusGeneralLabel: "General Focus",
      estTimeLabel: "Estimated Duration (Optional)",
      taskPlaceholder: "e.g., Prepare weekly report or morning workout",
      subtaskPlaceholder: "e.g., Draft summary, send follow-up",
      supportLabel: "Help & Support",
      defaultSemester: "Year-Round",
      defaultTaskType: "WORK",
      taskTypes: GENERAL_TYPES,
    };
  }
  return {
    isGeneral: false,
    modeLabel: "Student / Academic",
    groupSingular: "Subject",
    groupPlural: "Subjects",
    scheduleTab: "Weekly Timetable",
    todayScheduleHeading: "Today's Classes",
    queueHeading: "What to Study Next",
    focusModeLabel: "Study",
    focusGeneralLabel: "General Study",
    estTimeLabel: "Estimated Study Time (Optional)",
    taskPlaceholder: "e.g., Chapter 4 Reflection Paper",
    subtaskPlaceholder: "e.g., Outline Chapter 3",
    supportLabel: "Student Support",
    defaultSemester: "1st Semester",
    defaultTaskType: "ASSIGNMENT",
    taskTypes: ACADEMIC_TYPES,
  };
}
