import React, { useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthContext";
import { NeuButton, NeuCard, NeuInput, NeuInset, NeuPill, NeuScreen } from "../../components/NeuUI";
import { useTheme } from "../../theme/ThemeContext";

export function AdminMoreScreen({ navigation }: any) {
  const { palette } = useTheme();
  const { user } = useAuth();
  return (
    <NeuScreen>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, gap: 14 }}>
        <Text style={{ color: palette.text }} className="text-2xl font-extrabold">
          Admin Tools
        </Text>
        <NeuCard className="gap-2.5">
          <NeuButton title="Student Engagement (7d / 30d)" onPress={() => navigation.navigate("AdminEngagement")} />
          <NeuButton title="Activity Audit Log" onPress={() => navigation.navigate("AdminActivity")} />
          <NeuButton title="Platform Reports" onPress={() => navigation.navigate("AdminReports")} />
          <NeuButton title="Admin Notifications" onPress={() => navigation.navigate("AdminNotifications")} />
          <NeuButton title={`Profile & Settings (@${user?.username})`} primary onPress={() => navigation.navigate("AdminProfileSettings")} />
        </NeuCard>
      </ScrollView>
    </NeuScreen>
  );
}

export function AdminEngagementScreen() {
  const { palette } = useTheme();
  const [days, setDays] = useState<7 | 30>(7);
  const { data, isRefetching, refetch } = useQuery({
    queryKey: ["admin-engagement", days],
    queryFn: () => apiRequest<any>(`/admin/engagement/?days=${days}`),
  });

  const d = data?.data || {};
  const top = d.top_students || [];
  const daily = [...(d.daily || [])].reverse();

  return (
    <NeuScreen>
      <ScrollView showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, gap: 14 }}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { refetch(); }} />}
      >
        <View className="flex-row gap-2">
          <NeuPill label="Last 7 Days" active={days === 7} onPress={() => setDays(7)} />
          <NeuPill label="Last 30 Days" active={days === 30} onPress={() => setDays(30)} />
        </View>

        <View className="flex-row flex-wrap gap-3">
          {[
            { label: "Engaged", val: `${d.engaged_students ?? 0} (${d.engaged_pct ?? 0}%)` },
            { label: "Tasks Done", val: d.total_completed_tasks ?? 0 },
            { label: "Study Time", val: `${d.total_focus_minutes ?? 0}m` },
            { label: "Avg / Active Day", val: `${d.avg_focus_per_active_day ?? 0}m` },
          ].map((k) => (
            <NeuCard key={k.label} className="min-w-[46%] flex-1">
              <Text style={{ color: palette.muted }} className="text-[10px] font-bold uppercase">{k.label}</Text>
              <Text style={{ color: palette.text }} className="mt-1 text-xl font-extrabold">{k.val}</Text>
            </NeuCard>
          ))}
        </View>

        <NeuCard className="gap-2.5">
          <Text style={{ color: palette.text }} className="text-base font-extrabold">
            Most Active Students
          </Text>
          {top.length ? (
            top.map((st: any) => (
              <NeuInset key={st.id} className="flex-row items-center justify-between">
                <View>
                  <Text style={{ color: palette.text }} className="text-xs font-extrabold">{st.name}</Text>
                  <Text style={{ color: palette.muted }} className="text-[11px]">@{st.username}</Text>
                </View>
                <View className="items-end">
                  <Text style={{ color: palette.text }} className="text-xs font-extrabold">{st.focus_minutes}m</Text>
                  <Text style={{ color: palette.muted }} className="text-[10px]">{st.completed_tasks} tasks</Text>
                </View>
              </NeuInset>
            ))
          ) : (
            <Text style={{ color: palette.muted }} className="text-xs">No student activity in this range.</Text>
          )}
        </NeuCard>

        <NeuCard className="gap-2">
          <Text style={{ color: palette.text }} className="text-base font-extrabold">
            Daily Breakdown
          </Text>
          {daily.map((row: any) => (
            <NeuInset key={row.day} className="flex-row items-center justify-between">
              <Text style={{ color: palette.text }} className="text-xs font-bold">{row.day}</Text>
              <Text style={{ color: palette.muted }} className="text-xs">
                {row.completed_tasks_count} tasks &bull; {row.focus_minutes}m
              </Text>
            </NeuInset>
          ))}
        </NeuCard>
      </ScrollView>
    </NeuScreen>
  );
}

