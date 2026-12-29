import React, { useState } from "react";
import { Alert, Image, RefreshControl, ScrollView, Switch, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "../../api/client";
import { AccountMode, NotificationItem, SupportTicket, Task } from "../../api/types";
import { useAuth } from "../../auth/AuthContext";
import { NeuButton, NeuCard, NeuInput, NeuInset, NeuPill, NeuScreen } from "../../components/NeuUI";
import { sendTestLocalNotification, syncTaskReminders } from "../../services/reminders";
import { useTheme } from "../../theme/ThemeContext";
import { getWorkspaceLabels } from "../../utils/workspace";

export function MoreScreen({ navigation }: any) {
  const { palette } = useTheme();
  const { user } = useAuth();
  const ws = getWorkspaceLabels(user);
  const { data: analytics } = useQuery({
    queryKey: ["analytics"],
    queryFn: () => apiRequest<any>("/analytics/summary/"),
  });
  const t = analytics?.data?.totals || {};

  return (
    <NeuScreen>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, gap: 14 }}>
        <Text style={{ color: palette.text }} className="text-2xl font-extrabold">
          More &amp; Analytics
        </Text>

        <NeuCard className="gap-3">
          <Text style={{ color: palette.text }} className="text-base font-extrabold">
            Quick Analytics
          </Text>
          <View className="flex-row flex-wrap gap-2">
            <NeuInset className="min-w-[46%] flex-1">
              <Text style={{ color: palette.muted }} className="text-[10px] font-bold uppercase">On-Time Rate</Text>
              <Text className="text-xl font-extrabold text-emerald-600">{t.on_time_rate ?? "—"}%</Text>
            </NeuInset>
            <NeuInset className="min-w-[46%] flex-1">
              <Text style={{ color: palette.muted }} className="text-[10px] font-bold uppercase">Total Study</Text>
              <Text style={{ color: palette.text }} className="text-xl font-extrabold">{t.total_focus_hours ?? 0}h</Text>
            </NeuInset>
            <NeuInset className="min-w-[46%] flex-1">
              <Text style={{ color: palette.muted }} className="text-[10px] font-bold uppercase">Completion</Text>
              <Text style={{ color: palette.text }} className="text-xl font-extrabold">{t.completion_rate ?? 0}%</Text>
            </NeuInset>
            <NeuInset className="min-w-[46%] flex-1">
              <Text style={{ color: palette.muted }} className="text-[10px] font-bold uppercase">Streak</Text>
              <Text className="text-xl font-extrabold text-amber-600">{t.streak_days ?? 0} days</Text>
            </NeuInset>
          </View>
        </NeuCard>

        <NeuCard className="gap-2.5">
          <NeuButton title="Notifications & Announcements" onPress={() => navigation.navigate("Notifications")} />
          <NeuButton title={ws.supportLabel} onPress={() => navigation.navigate("StudentSupport")} />
          <NeuButton title={`Profile & Settings (@${user?.username})`} primary onPress={() => navigation.navigate("ProfileSettings")} />
        </NeuCard>
      </ScrollView>
    </NeuScreen>
  );
}

