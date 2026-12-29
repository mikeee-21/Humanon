import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { Task, User } from "../api/types";

const CHANNEL_ID = "humanon-reminders";

async function ensureChannel() {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: "Task Reminders",
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 200, 250],
      sound: "default",
      enableVibrate: true,
    });
  }
}

export async function ensureLocalNotificationPermission(): Promise<boolean> {
  if (Platform.OS === "web") return false;
  try {
    await ensureChannel();
    const { status: existing } = await Notifications.getPermissionsAsync();
    if (existing === "granted") return true;
    const { status } = await Notifications.requestPermissionsAsync();
    return status === "granted";
  } catch {
    return false;
  }
}

export async function clearAllTaskReminders(): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
  } catch {
    // Non-fatal
  }
}

export async function syncTaskReminders(tasks: Task[], user: User | null | undefined): Promise<number> {
  if (Platform.OS === "web") return 0;
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
    if (!user || user.role !== "STUDENT" || !user.enable_reminders) return 0;

    const granted = await ensureLocalNotificationPermission();
    if (!granted) return 0;

    const nowMs = Date.now();
    const leadHours = Math.max(1, Number(user.reminder_hours || 48));
    let scheduled = 0;

    for (const task of tasks) {
      if (scheduled >= 45) break; // Stay safely under iOS 64-notification OS cap
      if (task.deleted_at || task.status === "COMPLETED" || task.reminder_enabled === false) {
        continue;
      }

      const dueDate = task.due_date ? new Date(task.due_date) : null;
      const customRemind = task.remind_at ? new Date(task.remind_at) : null;
      const categoryPrefix = task.subject_detail ? `[${task.subject_detail.name}] ` : "";

      if (customRemind && !Number.isNaN(customRemind.getTime())) {
        if (customRemind.getTime() > nowMs + 5000) {
          await Notifications.scheduleNotificationAsync({
            content: {
              title: `Reminder: ${task.title}`,
              body: dueDate
                ? `${categoryPrefix}Due ${dueDate.toLocaleString()}`
                : `${categoryPrefix}${task.description || "Tap to open in Humanon"}`,
              sound: "default",
              data: { taskId: task.id },
            },
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.DATE,
              date: customRemind,
              channelId: Platform.OS === "android" ? CHANNEL_ID : undefined,
            },
          });
          scheduled += 1;
        }
        continue;
      }

      if (dueDate && !Number.isNaN(dueDate.getTime())) {
        const primaryMs = dueDate.getTime() - leadHours * 3600 * 1000;
        if (primaryMs > nowMs + 5000) {
          await Notifications.scheduleNotificationAsync({
            content: {
              title: `Upcoming: ${task.title}`,
              body: `${categoryPrefix}Due ${dueDate.toLocaleString()}`,
              sound: "default",
              data: { taskId: task.id },
            },
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.DATE,
              date: new Date(primaryMs),
              channelId: Platform.OS === "android" ? CHANNEL_ID : undefined,
            },
          });
          scheduled += 1;
        }

        // Also schedule a 1-hour heads-up if default lead time is longer than 1 hour
        if (leadHours > 1 && scheduled < 45) {
          const oneHourBeforeMs = dueDate.getTime() - 3600 * 1000;
          if (oneHourBeforeMs > nowMs + 5000) {
            await Notifications.scheduleNotificationAsync({
              content: {
                title: `Due in 1 hour: ${task.title}`,
                body: `${categoryPrefix}Due ${dueDate.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`,
                sound: "default",
                data: { taskId: task.id },
              },
              trigger: {
                type: Notifications.SchedulableTriggerInputTypes.DATE,
                date: new Date(oneHourBeforeMs),
                channelId: Platform.OS === "android" ? CHANNEL_ID : undefined,
              },
            });
            scheduled += 1;
          }
        }
      }
    }

    return scheduled;
  } catch {
    return 0;
  }
}

export async function sendTestLocalNotification(): Promise<boolean> {
  const granted = await ensureLocalNotificationPermission();
  if (!granted) return false;
  await Notifications.scheduleNotificationAsync({
    content: {
      title: "Humanon Reminder Test",
      body: "Top-of-screen alerts are working! Your upcoming task reminders will show up here.",
      sound: "default",
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: 2,
      channelId: Platform.OS === "android" ? CHANNEL_ID : undefined,
    },
  });
  return true;
}
