import React, { useEffect, useState } from "react";
import { RefreshControl, ScrollView, Text, View, Pressable } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "../../api/client";
import { NeuButton, NeuCard, NeuInset, NeuScreen, PriorityBadge } from "../../components/NeuUI";
import { syncTaskReminders } from "../../services/reminders";
import { useTheme } from "../../theme/ThemeContext";
import { useAuth } from "../../auth/AuthContext";
import { getWorkspaceLabels } from "../../utils/workspace";

export function TodayScreen({ navigation }: any) {
  const { palette } = useTheme();
  const { user } = useAuth();
  const ws = getWorkspaceLabels(user);
  const qc = useQueryClient();
  const [guideDismissed, setGuideDismissed] = useState(false);

  const { data, isRefetching, refetch } = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => apiRequest<any>("/dashboard/"),
  });

  // Sync device reminders automatically on dashboard load
  useEffect(() => {
    if (data?.upcoming && user) {
      syncTaskReminders(data.upcoming, user);
    }
  }, [data?.upcoming, user]);

  const toggleMutation = useMutation({
    mutationFn: (id: number) => apiRequest(`/tasks/${id}/toggle/`, { method: "PATCH" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["tasks"] });
    },
  });

  const stats = data?.stats || {};
  const onboarding = data?.onboarding || {};
  const todayClasses = data?.today_classes || [];
  const suggestions = data?.suggestions || [];
  const upcoming = data?.upcoming || [];

  return (
    <NeuScreen>
      <ScrollView showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, gap: 16 }}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { refetch(); }} />}
      >
        <View className="flex-row items-center justify-between">
          <View>
            <Text style={{ color: palette.muted }} className="text-xs font-bold">
              Welcome back
            </Text>
            <Text style={{ color: palette.text }} className="text-2xl font-extrabold">
              {user?.short_name || user?.username}
            </Text>
          </View>
          <NeuButton
            title={`Alerts${stats.unread_notifications ? ` (${stats.unread_notifications})` : ""}`}
            onPress={() => navigation.navigate("Notifications")}
          />
        </View>

        {/* First-Time Getting Started Guide */}
        {onboarding.show && !guideDismissed ? (
          <NeuCard
            className="gap-3"
            style={{ backgroundColor: palette.accentSoft, borderColor: palette.accentSoftBorder }}
          >
            <View className="flex-row items-start justify-between gap-2">
              <View className="flex-1">
                <Text style={{ color: palette.accentSoftText }} className="text-[10px] font-extrabold uppercase tracking-wider">
                  Getting Started &bull; {ws.modeLabel}
                </Text>
                <Text style={{ color: palette.text }} className="mt-1 text-sm font-extrabold">
                  Set up your workspace in 3 quick steps
                </Text>
              </View>
              <Pressable onPress={() => setGuideDismissed(true)}>
                <Text style={{ color: palette.muted }} className="text-xs font-bold">Dismiss</Text>
              </Pressable>
            </View>
            <View className="gap-2">
              <Pressable onPress={() => navigation.navigate("SubjectsTab")}>
                <NeuInset className="flex-row items-center gap-2.5">
                  <Text style={{ color: palette.accentSoftText }} className="text-xs font-extrabold">
                    {onboarding.has_groups ? "✓" : "1."}
                  </Text>
                  <Text style={{ color: palette.text }} className="flex-1 text-xs font-bold">
                    Add your first {ws.groupSingular} &amp; weekly time block
                  </Text>
                </NeuInset>
              </Pressable>
              <Pressable onPress={() => navigation.navigate("TasksTab")}>
                <NeuInset className="flex-row items-center gap-2.5">
                  <Text style={{ color: palette.accentSoftText }} className="text-xs font-extrabold">
                    {onboarding.has_tasks ? "✓" : "2."}
                  </Text>
                  <Text style={{ color: palette.text }} className="flex-1 text-xs font-bold">
                    Create your first task (with or without a deadline)
                  </Text>
                </NeuInset>
              </Pressable>
              <Pressable onPress={() => navigation.navigate("FocusTab")}>
                <NeuInset className="flex-row items-center gap-2.5">
                  <Text style={{ color: palette.accentSoftText }} className="text-xs font-extrabold">
                    {onboarding.has_focus ? "✓" : "3."}
                  </Text>
                  <Text style={{ color: palette.text }} className="flex-1 text-xs font-bold">
                    Run a timed {ws.focusModeLabel} session
                  </Text>
                </NeuInset>
              </Pressable>
            </View>
          </NeuCard>
        ) : null}

        {/* KPI Grid */}
        <View className="flex-row flex-wrap gap-3">
          {[
            { label: "Pending", val: stats.pending_tasks ?? 0, color: "#d97706" },
            { label: "Overdue", val: stats.overdue_tasks ?? 0, color: "#e11d48" },
            { label: "Done", val: stats.completed_tasks ?? 0, color: "#059669" },
            { label: "Progress", val: `${stats.completion_pct ?? 0}%`, color: palette.text },
          ].map((kpi) => (
            <NeuCard key={kpi.label} className="min-w-[46%] flex-1">
              <Text style={{ color: palette.muted }} className="text-[11px] font-bold uppercase">
                {kpi.label}
              </Text>
              <Text style={{ color: kpi.color }} className="mt-1 text-2xl font-extrabold">
                {kpi.val}
              </Text>
            </NeuCard>
          ))}
        </View>

        {/* Today's Classes */}
        <NeuCard className="gap-3">
          <View className="flex-row items-center justify-between">
            <Text style={{ color: palette.text }} className="text-base font-extrabold">
              {ws.todayScheduleHeading}
            </Text>
            <Pressable onPress={() => navigation.navigate("SubjectsTab")}>
              <Text style={{ color: palette.muted }} className="text-xs font-bold">
                {ws.scheduleTab} &rarr;
              </Text>
            </Pressable>
          </View>
          {todayClasses.length ? (
            todayClasses.map((c: any) => (
              <NeuInset key={c.id} className="flex-row items-center justify-between">
                <View className="flex-row items-center gap-2.5">
                  <View style={{ backgroundColor: c.color }} className="h-3 w-3 rounded-full" />
                  <View>
                    <Text style={{ color: palette.text }} className="text-xs font-extrabold">
                      {c.subject_name} {c.subject_code ? `(${c.subject_code})` : ""}
                    </Text>
                    <Text style={{ color: palette.muted }} className="text-[11px]">
                      {c.formatted_label}
                    </Text>
                  </View>
                </View>
              </NeuInset>
            ))
          ) : (
            <Text style={{ color: palette.muted }} className="text-xs">
              Nothing scheduled for today.
            </Text>
          )}
        </NeuCard>

        {/* Up Next / Study Queue */}
        <NeuCard className="gap-3">
          <Text style={{ color: palette.text }} className="text-base font-extrabold">
            {ws.queueHeading}
          </Text>
          {suggestions.length ? (
            suggestions.map((t: any) => (
              <NeuInset key={t.id} className="gap-2">
                <View className="flex-row items-center justify-between gap-2">
                  <Text style={{ color: palette.text }} className="flex-1 text-sm font-extrabold" numberOfLines={1}>
                    {t.title}
                  </Text>
                  <PriorityBadge priority={t.priority} />
                </View>
                <View className="flex-row items-center justify-between">
                  <Text style={{ color: t.is_overdue ? "#e11d48" : palette.muted }} className="text-[11px] font-semibold">
                    {t.due_date ? `Due ${new Date(t.due_date).toLocaleString()}` : "Flexible (No deadline)"}
                  </Text>
                  <NeuButton
                    title="Focus"
                    primary
                    onPress={() => navigation.navigate("FocusTab", { taskId: t.id })}
                    className="px-3 py-1.5"
                  />
                </View>
              </NeuInset>
            ))
          ) : (
            <Text style={{ color: palette.muted }} className="text-xs">
              No active tasks! Tap Tasks to add one.
            </Text>
          )}
        </NeuCard>

        {/* Upcoming Deadlines */}
        <NeuCard className="gap-3">
          <View className="flex-row items-center justify-between">
            <Text style={{ color: palette.text }} className="text-base font-extrabold">
              Upcoming Deadlines
            </Text>
            <Pressable onPress={() => navigation.navigate("TasksTab")}>
              <Text style={{ color: palette.muted }} className="text-xs font-bold">
                All Tasks &rarr;
              </Text>
            </Pressable>
          </View>
          {upcoming.map((t: any) => (
            <NeuInset key={t.id} className="flex-row items-center justify-between gap-3">
              <View className="flex-1">
                <Text style={{ color: palette.text }} className="text-xs font-extrabold">
                  {t.title}
                </Text>
                <Text style={{ color: palette.muted }} className="text-[11px]">
                  {t.subject_detail?.name || "General"} &bull; {t.due_date ? new Date(t.due_date).toLocaleDateString() : "No deadline"}
                </Text>
              </View>
              <NeuButton title="Done" onPress={() => toggleMutation.mutate(t.id)} className="px-3 py-1.5" />
            </NeuInset>
          ))}
        </NeuCard>
      </ScrollView>
    </NeuScreen>
  );
}
