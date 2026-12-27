import React from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "../../api/client";
import { NeuButton, NeuCard, NeuInset, NeuScreen } from "../../components/NeuUI";
import { useTheme } from "../../theme/ThemeContext";

export function AdminDashboardScreen({ navigation }: any) {
  const { palette } = useTheme();
  const { data, isRefetching, refetch } = useQuery({
    queryKey: ["admin-overview"],
    queryFn: () => apiRequest<any>("/admin/overview/"),
  });

  const stats = data?.data || {};
  const weekly = stats.weekly_activity || [];
  const maxFocus = Math.max(1, ...weekly.map((d: any) => Number(d.focus_minutes || 0)));
  const recentUsers = data?.recent_users || [];
  const recentAnns = data?.recent_announcements || [];
  const totalTasks = Math.max(1, Number(stats.total_tasks || 0));

  return (
    <NeuScreen>
      <ScrollView showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, gap: 14 }}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { refetch(); }} />}
      >
        <View className="flex-row items-center justify-between">
          <View>
            <Text style={{ color: palette.muted }} className="text-xs font-bold">
              Admin Console
            </Text>
            <Text style={{ color: palette.text }} className="text-2xl font-extrabold">
              Platform Overview
            </Text>
          </View>
          <NeuButton title="Alerts" onPress={() => navigation.navigate("AdminNotifications")} />
        </View>

        {/* 4 KPI Cards */}
        <View className="flex-row flex-wrap gap-3">
          {[
            { label: "Users", val: stats.total_users ?? 0, sub: `${stats.active_users ?? 0} active` },
            { label: "All Tasks", val: stats.total_tasks ?? 0, sub: `${stats.overdue_tasks ?? 0} overdue` },
            { label: "Study Time", val: `${stats.total_focus_minutes ?? 0}m`, sub: `${stats.total_subjects ?? 0} subjects` },
            { label: "Support", val: stats.total_support_tickets ?? 0, sub: `${stats.open_support_tickets ?? 0} open` },
          ].map((kpi) => (
            <NeuCard key={kpi.label} className="min-w-[46%] flex-1">
              <Text style={{ color: palette.muted }} className="text-[10px] font-bold uppercase">
                {kpi.label}
              </Text>
              <Text style={{ color: palette.text }} className="mt-1 text-2xl font-extrabold">
                {kpi.val}
              </Text>
              <Text style={{ color: palette.muted }} className="mt-0.5 text-[11px]">
                {kpi.sub}
              </Text>
            </NeuCard>
          ))}
        </View>

        {/* Task Status Breakdown */}
        <NeuCard className="gap-2.5">
          <Text style={{ color: palette.text }} className="text-base font-extrabold">
            Task Status Breakdown
          </Text>
          {[
            { label: "To Do", count: stats.pending_tasks ?? 0, color: "#64748b" },
            { label: "In Progress", count: stats.in_progress_tasks ?? 0, color: "#f59e0b" },
            { label: "Completed", count: stats.completed_tasks ?? 0, color: "#10b981" },
          ].map((row) => {
            const pct = stats.total_tasks ? Math.round((row.count / totalTasks) * 100) : 0;
            return (
              <View key={row.label} className="gap-1">
                <View className="flex-row justify-between">
                  <Text style={{ color: palette.textSecondary }} className="text-xs font-bold">
                    {row.label}
                  </Text>
                  <Text style={{ color: palette.muted }} className="text-xs font-bold">
                    {row.count} ({pct}%)
                  </Text>
                </View>
                <NeuInset className="h-2.5 overflow-hidden p-0">
                  <View style={{ width: `${pct}%`, backgroundColor: row.color }} className="h-full rounded-full" />
                </NeuInset>
              </View>
            );
          })}
        </NeuCard>

        {/* 7-Day Activity Bars */}
        <NeuCard className="gap-3">
          <View className="flex-row items-center justify-between">
            <Text style={{ color: palette.text }} className="text-base font-extrabold">
              Last 7 Days Activity
            </Text>
            <Pressable onPress={() => navigation.navigate("AdminEngagement")}>
              <Text style={{ color: palette.muted }} className="text-xs font-bold">
                Engagement &rarr;
              </Text>
            </Pressable>
          </View>
          <View className="flex-row items-end justify-between gap-2 pt-2" style={{ height: 110 }}>
            {weekly.map((d: any) => {
              const barH = Math.max(8, Math.round((Number(d.focus_minutes || 0) / maxFocus) * 76));
              return (
                <View key={d.label} className="flex-1 items-center gap-1">
                  <Text style={{ color: palette.muted }} className="text-[9px] font-bold">
                    {d.focus_minutes}m
                  </Text>
                  <View style={{ height: barH, backgroundColor: palette.accent }} className="w-5 rounded-t-lg" />
                  <Text style={{ color: palette.textSecondary }} className="text-[10px] font-bold">
                    {d.label}
                  </Text>
                </View>
              );
            })}
          </View>
        </NeuCard>

        {/* Recent Accounts */}
        <NeuCard className="gap-2.5">
          <View className="flex-row items-center justify-between">
            <Text style={{ color: palette.text }} className="text-base font-extrabold">
              Recent Accounts
            </Text>
            <Pressable onPress={() => navigation.navigate("AdminUsersTab")}>
              <Text style={{ color: palette.muted }} className="text-xs font-bold">
                Manage &rarr;
              </Text>
            </Pressable>
          </View>
          {recentUsers.map((u: any) => (
            <NeuInset key={u.id} className="flex-row items-center justify-between">
              <View className="flex-1">
                <Text style={{ color: palette.text }} className="text-xs font-extrabold">
                  {u.short_name} (@{u.username})
                </Text>
                <Text style={{ color: palette.muted }} className="text-[11px]">
                  {u.email} &bull; {u.task_count} tasks
                </Text>
              </View>
              <Text style={{ color: palette.textSecondary }} className="text-[10px] font-extrabold">
                {u.role}
              </Text>
            </NeuInset>
          ))}
        </NeuCard>

        {/* Recent Announcements */}
        <NeuCard className="gap-2.5">
          <View className="flex-row items-center justify-between">
            <Text style={{ color: palette.text }} className="text-base font-extrabold">
              Recent Announcements
            </Text>
            <Pressable onPress={() => navigation.navigate("AdminAnnTab")}>
              <Text style={{ color: palette.muted }} className="text-xs font-bold">
                Broadcasts &rarr;
              </Text>
            </Pressable>
          </View>
          {recentAnns.length ? (
            recentAnns.map((a: any) => (
              <NeuInset key={a.id} className="gap-0.5">
                <Text style={{ color: palette.text }} className="text-xs font-extrabold">
                  {a.title}
                </Text>
                <Text style={{ color: palette.muted }} className="text-[11px]" numberOfLines={2}>
                  {a.audience_display} &bull; {a.body}
                </Text>
              </NeuInset>
            ))
          ) : (
            <Text style={{ color: palette.muted }} className="text-xs">
              No announcements yet.
            </Text>
          )}
        </NeuCard>
      </ScrollView>
    </NeuScreen>
  );
}
