import React, { useState } from "react";
import { Alert, RefreshControl, ScrollView, Text, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "../../api/client";
import { AnnouncementItem } from "../../api/types";
import { NeuButton, NeuCard, NeuInput, NeuPill, NeuScreen } from "../../components/NeuUI";
import { useTheme } from "../../theme/ThemeContext";

function toLocalInput(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function AdminAnnouncementsScreen() {
  const { palette } = useTheme();
  const qc = useQueryClient();
  const [editingId, setEditingId] = useState<number | null>(null);
  const [statusFilter, setStatusFilter] = useState<"ALL" | "Published" | "Scheduled" | "Archived">("ALL");

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [level, setLevel] = useState<"INFO" | "WARNING" | "URGENT">("INFO");
  const [targetMode, setTargetMode] = useState<"" | "STUDENT" | "GENERAL">("");
  const [targetCourse, setTargetCourse] = useState("");
  const [targetYear, setTargetYear] = useState("");
  const [publishAt, setPublishAt] = useState("");
  const [expiresAt, setExpiresAt] = useState("");

  const { data: list = [], isRefetching, refetch } = useQuery({
    queryKey: ["admin-announcements"],
    queryFn: () => apiRequest<AnnouncementItem[]>("/admin/announcements/"),
  });

  const resetForm = () => {
    setEditingId(null);
    setTitle("");
    setBody("");
    setLevel("INFO");
    setTargetMode("");
    setTargetCourse("");
    setTargetYear("");
    setPublishAt("");
    setExpiresAt("");
  };

  const startEdit = (a: AnnouncementItem) => {
    setEditingId(a.id);
    setTitle(a.title);
    setBody(a.body);
    setLevel(a.level);
    setTargetMode(a.target_mode || "");
    setTargetCourse(a.target_course || "");
    setTargetYear(a.target_year_level || "");
    setPublishAt(toLocalInput(a.publish_at));
    setExpiresAt(toLocalInput(a.expires_at));
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload: Record<string, any> = {
        title: title.trim(),
        body: body.trim(),
        level,
        target_mode: targetMode,
        target_course: targetCourse.trim(),
        target_year_level: targetYear.trim(),
        publish_at: publishAt.trim() ? new Date(publishAt.trim()).toISOString() : null,
        expires_at: expiresAt.trim() ? new Date(expiresAt.trim()).toISOString() : null,
      };
      return editingId
        ? apiRequest(`/admin/announcements/${editingId}/`, { method: "PUT", body: JSON.stringify(payload) })
        : apiRequest("/admin/announcements/", { method: "POST", body: JSON.stringify(payload) });
    },
    onSuccess: () => {
      const wasEdit = Boolean(editingId);
      resetForm();
      Alert.alert(wasEdit ? "Updated" : "Published", wasEdit ? "Announcement changes saved." : "Announcement sent to targeted students.");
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

  const filtered = statusFilter === "ALL" ? list : list.filter((a) => a.status_label === statusFilter);
  const levelColor = (lvl: AnnouncementItem["level"]) =>
    lvl === "URGENT" ? "#f43f5e" : lvl === "WARNING" ? "#f59e0b" : "#0ea5e9";

  return (
    <NeuScreen>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, gap: 14 }}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { refetch(); }} />}
      >
        <Text style={{ color: palette.text }} className="text-2xl font-extrabold">
          Announcements (Admin)
        </Text>

        <NeuCard className="gap-3">
          <View className="flex-row items-center justify-between">
            <Text style={{ color: palette.text }} className="text-base font-extrabold">
              {editingId ? "Edit Announcement" : "Broadcast Update"}
            </Text>
            {editingId ? <NeuButton title="Cancel Edit" onPress={resetForm} className="px-3 py-1" /> : null}
          </View>
          <NeuInput label="Title" value={title} onChangeText={setTitle} placeholder="e.g., Midterm Schedule" />
          <View className="gap-1.5">
            <Text style={{ color: palette.muted }} className="text-[11px] font-bold uppercase tracking-wider">
              Priority Level
            </Text>
            <View className="gap-1.5">
            <Text style={{ color: palette.muted }} className="text-[11px] font-bold uppercase tracking-wider">
              Target Audience Mode
            </Text>
            <View className="flex-row flex-wrap gap-2">
              <NeuPill label="All Users" active={targetMode === ""} onPress={() => setTargetMode("")} />
              <NeuPill label="Students Only" active={targetMode === "STUDENT"} onPress={() => setTargetMode("STUDENT")} />
              <NeuPill label="Personal / Work" active={targetMode === "GENERAL"} onPress={() => setTargetMode("GENERAL")} />
            </View>
          </View>
          <View className="flex-row gap-2">
              {(["INFO", "WARNING", "URGENT"] as const).map((lvl) => (
                <NeuPill key={lvl} label={lvl} active={level === lvl} onPress={() => setLevel(lvl)} />
              ))}
            </View>
          </View>
          <View className="gap-1.5">
            <Text style={{ color: palette.muted }} className="text-[11px] font-bold uppercase tracking-wider">
              Target Audience Mode
            </Text>
            <View className="flex-row flex-wrap gap-2">
              <NeuPill label="All Users" active={targetMode === ""} onPress={() => setTargetMode("")} />
              <NeuPill label="Students Only" active={targetMode === "STUDENT"} onPress={() => setTargetMode("STUDENT")} />
              <NeuPill label="Personal / Work" active={targetMode === "GENERAL"} onPress={() => setTargetMode("GENERAL")} />
            </View>
          </View>
          <View className="flex-row gap-2">
            <View className="flex-1">
              <NeuInput label="Target Course" value={targetCourse} onChangeText={setTargetCourse} placeholder="All courses" />
            </View>
            <View className="flex-1">
              <NeuInput label="Target Year" value={targetYear} onChangeText={setTargetYear} placeholder="All years" />
            </View>
          </View>
          <View className="gap-1.5">
            <Text style={{ color: palette.muted }} className="text-[11px] font-bold uppercase tracking-wider">
              Target Audience Mode
            </Text>
            <View className="flex-row flex-wrap gap-2">
              <NeuPill label="All Users" active={targetMode === ""} onPress={() => setTargetMode("")} />
              <NeuPill label="Students Only" active={targetMode === "STUDENT"} onPress={() => setTargetMode("STUDENT")} />
              <NeuPill label="Personal / Work" active={targetMode === "GENERAL"} onPress={() => setTargetMode("GENERAL")} />
            </View>
          </View>
          <View className="flex-row gap-2">
            <View className="flex-1">
              <NeuInput label="Publish At (Optional)" value={publishAt} onChangeText={setPublishAt} placeholder="YYYY-MM-DDTHH:MM" />
            </View>
            <View className="flex-1">
              <NeuInput label="Expires At (Optional)" value={expiresAt} onChangeText={setExpiresAt} placeholder="YYYY-MM-DDTHH:MM" />
            </View>
          </View>
          <NeuInput label="Message" value={body} onChangeText={setBody} multiline placeholder="Write announcement..." />
          <NeuButton
            title={editingId ? "Save Changes" : "Publish Announcement"}
            primary
            loading={saveMutation.isPending}
            onPress={() => {
              if (!title.trim() || !body.trim()) {
                Alert.alert("Required", "Enter a title and message.");
                return;
              }
              saveMutation.mutate();
            }}
          />
        </NeuCard>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {(["ALL", "Published", "Scheduled", "Archived"] as const).map((st) => (
            <NeuPill
              key={st}
              label={st === "ALL" ? `All (${list.length})` : st}
              active={statusFilter === st}
              onPress={() => setStatusFilter(st)}
            />
          ))}
        </ScrollView>

        {filtered.length ? (
          filtered.map((a) => (
            <NeuCard key={a.id} className="gap-2 overflow-hidden pl-5">
              <View
                style={{
                  position: "absolute",
                  top: 10,
                  bottom: 10,
                  left: 6,
                  width: 4,
                  borderRadius: 999,
                  backgroundColor: levelColor(a.level),
                }}
              />
              <Text style={{ color: palette.text }} className="text-sm font-extrabold">
                {a.title}
              </Text>
              <Text style={{ color: palette.textSecondary }} className="text-xs">
                {a.body}
              </Text>
              <Text style={{ color: palette.muted }} className="text-[11px]">
                {a.level} &bull; {a.status_label} &bull; Audience: {a.audience_display}
              </Text>
              <View className="flex-row flex-wrap justify-end gap-1.5 pt-1">
                <NeuButton title="Edit" onPress={() => startEdit(a)} className="px-2.5 py-1" />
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
            </NeuCard>
          ))
        ) : (
          <NeuCard className="items-center py-8">
            <Text style={{ color: palette.muted }} className="text-xs font-bold">
              No announcements in this view.
            </Text>
          </NeuCard>
        )}
      </ScrollView>
    </NeuScreen>
  );
}
