import React, { useState } from "react";
import { Alert, KeyboardAvoidingView, Modal, RefreshControl, ScrollView, Text, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "../../api/client";
import { NeuButton, NeuCard, NeuInput, NeuInset, NeuPill, NeuScreen } from "../../components/NeuUI";
import { useTheme } from "../../theme/ThemeContext";

export function AdminUsersScreen() {
  const { palette } = useTheme();
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "DEACTIVATED">("ALL");
  const [modeFilter, setModeFilter] = useState<"ALL" | "STUDENT" | "GENERAL">("ALL");
  const [sort, setSort] = useState<"newest" | "name" | "tasks" | "focus">("newest");
  const [search, setSearch] = useState("");
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const [deactUser, setDeactUser] = useState<any | null>(null);
  const [reason, setReason] = useState("");

  const params = new URLSearchParams({ status: statusFilter, mode: modeFilter, sort });
  if (search.trim()) params.set("q", search.trim());

  const { data, isRefetching, refetch } = useQuery({
    queryKey: ["admin-users", statusFilter, modeFilter, sort, search],
    queryFn: () => apiRequest<any>(`/admin/users/?${params.toString()}`),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, is_active, reasonText }: { id: number; is_active: boolean; reasonText?: string }) =>
      apiRequest(`/admin/users/${id}/status/`, {
        method: "PATCH",
        body: JSON.stringify(is_active ? { is_active: true } : { is_active: false, reason: reasonText }),
      }),
    onSuccess: () => {
      setDeactUser(null);
      setReason("");
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      qc.invalidateQueries({ queryKey: ["admin-overview"] });
    },
    onError: (err: any) => Alert.alert("Error", err.message),
  });

  const counts = data?.counts || { all: 0, active: 0, deactivated: 0 };
  const users = data?.data || [];

  return (
    <NeuScreen>
      <ScrollView showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, gap: 14 }}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { refetch(); }} />}
      >
        <Text style={{ color: palette.text }} className="text-2xl font-extrabold">
          User Management
        </Text>

        <NeuInput value={search} onChangeText={setSearch} placeholder="Search name, username, email, course, or role..." />

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          <NeuPill label={`All (${counts.all})`} active={statusFilter === "ALL"} onPress={() => setStatusFilter("ALL")} />
          <NeuPill label={`Active (${counts.active})`} active={statusFilter === "ACTIVE"} onPress={() => setStatusFilter("ACTIVE")} />
          <NeuPill label={`Deactivated (${counts.deactivated})`} active={statusFilter === "DEACTIVATED"} onPress={() => setStatusFilter("DEACTIVATED")} />
        </ScrollView>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          <NeuPill label="All Modes" active={modeFilter === "ALL"} onPress={() => setModeFilter("ALL")} />
          <NeuPill label={`Student (${counts.student ?? 0})`} active={modeFilter === "STUDENT"} onPress={() => setModeFilter("STUDENT")} />
          <NeuPill label={`Personal / Work (${counts.general ?? 0})`} active={modeFilter === "GENERAL"} onPress={() => setModeFilter("GENERAL")} />
        </ScrollView>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {(["newest", "name", "tasks", "focus"] as const).map((s) => (
            <NeuPill
              key={s}
              label={`Sort: ${s}`}
              active={sort === s}
              onPress={() => setSort(s)}
            />
          ))}
        </ScrollView>

        {users.length ? (
          users.map((u: any) => {
            const open = expandedId === u.id;
            return (
              <NeuCard key={u.id} className="gap-2.5">
                <View className="flex-row items-start justify-between gap-2">
                  <View className="flex-1">
                    <Text style={{ color: palette.text }} className="text-base font-extrabold">
                      {u.display_name}
                    </Text>
                    <Text style={{ color: palette.muted }} className="text-xs">
                      @{u.username} &bull; {u.email}
                    </Text>
                  </View>
                  <View className="items-end gap-1">
                    <View
                      style={{ backgroundColor: u.is_active ? "rgba(16,185,129,0.16)" : "rgba(244,63,94,0.16)" }}
                      className="rounded-full px-2.5 py-0.5"
                    >
                      <Text style={{ color: u.is_active ? "#059669" : "#e11d48" }} className="text-[10px] font-extrabold">
                        {u.is_active ? "ACTIVE" : "DEACTIVATED"}
                      </Text>
                    </View>
                    <View
                      style={{ backgroundColor: u.account_mode === "GENERAL" ? "rgba(14,165,233,0.16)" : "rgba(100,116,139,0.16)" }}
                      className="rounded-full px-2.5 py-0.5"
                    >
                      <Text style={{ color: u.account_mode === "GENERAL" ? "#0284c7" : palette.muted }} className="text-[10px] font-bold">
                        {u.account_mode === "GENERAL" ? "Personal / Work" : "Student"}
                      </Text>
                    </View>
                  </View>
                </View>

                <View className="flex-row flex-wrap gap-2">
                  <NeuInset className="px-2.5 py-1">
                    <Text style={{ color: palette.textSecondary }} className="text-[11px] font-bold">
                      {u.task_count} tasks ({u.completed_count} done)
                    </Text>
                  </NeuInset>
                  <NeuInset className="px-2.5 py-1">
                    <Text style={{ color: palette.textSecondary }} className="text-[11px] font-bold">
                      {u.subject_count} {u.account_mode === "GENERAL" ? "categories" : "subjects"}
                    </Text>
                  </NeuInset>
                  <NeuInset className="px-2.5 py-1">
                    <Text style={{ color: palette.textSecondary }} className="text-[11px] font-bold">
                      {u.focus_minutes}m focused
                    </Text>
                  </NeuInset>
                </View>

                {open ? (
                  <NeuInset className="gap-1">
                    <Text style={{ color: palette.text }} className="text-xs font-bold">
                      {u.account_mode === "GENERAL"
                        ? `Role / Focus: ${u.occupation || "—"}`
                        : `Course / Year: ${u.course || "—"} ${u.year_level || ""}`}
                    </Text>
                    <Text style={{ color: palette.muted }} className="text-xs">
                      DOB: {u.date_of_birth || "Not set"} &bull; Joined {new Date(u.date_joined).toLocaleDateString()}
                    </Text>
                  </NeuInset>
                ) : null}

                <View className="flex-row flex-wrap justify-end gap-2 pt-1">
                  <NeuButton title={open ? "Hide" : "Details"} onPress={() => setExpandedId(open ? null : u.id)} className="px-3 py-1.5" />
                  {u.is_active ? (
                    <NeuButton title="Deactivate" danger onPress={() => setDeactUser(u)} className="px-3 py-1.5" />
                  ) : (
                    <NeuButton
                      title="Activate"
                      primary
                      onPress={() => statusMutation.mutate({ id: u.id, is_active: true })}
                      className="px-3 py-1.5"
                    />
                  )}
                </View>
              </NeuCard>
            );
          })
        ) : (
          <NeuCard className="items-center py-10">
            <Text style={{ color: palette.muted }} className="text-xs font-bold">
              No matching user accounts found.
            </Text>
          </NeuCard>
        )}
      </ScrollView>

      {/* Deactivation Reason Modal */}
      <Modal visible={Boolean(deactUser)} animationType="slide" transparent>
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
          <View className="flex-1 justify-end bg-black/35">
          <NeuCard animated={false} className="gap-3.5 rounded-b-none p-6">
            <Text style={{ color: palette.text }} className="text-lg font-extrabold">
              Deactivate @{deactUser?.username}
            </Text>
            <Text style={{ color: palette.muted }} className="text-xs">
              This user will be unable to sign in until reactivated. A reason is required for the audit log.
            </Text>
            <NeuInput label="Reason" value={reason} onChangeText={setReason} multiline placeholder="Enter reason..." />
            <View className="flex-row gap-3">
              <NeuButton title="Cancel" onPress={() => { setDeactUser(null); setReason(""); }} className="flex-1" />
              <NeuButton
                title="Deactivate"
                danger
                loading={statusMutation.isPending}
                onPress={() => {
                  if (!reason.trim()) {
                    Alert.alert("Required", "Enter a deactivation reason.");
                    return;
                  }
                  statusMutation.mutate({ id: deactUser.id, is_active: false, reasonText: reason.trim() });
                }}
                className="flex-1"
              />
            </View>
          </NeuCard>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </NeuScreen>
  );
}
