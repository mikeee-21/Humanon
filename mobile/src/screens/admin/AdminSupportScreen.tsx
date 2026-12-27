import React, { useState } from "react";
import { Alert, Image, RefreshControl, ScrollView, Text, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "../../api/client";
import { SupportTicket } from "../../api/types";
import { NeuButton, NeuCard, NeuInput, NeuInset, NeuPill, NeuScreen } from "../../components/NeuUI";
import { useTheme } from "../../theme/ThemeContext";

export function AdminSupportScreen() {
  const { palette } = useTheme();
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<"OPEN" | "RESOLVED" | "ALL">("OPEN");
  const [activeId, setActiveId] = useState<number | null>(null);
  const [replyBody, setReplyBody] = useState("");
  const [resolution, setResolution] = useState("");

  const { data, isRefetching, refetch } = useQuery({
    queryKey: ["admin-support", statusFilter],
    queryFn: () => apiRequest<{ results: SupportTicket[] }>(`/admin/support/?status=${statusFilter}`),
  });

  const replyMutation = useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/admin/support/${id}/reply/`, {
        method: "POST",
        body: JSON.stringify({ body: replyBody.trim() }),
      }),
    onSuccess: () => {
      setReplyBody("");
      qc.invalidateQueries({ queryKey: ["admin-support"] });
    },
    onError: (err: any) => Alert.alert("Reply failed", err.message),
  });

  const resolveMutation = useMutation({
    mutationFn: (id: number) =>
      apiRequest(`/admin/support/${id}/resolve/`, {
        method: "PATCH",
        body: JSON.stringify({ resolution: resolution.trim() || "Resolved via Admin Mobile." }),
      }),
    onSuccess: () => {
      setResolution("");
      setActiveId(null);
      Alert.alert("Resolved", "Ticket marked resolved and student notified.");
      qc.invalidateQueries({ queryKey: ["admin-support"] });
    },
    onError: (err: any) => Alert.alert("Error", err.message),
  });

  const tickets = data?.results || [];

  return (
    <NeuScreen>
      <ScrollView showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, gap: 14 }}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { refetch(); }} />}
      >
        <Text style={{ color: palette.text }} className="text-2xl font-extrabold">
          Support Inbox (Admin)
        </Text>

        <View className="flex-row gap-2">
          {(["OPEN", "RESOLVED", "ALL"] as const).map((st) => (
            <NeuPill key={st} label={st} active={statusFilter === st} onPress={() => setStatusFilter(st)} />
          ))}
        </View>

        {tickets.length ? (
          tickets.map((t) => {
            const expanded = activeId === t.id;
            return (
              <NeuCard key={t.id} className="gap-2.5">
                <View className="flex-row items-center justify-between gap-2">
                  <View className="flex-1">
                    <Text style={{ color: palette.text }} className="text-sm font-extrabold">
                      #{t.id} {t.subject}
                    </Text>
                    <Text style={{ color: palette.muted }} className="text-[11px]">
                      {t.student.short_name} (@{t.student.username})
                    </Text>
                  </View>
                  <NeuPill
                    label={expanded ? "Close" : t.status}
                    active={expanded}
                    onPress={() => setActiveId(expanded ? null : t.id)}
                  />
                </View>

                {expanded ? (
                  <View className="gap-3 pt-1">
                    <NeuInset>
                      <Text style={{ color: palette.text }} className="text-xs">
                        {t.description}
                      </Text>
                      {t.attachment_url ? (
                        <Image source={{ uri: t.attachment_url }} className="mt-2 h-36 w-full rounded-xl" resizeMode="contain" />
                      ) : null}
                    </NeuInset>

                    {t.messages.map((m) => (
                      <NeuInset key={m.id} className="gap-1">
                        <Text style={{ color: palette.text }} className="text-[11px] font-extrabold">
                          {m.sender.short_name} ({m.sender_role})
                        </Text>
                        <Text style={{ color: palette.textSecondary }} className="text-xs">
                          {m.body}
                        </Text>
                      </NeuInset>
                    ))}

                    {t.status === "OPEN" ? (
                      <View className="gap-2.5">
                        <NeuInput value={replyBody} onChangeText={setReplyBody} placeholder="Write a reply to student..." />
                        <NeuButton
                          title="Send Reply"
                          primary
                          loading={replyMutation.isPending}
                          onPress={() => replyMutation.mutate(t.id)}
                        />
                        <NeuInput
                          label="Custom Resolution Note"
                          value={resolution}
                          onChangeText={setResolution}
                          placeholder="How was this resolved?"
                        />
                        <NeuButton
                          title="Mark Resolved"
                          loading={resolveMutation.isPending}
                          onPress={() => resolveMutation.mutate(t.id)}
                        />
                      </View>
                    ) : (
                      <Text className="text-xs font-bold text-emerald-600">Resolved: {t.resolution}</Text>
                    )}
                  </View>
                ) : null}
              </NeuCard>
            );
          })
        ) : (
          <NeuCard className="items-center py-10">
            <Text style={{ color: palette.muted }} className="text-xs font-bold">
              No support tickets in this status.
            </Text>
          </NeuCard>
        )}
      </ScrollView>
    </NeuScreen>
  );
}
