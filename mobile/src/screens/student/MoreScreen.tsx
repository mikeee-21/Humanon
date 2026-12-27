import React, { useState } from "react";
import { Alert, Image, RefreshControl, ScrollView, Switch, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "../../api/client";
import { NotificationItem, SupportTicket } from "../../api/types";
import { useAuth } from "../../auth/AuthContext";
import { NeuButton, NeuCard, NeuInput, NeuInset, NeuPill, NeuScreen } from "../../components/NeuUI";
import { useTheme } from "../../theme/ThemeContext";

export function MoreScreen({ navigation }: any) {
  const { palette } = useTheme();
  const { user } = useAuth();
  const { data: analytics } = useQuery({
    queryKey: ["analytics"],
    queryFn: () => apiRequest<any>("/analytics/summary/"),
  });
  const t = analytics?.data?.totals || {};

  return (
    <NeuScreen>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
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
          <NeuButton title="Student Support Chat" onPress={() => navigation.navigate("StudentSupport")} />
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
      <ScrollView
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
      <ScrollView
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

export function ProfileSettingsScreen() {
  const { palette, isDark, toggleMode } = useTheme();
  const { user, logout, refreshProfile } = useAuth();
  const [course, setCourse] = useState(user?.course || "");
  const [yearLevel, setYearLevel] = useState(user?.year_level || "");
  const [enableReminders, setEnableReminders] = useState(Boolean(user?.enable_reminders ?? true));
  const [reminderHours, setReminderHours] = useState(String(user?.reminder_hours ?? 48));
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      await apiRequest("/auth/profile/", {
        method: "PUT",
        body: JSON.stringify({ course, year_level: yearLevel }),
      });
      await apiRequest("/auth/settings/", {
        method: "PUT",
        body: JSON.stringify({
          theme: isDark ? "dark" : "light",
          enable_reminders: enableReminders,
          reminder_hours: Number(reminderHours) || 48,
        }),
      });
      await refreshProfile();
      Alert.alert("Saved", "Profile and settings updated.");
    } catch (err: any) {
      Alert.alert("Error", err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <NeuScreen>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
        <NeuCard className="gap-2">
          <Text style={{ color: palette.text }} className="text-lg font-extrabold">
            {user?.display_name}
          </Text>
          <Text style={{ color: palette.muted }} className="text-xs">
            @{user?.username} &bull; {user?.email} &bull; {user?.role}
          </Text>
        </NeuCard>

        <NeuCard className="gap-3.5">
          <View className="flex-row items-center justify-between">
            <Text style={{ color: palette.text }} className="text-sm font-bold">
              Dark Mode
            </Text>
            <Switch value={isDark} onValueChange={() => { toggleMode(); }} />
          </View>

          {user?.role === "STUDENT" ? (
            <>
              <NeuInput label="Course / Program" value={course} onChangeText={setCourse} placeholder="BSIT" />
              <NeuInput label="Year Level" value={yearLevel} onChangeText={setYearLevel} placeholder="4th Year" />
              <View className="flex-row items-center justify-between">
                <Text style={{ color: palette.text }} className="text-sm font-bold">
                  Deadline Reminders
                </Text>
                <Switch value={enableReminders} onValueChange={setEnableReminders} />
              </View>
              <NeuInput
                label="Reminder Lead Time (Hours)"
                value={reminderHours}
                onChangeText={setReminderHours}
                keyboardType="numeric"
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