export function StudentSupportScreen() {
  const { palette } = useTheme();
  const qc = useQueryClient();
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [replyText, setReplyText] = useState("");

  const { data, isRefetching, refetch } = useQuery({
    queryKey: ["student-support"],
    queryFn: () => apiRequest<{ results: SupportTicket[] }>("/support/"),
  });

  const pickPhoto = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
    if (!res.canceled && res.assets[0]) setPhotoUri(res.assets[0].uri);
  };

  const submitMutation = useMutation({
    mutationFn: async () => {
      const fd = new FormData();
      fd.append("subject", subject.trim());
      fd.append("description", description.trim());
      if (photoUri) {
        fd.append("attachment", { uri: photoUri, name: "screenshot.jpg", type: "image/jpeg" } as any);
      }
      return apiRequest("/support/", { method: "POST", body: fd, isMultipart: true });
    },
    onSuccess: () => {
      setSubject("");
      setDescription("");
      setPhotoUri(null);
      Alert.alert("Submitted", "Your support request was sent to Admin.");
      qc.invalidateQueries({ queryKey: ["student-support"] });
    },
    onError: (err: any) => Alert.alert("Error", err.message),
  });

  const replyMutation = useMutation({
    mutationFn: (ticketId: number) =>
      apiRequest(`/support/${ticketId}/reply/`, {
        method: "POST",
        body: JSON.stringify({ body: replyText.trim() }),
      }),
    onSuccess: () => {
      setReplyText("");
      qc.invalidateQueries({ queryKey: ["student-support"] });
    },
  });

  const tickets = data?.results || [];
  const activeTicket = tickets.find((t) => t.id === activeId);

  return (
    <NeuScreen>
      <ScrollView showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, gap: 14 }}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { refetch(); }} />}
      >
        <NeuCard className="gap-3">
          <Text style={{ color: palette.text }} className="text-base font-extrabold">
            New Support Request
          </Text>
          <NeuInput label="Subject" value={subject} onChangeText={setSubject} placeholder="Bug Report / Account Help" />
          <NeuInput label="Description" value={description} onChangeText={setDescription} multiline placeholder="Explain what happened..." />
          <View className="flex-row gap-2">
            <NeuButton title={photoUri ? "Photo Attached ✓" : "Attach Photo"} onPress={pickPhoto} className="flex-1" />
            <NeuButton title="Send" primary loading={submitMutation.isPending} onPress={() => submitMutation.mutate()} className="flex-1" />
          </View>
        </NeuCard>

        <NeuCard className="gap-2.5">
          <Text style={{ color: palette.text }} className="text-base font-extrabold">
            My Requests
          </Text>
          {tickets.map((t) => (
            <NeuInset key={t.id} className="gap-1.5">
              <View className="flex-row items-center justify-between">
                <Text style={{ color: palette.text }} className="flex-1 text-xs font-extrabold">
                  #{t.id} {t.subject}
                </Text>
                <NeuPill label={t.status} active={activeId === t.id} onPress={() => setActiveId(activeId === t.id ? null : t.id)} />
              </View>
              {activeTicket?.id === t.id ? (
                <View className="gap-2 pt-2">
                  <Text style={{ color: palette.textSecondary }} className="text-xs">{t.description}</Text>
                  {t.attachment_url ? <Image source={{ uri: t.attachment_url }} className="h-32 w-full rounded-xl" resizeMode="contain" /> : null}
                  {t.messages.map((m) => (
                    <NeuCard key={m.id} className="p-2.5">
                      <Text style={{ color: palette.text }} className="text-[11px] font-extrabold">
                        {m.sender.short_name} ({m.sender_role})
                      </Text>
                      <Text style={{ color: palette.textSecondary }} className="text-xs">{m.body}</Text>
                    </NeuCard>
                  ))}
                  {t.status === "OPEN" ? (
                    <View className="flex-row gap-2">
                      <View className="flex-1">
                        <NeuInput value={replyText} onChangeText={setReplyText} placeholder="Write a reply..." />
                      </View>
                      <NeuButton title="Send" primary onPress={() => replyMutation.mutate(t.id)} />
                    </View>
                  ) : (
                    <Text className="text-xs font-bold text-emerald-600">Resolved: {t.resolution}</Text>
                  )}
                </View>
              ) : null}
            </NeuInset>
          ))}
        </NeuCard>
      </ScrollView>
    </NeuScreen>
  );
}

