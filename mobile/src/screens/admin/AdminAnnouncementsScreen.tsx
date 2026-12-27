import React, { useState } from "react";
import { Alert, RefreshControl, ScrollView, Text, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "../../api/client";
import { AnnouncementItem } from "../../api/types";
import { NeuButton, NeuCard, NeuInput, NeuPill, NeuScreen } from "../../components/NeuUI";
import { useTheme } from "../../theme/ThemeContext";

export function AdminAnnouncementsScreen() {
  const { palette } = useTheme();
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [level, setLevel] = useState<"INFO" | "WARNING" | "URGENT">("INFO");
  const [targetCourse, setTargetCourse] = useState("");
  const [targetYear, setTargetYear] = useState("");

  const { data: list = [], isRefetching, refetch } = useQuery({
    queryKey: ["admin-announcements"],
    queryFn: () => apiRequest<AnnouncementItem[]>("/admin/announcements/"),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest("/admin/announcements/", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          body: body.trim(),
          level,
          target_course: targetCourse.trim(),
          target_year_level: targetYear.trim(),
        }),
      }),
    onSuccess: () => {
      setTitle("");
      setBody("");
      setTargetCourse("");
      setTargetYear("");
      Alert.alert("Published", "Announcement sent to targeted students.");
      qc.invalidateQueries({ queryKey: ["admin-announcements"] });
    },
    onError: (err: any) => Alert.alert("Error", err.message),
  });

  const toggleMutation = useMutation({
    mutationFn: (id: number) => apiRequest(`/admin/announcements/${id}/toggle/`, { method: "PATCH" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-announcements"] }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => apiRequest(`/admin/announcements/${id}/`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-announcements"] }),
  });

  return (
    <NeuScreen>
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 14 }}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { refetch(); }} />}
      >
        <Text style={{ color: palette.text }} className="text-2xl font-extrabold">
          Announcements (Admin)
        </Text>

        <NeuCard className="gap-3">
          <Text style={{ color: palette.text }} className="text-base font-extrabold">
            Broadcast Update
          </Text>
          <NeuInput label="Title" value={title} onChangeText={setTitle} placeholder="e.g., Midterm Schedule" />
          <View className="flex-row gap-2">
            {(["INFO", "WARNING", "URGENT"] as const).map((lvl) => (
              <NeuPill key={lvl} label={lvl} active={level === lvl} onPress={() => setLevel(lvl)} />
            ))}
          </View>
          <View className="flex-row gap-2">
            <View className="flex-1">
              <NeuInput label="Target Course" value={targetCourse} onChangeText={setTargetCourse} placeholder="All" />
            </View>
            <View className="flex-1">
              <NeuInput label="Target Year" value={targetYear} onChangeText={setTargetYear} placeholder="All" />
            </View>
          </View>
          <NeuInput label="Message" value={body} onChangeText={setBody} multiline placeholder="Write announcement..." />
          <NeuButton
            title="Publish Announcement"
            primary
            loading={createMutation.isPending}
            onPress={() => {
              if (!title.trim() || !body.trim()) {
                Alert.alert("Required", "Enter a title and message.");
                return;
              }
              createMutation.mutate();
            }}
          />
        </NeuCard>

        {list.map((a) => (
          <NeuCard key={a.id} className="gap-2">
            <View className="flex-row items-center justify-between gap-2">
              <Text style={{ color: palette.text }} className="flex-1 text-sm font-extrabold">
                {a.title}
              </Text>
              <View className="flex-row gap-1.5">
                <NeuButton
                  title={a.is_active ? "Archive" : "Activate"}
                  onPress={() => toggleMutation.mutate(a.id)}
                  className="px-2.5 py-1"
                />
                <NeuButton
                  title="Delete"
                  danger
                  onPress={() =>
                    Alert.alert("Delete Announcement?", "Remove this announcement permanently?", [
                      { text: "Cancel", style: "cancel" },
                      { text: "Delete", style: "destructive", onPress: () => deleteMutation.mutate(a.id) },
                    ])
                  }
                  className="px-2.5 py-1"
                />
              </View>
            </View>
            <Text style={{ color: palette.textSecondary }} className="text-xs">
              {a.body}
            </Text>
            <Text style={{ color: palette.muted }} className="text-[11px]">
              {a.level} &bull; {a.status_label} &bull; {a.audience_display}
            </Text>
          </NeuCard>
        ))}
      </ScrollView>
    </NeuScreen>
  );
}
