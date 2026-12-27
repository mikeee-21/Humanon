import React, { useState } from "react";
import { Alert, Modal, RefreshControl, ScrollView, Text, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "../../api/client";
import { Subject, Task } from "../../api/types";
import { NeuButton, NeuCard, NeuInput, NeuInset, NeuPill, NeuScreen, PriorityBadge } from "../../components/NeuUI";
import { useTheme } from "../../theme/ThemeContext";

export function TasksScreen() {
  const { palette } = useTheme();
  const qc = useQueryClient();
  const [filter, setFilter] = useState<"ALL" | "PENDING" | "OVERDUE" | "COMPLETED" | "TRASH">("ALL");
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState(() => new Date(Date.now() + 86400000).toISOString().slice(0, 16));
  const [priority, setPriority] = useState<1 | 2 | 3>(2);
  const [recurrence, setRecurrence] = useState<"NONE" | "DAILY" | "WEEKLY" | "MONTHLY">("NONE");
  const [selectedSubject, setSelectedSubject] = useState<number | null>(null);

  const queryParams = new URLSearchParams();
  if (filter === "TRASH") queryParams.set("trashed", "true");
  else if (filter !== "ALL") queryParams.set("status", filter);
  if (search.trim()) queryParams.set("q", search.trim());

  const { data, isRefetching, refetch } = useQuery({
    queryKey: ["tasks", filter, search],
    queryFn: () => apiRequest<{ results: Task[] }>(`/tasks/?${queryParams.toString()}`),
  });

  const { data: subjects = [] } = useQuery({
    queryKey: ["subjects"],
    queryFn: () => apiRequest<Subject[]>("/subjects/"),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest("/tasks/", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          subject: selectedSubject,
          priority,
          recurrence,
          due_date: new Date(dueDate).toISOString(),
        }),
      }),
    onSuccess: () => {
      setModalOpen(false);
      setTitle("");
      setDescription("");
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err: any) => Alert.alert("Could not save task", err.message),
  });

  const toggleMutation = useMutation({
    mutationFn: (id: number) => apiRequest(`/tasks/${id}/toggle/`, { method: "PATCH" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: ({ id, force }: { id: number; force?: boolean }) =>
      apiRequest(`/tasks/${id}/${force ? "?force=true" : ""}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const restoreMutation = useMutation({
    mutationFn: (id: number) => apiRequest(`/tasks/${id}/restore/`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tasks"] }),
  });

  const tasks = data?.results || [];

  return (
    <NeuScreen>
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 14 }}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { refetch(); }} />}
      >
        <View className="flex-row items-center justify-between">
          <Text style={{ color: palette.text }} className="text-2xl font-extrabold">
            My Tasks
          </Text>
          <NeuButton title="+ New Task" primary onPress={() => setModalOpen(true)} />
        </View>

        <NeuInput value={search} onChangeText={setSearch} placeholder="Search tasks..." />

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {(["ALL", "PENDING", "OVERDUE", "COMPLETED", "TRASH"] as const).map((f) => (
            <NeuPill key={f} label={f === "PENDING" ? "To Do" : f} active={filter === f} onPress={() => setFilter(f)} />
          ))}
        </ScrollView>

        {tasks.length ? (
          tasks.map((t) => (
            <NeuCard key={t.id} className="gap-2.5">
              <View className="flex-row items-start justify-between gap-2">
                <Text
                  style={{
                    color: palette.text,
                    textDecorationLine: t.status === "COMPLETED" ? "line-through" : "none",
                  }}
                  className="flex-1 text-base font-extrabold"
                >
                  {t.title}
                </Text>
                <PriorityBadge priority={t.priority} />
              </View>

              <View className="flex-row flex-wrap gap-1.5">
                {t.subject_detail ? (
                  <View style={{ backgroundColor: t.subject_detail.color }} className="rounded-full px-2.5 py-0.5">
                    <Text className="text-[10px] font-bold text-white">{t.subject_detail.name}</Text>
                  </View>
                ) : null}
                {t.recurrence !== "NONE" ? (
                  <NeuInset className="px-2 py-0.5">
                    <Text style={{ color: palette.textSecondary }} className="text-[10px] font-bold">
                      Repeats {t.recurrence}
                    </Text>
                  </NeuInset>
                ) : null}
              </View>

              <Text style={{ color: t.is_overdue ? "#e11d48" : palette.muted }} className="text-xs font-semibold">
                Due {new Date(t.due_date).toLocaleString()}
              </Text>

              {t.description ? (
                <Text style={{ color: palette.muted }} className="text-xs">
                  {t.description}
                </Text>
              ) : null}

              <View className="flex-row justify-end gap-2 pt-1">
                {filter === "TRASH" ? (
                  <>
                    <NeuButton title="Restore" onPress={() => restoreMutation.mutate(t.id)} />
                    <NeuButton title="Delete Forever" danger onPress={() => deleteMutation.mutate({ id: t.id, force: true })} />
                  </>
                ) : (
                  <>
                    <NeuButton
                      title={t.status === "COMPLETED" ? "Reopen" : "Complete"}
                      primary={t.status !== "COMPLETED"}
                      onPress={() => toggleMutation.mutate(t.id)}
                    />
                    <NeuButton title="Trash" danger onPress={() => deleteMutation.mutate({ id: t.id })} />
                  </>
                )}
              </View>
            </NeuCard>
          ))
        ) : (
          <NeuCard className="items-center py-10">
            <Text style={{ color: palette.muted }} className="text-sm font-bold">
              No tasks in this view.
            </Text>
          </NeuCard>
        )}
      </ScrollView>

      {/* Create Task Modal */}
      <Modal visible={modalOpen} animationType="slide" transparent>
        <View className="flex-1 justify-end bg-black/50">
          <NeuCard className="gap-3.5 rounded-b-none p-6">
            <Text style={{ color: palette.text }} className="text-lg font-extrabold">
              New Academic Task
            </Text>
            <NeuInput label="Title" value={title} onChangeText={setTitle} placeholder="e.g., Midterm Review" />
            <NeuInput
              label="Due Date & Time (YYYY-MM-DDTHH:MM)"
              value={dueDate}
              onChangeText={setDueDate}
              placeholder="2026-12-30T17:00"
            />
            <View className="gap-1.5">
              <Text style={{ color: palette.muted }} className="text-[11px] font-bold uppercase">
                Priority
              </Text>
              <View className="flex-row gap-2">
                {([1, 2, 3] as const).map((p) => (
                  <NeuPill key={p} label={p === 1 ? "Low" : p === 2 ? "Medium" : "High"} active={priority === p} onPress={() => setPriority(p)} />
                ))}
              </View>
            </View>
            <View className="gap-1.5">
              <Text style={{ color: palette.muted }} className="text-[11px] font-bold uppercase">
                Repeat Schedule
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {(["NONE", "DAILY", "WEEKLY", "MONTHLY"] as const).map((r) => (
                  <NeuPill key={r} label={r} active={recurrence === r} onPress={() => setRecurrence(r)} />
                ))}
              </View>
            </View>
            {subjects.length > 0 ? (
              <View className="gap-1.5">
                <Text style={{ color: palette.muted }} className="text-[11px] font-bold uppercase">
                  Subject
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  <NeuPill label="None" active={selectedSubject === null} onPress={() => setSelectedSubject(null)} />
                  {subjects.map((s) => (
                    <NeuPill key={s.id} label={s.name} active={selectedSubject === s.id} onPress={() => setSelectedSubject(s.id)} />
                  ))}
                </ScrollView>
              </View>
            ) : null}
            <NeuInput label="Notes (Optional)" value={description} onChangeText={setDescription} multiline />

            <View className="flex-row gap-3 pt-2">
              <NeuButton title="Cancel" onPress={() => setModalOpen(false)} className="flex-1" />
              <NeuButton
                title="Save Task"
                primary
                loading={createMutation.isPending}
                onPress={() => {
                  if (title.trim().length < 2) {
                    Alert.alert("Validation", "Task title must be at least 2 characters.");
                    return;
                  }
                  createMutation.mutate();
                }}
                className="flex-1"
              />
            </View>
          </NeuCard>
        </View>
      </Modal>
    </NeuScreen>
  );
}