export function NotificationsScreen() {
  const { palette } = useTheme();
  const qc = useQueryClient();

  const { data, isRefetching, refetch } = useQuery({
    queryKey: ["notifications"],
    queryFn: () => apiRequest<{ data: NotificationItem[]; unread_count: number }>("/notifications/"),
  });

  const markAllMutation = useMutation({
    mutationFn: () => apiRequest("/notifications/bulk/read-all/", { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });

  const dismissMutation = useMutation({
    mutationFn: (id: number) => apiRequest(`/notifications/${id}/dismiss/`, { method: "PATCH" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });

  const items = data?.data || [];

  return (
    <NeuScreen>
      <ScrollView showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, gap: 12 }}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { refetch(); }} />}
      >
        <View className="flex-row items-center justify-between">
          <Text style={{ color: palette.text }} className="text-xl font-extrabold">
            Notifications ({data?.unread_count || 0} unread)
          </Text>
          <NeuButton title="Read All" onPress={() => markAllMutation.mutate()} />
        </View>

        {items.length ? (
          items.map((n) => (
            <NeuCard key={n.id} className="gap-1.5">
              <View className="flex-row items-center justify-between gap-2">
                <Text style={{ color: palette.text }} className="flex-1 text-sm font-extrabold">
                  {n.title}
                </Text>
                <NeuButton title="Dismiss" onPress={() => dismissMutation.mutate(n.id)} className="px-2.5 py-1" />
              </View>
              <Text style={{ color: palette.muted }} className="text-xs">{n.message}</Text>
            </NeuCard>
          ))
        ) : (
          <NeuCard className="items-center py-8">
            <Text style={{ color: palette.muted }} className="text-xs font-bold">
              All caught up! No active notifications.
            </Text>
          </NeuCard>
        )}
      </ScrollView>
    </NeuScreen>
  );
}

const REMINDER_PRESETS = [
  { label: "1h", hours: 1 },
  { label: "12h", hours: 12 },
  { label: "24h", hours: 24 },
  { label: "48h", hours: 48 },
  { label: "3d", hours: 72 },
  { label: "7d", hours: 168 },
];

const TIMEZONES = [
  "Asia/Manila",
  "Asia/Singapore",
  "UTC",
  "America/New_York",
  "America/Los_Angeles",
  "Europe/London",
];