export function AdminActivityScreen() {
  const { palette } = useTheme();
  const [category, setCategory] = useState<"ALL" | "ACCOUNT" | "SUPPORT" | "ANNOUNCEMENT">("ALL");
  const [search, setSearch] = useState("");

  const params = new URLSearchParams({ category });
  if (search.trim()) params.set("q", search.trim());

  const { data, isRefetching, refetch } = useQuery({
    queryKey: ["admin-activity", category, search],
    queryFn: () => apiRequest<any>(`/admin/activity/?${params.toString()}`),
  });

  const summary = data?.summary || {};
  const rows = data?.data || [];

  return (
    <NeuScreen>
      <ScrollView showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, gap: 14 }}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { refetch(); }} />}
      >
        <NeuInput value={search} onChangeText={setSearch} placeholder="Search admin, target, action, or reason..." />

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          <NeuPill label={`All (${summary.total ?? 0})`} active={category === "ALL"} onPress={() => setCategory("ALL")} />
          <NeuPill label={`Accounts (${summary.account ?? 0})`} active={category === "ACCOUNT"} onPress={() => setCategory("ACCOUNT")} />
          <NeuPill label={`Support (${summary.support ?? 0})`} active={category === "SUPPORT"} onPress={() => setCategory("SUPPORT")} />
          <NeuPill label={`Broadcasts (${summary.announcement ?? 0})`} active={category === "ANNOUNCEMENT"} onPress={() => setCategory("ANNOUNCEMENT")} />
        </ScrollView>

        {rows.length ? (
          rows.map((e: any) => (
            <NeuCard key={e.id} className="gap-1.5">
              <View className="flex-row items-center justify-between gap-2">
                <Text style={{ color: palette.text }} className="text-xs font-extrabold">{e.action}</Text>
                <Text style={{ color: palette.muted }} className="text-[10px]">
                  {new Date(e.created_at).toLocaleString()}
                </Text>
              </View>
              <Text style={{ color: palette.textSecondary }} className="text-xs">
                {e.actor_username} &rarr; {e.target_username} ({e.previous_value} &rarr; {e.new_value})
              </Text>
              {e.reason ? <Text style={{ color: palette.muted }} className="text-xs">{e.reason}</Text> : null}
            </NeuCard>
          ))
        ) : (
          <NeuCard className="items-center py-8">
            <Text style={{ color: palette.muted }} className="text-xs font-bold">No audit entries found.</Text>
          </NeuCard>
        )}
      </ScrollView>
    </NeuScreen>
  );
}

export function AdminReportsScreen() {
  const { palette } = useTheme();
  const [range, setRange] = useState<"all" | "7d" | "30d">("all");
  const [tab, setTab] = useState<"students" | "categories" | "support" | "activity">("students");

  const { data, isRefetching, refetch } = useQuery({
    queryKey: ["admin-reports", range],
    queryFn: () => apiRequest<any>(`/admin/reports/?range=${range}`),
  });

  const rep = data?.data || {};
  const s = rep.summary || {};

  return (
    <NeuScreen>
      <ScrollView showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, gap: 14 }}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { refetch(); }} />}
      >
        <View className="flex-row gap-2">
          <NeuPill label="All Time" active={range === "all"} onPress={() => setRange("all")} />
          <NeuPill label="Last 7d" active={range === "7d"} onPress={() => setRange("7d")} />
          <NeuPill label="Last 30d" active={range === "30d"} onPress={() => setRange("30d")} />
        </View>

        <View className="flex-row flex-wrap gap-3">
          <NeuCard className="min-w-[46%] flex-1">
            <Text style={{ color: palette.muted }} className="text-[10px] font-bold uppercase">Students</Text>
            <Text style={{ color: palette.text }} className="text-xl font-extrabold">{s.total_students ?? 0} ({s.active_students ?? 0} active)</Text>
          </NeuCard>
          <NeuCard className="min-w-[46%] flex-1">
            <Text style={{ color: palette.muted }} className="text-[10px] font-bold uppercase">Completion</Text>
            <Text className="text-xl font-extrabold text-emerald-600">{s.completion_rate ?? 0}%</Text>
          </NeuCard>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          <NeuPill label="Students" active={tab === "students"} onPress={() => setTab("students")} />
          <NeuPill label="Categories" active={tab === "categories"} onPress={() => setTab("categories")} />
          <NeuPill label="Support" active={tab === "support"} onPress={() => setTab("support")} />
          <NeuPill label="Audit" active={tab === "activity"} onPress={() => setTab("activity")} />
        </ScrollView>

        {tab === "students"
          ? (rep.student_progress || []).map((r: any) => (
              <NeuCard key={r.id} className="gap-1">
                <View className="flex-row justify-between">
                  <Text style={{ color: palette.text }} className="text-sm font-extrabold">{r.name} (@{r.username})</Text>
                  <Text className="text-xs font-extrabold text-emerald-600">{r.completion_rate}%</Text>
                </View>
                <Text style={{ color: palette.muted }} className="text-xs">
                  {r.completed_tasks}/{r.total_tasks} tasks &bull; {r.overdue_tasks} overdue &bull; {r.focus_minutes}m studied
                </Text>
              </NeuCard>
            ))
          : tab === "categories"
          ? (rep.task_by_category || []).map((c: any) => (
              <NeuCard key={c.raw_category} className="flex-row items-center justify-between">
                <View>
                  <Text style={{ color: palette.text }} className="text-sm font-extrabold">{c.category}</Text>
                  <Text style={{ color: palette.muted }} className="text-xs">
                    {c.completed}/{c.total} done &bull; {c.overdue} overdue
                  </Text>
                </View>
                <Text className="text-sm font-extrabold text-emerald-600">{c.completion_rate}%</Text>
              </NeuCard>
            ))
          : tab === "support"
          ? (rep.support_tickets || []).map((t: any) => (
              <NeuCard key={t.id} className="gap-1">
                <Text style={{ color: palette.text }} className="text-xs font-extrabold">
                  #{t.id} {t.subject} ({t.status})
                </Text>
                <Text style={{ color: palette.muted }} className="text-[11px]">
                  @{t.student_username} &bull; {t.reply_count} replies {t.resolution ? `• ${t.resolution}` : ""}
                </Text>
              </NeuCard>
            ))
          : (rep.activity_logs || []).map((l: any) => (
              <NeuCard key={l.id} className="gap-1">
                <Text style={{ color: palette.text }} className="text-xs font-extrabold">{l.action}</Text>
                <Text style={{ color: palette.muted }} className="text-[11px]">
                  {l.actor_username} &rarr; {l.target_username}: {l.previous_value} &rarr; {l.new_value}
                </Text>
              </NeuCard>
            ))}
      </ScrollView>
    </NeuScreen>
  );
}