export function ProfileSettingsScreen() {
  const { palette, isDark, toggleMode } = useTheme();
  const { user, logout, refreshProfile } = useAuth();
  const [firstName, setFirstName] = useState(user?.first_name || "");
  const [middleName, setMiddleName] = useState(user?.middle_name || "");
  const [lastName, setLastName] = useState(user?.last_name || "");
  const [dob, setDob] = useState(user?.date_of_birth || "");
  const [username, setUsername] = useState(user?.username || "");
  const [email, setEmail] = useState(user?.email || "");
  const [accountMode, setAccountMode] = useState<AccountMode>(user?.account_mode || "STUDENT");
  const [course, setCourse] = useState(user?.course || "");
  const [yearLevel, setYearLevel] = useState(user?.year_level || "");
  const [occupation, setOccupation] = useState(user?.occupation || "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [enableReminders, setEnableReminders] = useState(Boolean(user?.enable_reminders ?? true));
  const [reminderHours, setReminderHours] = useState(Number(user?.reminder_hours ?? 48));
  const [defaultStudyMins, setDefaultStudyMins] = useState(String(user?.default_estimated_minutes ?? 60));
  const [tz, setTz] = useState(user?.timezone || "Asia/Manila");
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const handleAvatarUpload = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
    if (res.canceled || !res.assets[0]) return;
    setUploadingAvatar(true);
    try {
      const fd = new FormData();
      fd.append("avatar", { uri: res.assets[0].uri, name: "avatar.jpg", type: "image/jpeg" } as any);
      await apiRequest("/auth/profile/", { method: "PUT", body: fd, isMultipart: true });
      await refreshProfile();
      Alert.alert("Updated", "Profile photo updated.");
    } catch (err: any) {
      Alert.alert("Upload Error", err.message);
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setUploadingAvatar(true);
    try {
      await apiRequest("/auth/profile/", {
        method: "PUT",
        body: JSON.stringify({ remove_avatar: true }),
      });
      await refreshProfile();
    } catch (err: any) {
      Alert.alert("Error", err.message);
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const profilePayload: Record<string, any> = {
        account_mode: accountMode,
        first_name: firstName.trim(),
        middle_name: middleName.trim(),
        last_name: lastName.trim(),
        date_of_birth: dob.trim(),
        username: username.trim(),
        email: email.trim(),
        course: course.trim(),
        year_level: yearLevel.trim(),
        occupation: occupation.trim(),
      };
      if (newPassword.trim()) {
        profilePayload.current_password = currentPassword;
        profilePayload.new_password = newPassword.trim();
      }
      await apiRequest("/auth/profile/", {
        method: "PUT",
        body: JSON.stringify(profilePayload),
      });
      await apiRequest("/auth/settings/", {
        method: "PUT",
        body: JSON.stringify({
          account_mode: accountMode,
          theme: isDark ? "dark" : "light",
          timezone: tz,
          enable_reminders: enableReminders,
          reminder_hours: reminderHours,
          default_estimated_minutes: Math.max(5, Math.min(1440, Number(defaultStudyMins) || 60)),
        }),
      });
      setCurrentPassword("");
      setNewPassword("");
      await refreshProfile();
      if (user?.role === "STUDENT") {
        const res = await apiRequest<{ results: Task[] }>("/tasks/");
        await syncTaskReminders(res.results || [], {
          ...user,
          enable_reminders: enableReminders,
          reminder_hours: reminderHours,
        });
      }
      Alert.alert("Saved", "Profile, settings, and phone reminders updated.");
    } catch (err: any) {
      Alert.alert("Error", err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <NeuScreen>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, gap: 14 }}>
        {/* Avatar & Identity Card */}
        <NeuCard className="items-center gap-3 p-5">
          {user?.avatar_url ? (
            <Image source={{ uri: user.avatar_url }} className="h-24 w-24 rounded-3xl" resizeMode="cover" />
          ) : (
            <View
              className="h-24 w-24 items-center justify-center rounded-3xl"
              style={{ backgroundColor: palette.accent }}
            >
              <Text style={{ color: palette.accentFg }} className="text-3xl font-extrabold">
                {(user?.first_name || user?.username || "U").charAt(0).toUpperCase()}
              </Text>
            </View>
          )}
          <View className="items-center">
            <Text style={{ color: palette.text }} className="text-lg font-extrabold">
              {user?.display_name}
            </Text>
            <Text style={{ color: palette.muted }} className="text-xs">
              @{user?.username} &bull; {user?.email} &bull; {user?.role}
            </Text>
          </View>
          <View className="flex-row gap-2">
            <NeuButton title="Change Photo" loading={uploadingAvatar} onPress={handleAvatarUpload} />
            {user?.avatar_url ? (
              <NeuButton title="Remove Photo" danger onPress={handleRemoveAvatar} />
            ) : null}
          </View>
        </NeuCard>

        {/* Personal & Academic Details */}
        <NeuCard className="gap-3">
          <Text style={{ color: palette.text }} className="text-base font-extrabold">
            Personal &amp; Academic Info
          </Text>
          <NeuInput label="First Name" value={firstName} onChangeText={setFirstName} />
          <NeuInput label="Middle Name (Optional)" value={middleName} onChangeText={setMiddleName} />
          <NeuInput label="Last Name" value={lastName} onChangeText={setLastName} />
          <NeuInput label="Date of Birth (YYYY-MM-DD)" value={dob} onChangeText={setDob} placeholder="2004-05-15" />
          {user?.role === "STUDENT" ? (
            <>
              <View className="gap-1.5">
                <Text style={{ color: palette.muted }} className="text-[11px] font-bold uppercase tracking-wider">
                  Workspace Mode
                </Text>
                <View className="flex-row gap-2">
                  <NeuPill
                    label="Student / Academic"
                    active={accountMode === "STUDENT"}
                    onPress={() => setAccountMode("STUDENT")}
                  />
                  <NeuPill
                    label="Personal / Work"
                    active={accountMode === "GENERAL"}
                    onPress={() => setAccountMode("GENERAL")}
                  />
                </View>
              </View>
              {accountMode === "GENERAL" ? (
                <NeuInput label="Occupation / Role" value={occupation} onChangeText={setOccupation} placeholder="e.g., Software Developer" />
              ) : (
                <>
                  <NeuInput label="Course / Program" value={course} onChangeText={setCourse} placeholder="e.g., BSIT" />
                  <NeuInput label="Year Level" value={yearLevel} onChangeText={setYearLevel} placeholder="e.g., 4th Year" />
                </>
              )}
            </>
          ) : null}
        </NeuCard>

        {/* Account & Password */}
        <NeuCard className="gap-3">
          <Text style={{ color: palette.text }} className="text-base font-extrabold">
            Account &amp; Password
          </Text>
          <NeuInput label="Username" value={username} onChangeText={setUsername} autoCapitalize="none" />
          <NeuInput label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
          <NeuInput label="Current Password" value={currentPassword} onChangeText={setCurrentPassword} secureTextEntry placeholder="Only needed to change password" />
          <NeuInput label="New Password" value={newPassword} onChangeText={setNewPassword} secureTextEntry placeholder="8+ chars, letter & number" />
        </NeuCard>

        {/* Preferences & Reminders */}
        <NeuCard className="gap-3.5">
          <Text style={{ color: palette.text }} className="text-base font-extrabold">
            Preferences
          </Text>
          <View className="flex-row items-center justify-between">
            <Text style={{ color: palette.text }} className="text-sm font-bold">
              Dark Mode
            </Text>
            <Switch value={isDark} onValueChange={() => { toggleMode(); }} />
          </View>

          <View className="gap-1.5">
            <Text style={{ color: palette.muted }} className="text-[11px] font-bold uppercase tracking-wider">
              Timezone
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {TIMEZONES.map((z) => (
                <NeuPill key={z} label={z} active={tz === z} onPress={() => setTz(z)} />
              ))}
            </ScrollView>
          </View>

          {user?.role === "STUDENT" ? (
            <>
              <View className="flex-row items-center justify-between">
                <Text style={{ color: palette.text }} className="text-sm font-bold">
                  Deadline Reminders
                </Text>
                <Switch value={enableReminders} onValueChange={setEnableReminders} />
              </View>
              <View className="gap-1.5">
                <Text style={{ color: palette.muted }} className="text-[11px] font-bold uppercase tracking-wider">
                  Reminder Lead Time
                </Text>
                <View className="flex-row flex-wrap gap-2">
                  {REMINDER_PRESETS.map((p) => (
                    <NeuPill key={p.hours} label={p.label} active={reminderHours === p.hours} onPress={() => setReminderHours(p.hours)} />
                  ))}
                </View>
              </View>
              <NeuInput
                label="Default Focus Minutes"
                value={defaultStudyMins}
                onChangeText={setDefaultStudyMins}
                keyboardType="numeric"
                placeholder="60"
              />
              <NeuButton
                title="Send Test Phone Notification (2s)"
                onPress={async () => {
                  const ok = await sendTestLocalNotification();
                  if (ok) {
                    Alert.alert("Scheduled!", "Watch the top of your phone — a test banner will appear in 2 seconds.");
                  } else {
                    Alert.alert("Permission Needed", "Please allow notifications for Humanon in your phone settings.");
                  }
                }}
              />
            </>
          ) : null}

          <NeuButton title="Save Changes" primary loading={saving} onPress={handleSave} />
        </NeuCard>

        <NeuButton title="Sign Out" danger onPress={logout} />
      </ScrollView>
    </NeuScreen>
  );
}
