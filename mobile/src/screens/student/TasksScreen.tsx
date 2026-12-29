import React, { useEffect, useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "../../api/client";
import { Subject, Subtask, Task } from "../../api/types";
import { useAuth } from "../../auth/AuthContext";
import { NeuBottomSheetModal, NeuButton, NeuCard, NeuInput, NeuInset, NeuPill, NeuScreen, PriorityBadge } from "../../components/NeuUI";
import { syncTaskReminders } from "../../services/reminders";
import { useTheme } from "../../theme/ThemeContext";
import { getWorkspaceLabels } from "../../utils/workspace";

type ReminderMode = "DEFAULT" | "15M" | "1H" | "1D" | "CUSTOM" | "OFF";

const STATUS_OPTIONS: Array<{ value: Task["status"]; label: string }> = [
  { value: "PENDING", label: "To Do" },
  { value: "IN_PROGRESS", label: "In Progress" },
  { value: "COMPLETED", label: "Done" },
];

const RECURRENCE_OPTIONS: Array<{ value: Task["recurrence"]; label: string }> = [
  { value: "NONE", label: "None" },
  { value: "DAILY", label: "Daily" },
  { value: "WEEKLY", label: "Weekly" },
  { value: "MONTHLY", label: "Monthly" },
];

function toLocalDateTimeInput(iso?: string): string {
  const d = iso ? new Date(iso) : new Date(Date.now() + 24 * 3600 * 1000);
  if (Number.isNaN(d.getTime())) {
    const fallback = new Date(Date.now() + 24 * 3600 * 1000);
    return toLocalDateTimeInput(fallback.toISOString());
  }
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function TasksScreen() {
  const { palette } = useTheme();
  const { user } = useAuth();
  const ws = getWorkspaceLabels(user);
  const qc = useQueryClient();
  const [filter, setFilter] = useState<"ALL" | "PENDING" | "IN_PROGRESS" | "OVERDUE" | "COMPLETED" | "TRASH">("ALL");
  const [sort, setSort] = useState<"due_date" | "-priority" | "priority">("due_date");
  const [subjectFilter, setSubjectFilter] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [taskType, setTaskType] = useState<Task["task_type"]>(ws.defaultTaskType);
  const [status, setStatus] = useState<Task["status"]>("PENDING");
  const [dueDate, setDueDate] = useState(() => toLocalDateTimeInput());
  const [noDeadline, setNoDeadline] = useState(false);
  const [reminderMode, setReminderMode] = useState<ReminderMode>("DEFAULT");
  const [customRemindAt, setCustomRemindAt] = useState("");
  const [priority, setPriority] = useState<1 | 2 | 3>(2);
  const [recurrence, setRecurrence] = useState<Task["recurrence"]>("NONE");
  const [selectedSubject, setSelectedSubject] = useState<number | null>(null);
  const [estHours, setEstHours] = useState("0");
  const [estMinutes, setEstMinutes] = useState("0");
  const [subtasks, setSubtasks] = useState<Subtask[]>([]);
  const [newSubtask, setNewSubtask] = useState("");

  const queryParams = new URLSearchParams();
  if (filter === "TRASH") queryParams.set("trashed", "true");
  else if (filter !== "ALL") queryParams.set("status", filter);
  if (subjectFilter !== null && filter !== "TRASH") queryParams.set("subject_id", String(subjectFilter));
  if (search.trim()) queryParams.set("q", search.trim());
  queryParams.set("sort", sort);

  const { data, isRefetching, refetch } = useQuery({
    queryKey: ["tasks", filter, sort, subjectFilter, search],
    queryFn: () => apiRequest<{ results: Task[] }>(`/tasks/?${queryParams.toString()}`),
  });

  const { data: subjects = [] } = useQuery({
    queryKey: ["subjects"],
    queryFn: () => apiRequest<Subject[]>("/subjects/"),
  });

  // Keep native device scheduled notifications in sync with active tasks
  useEffect(() => {
    if (filter === "ALL" && !search.trim() && subjectFilter === null && data?.results) {
      syncTaskReminders(data.results, user);
    }
  }, [data?.results, filter, search, subjectFilter, user]);

  const resetForm = () => {
    setEditingId(null);
    setTitle("");
    setDescription("");
    setTaskType(ws.defaultTaskType);
    setStatus("PENDING");
    setDueDate(toLocalDateTimeInput());
    setNoDeadline(false);
    setReminderMode("DEFAULT");
    setCustomRemindAt("");
    setPriority(2);
    setRecurrence("NONE");
    setSelectedSubject(null);
    setEstHours("0");
    setEstMinutes("0");
    setSubtasks([]);
    setNewSubtask("");
  };

  const openAddModal = () => {
    resetForm();
    setModalOpen(true);
  };

  const openEditModal = (t: Task) => {
    setEditingId(t.id);
    setTitle(t.title || "");
    setDescription(t.description || "");
    setTaskType(t.task_type || ws.defaultTaskType);
    setStatus(t.status || "PENDING");
    if (t.due_date) {
      setNoDeadline(false);
      setDueDate(toLocalDateTimeInput(t.due_date));
    } else {
      setNoDeadline(true);
      setDueDate("");
    }
    if (t.reminder_enabled === false) {
      setReminderMode("OFF");
      setCustomRemindAt("");
    } else if (t.remind_at) {
      setReminderMode("CUSTOM");
      setCustomRemindAt(toLocalDateTimeInput(t.remind_at));
    } else {
      setReminderMode("DEFAULT");
      setCustomRemindAt("");
    }
    setPriority(t.priority || 2);
    setRecurrence(t.recurrence || "NONE");
    setSelectedSubject(t.subject ?? null);
    const totalEst = Number(t.estimated_minutes || 0);
    setEstHours(String(Math.floor(totalEst / 60)));
    setEstMinutes(String(totalEst % 60));
    setSubtasks(Array.isArray(t.subtasks) ? t.subtasks.map((s) => ({ ...s })) : []);
    setNewSubtask("");
    setModalOpen(true);
  };

  const setQuickEstimate = (mins: number) => {
    setEstHours(String(Math.floor(mins / 60)));
    setEstMinutes(String(mins % 60));
  };

  const addSubtask = () => {
    const t = newSubtask.trim();
    if (!t) return;
    setSubtasks((prev) => [...prev, { id: `s-${Date.now()}-${prev.length}`, title: t, done: false }]);
    setNewSubtask("");
  };

  const toggleSubtask = (idx: number) => {
    setSubtasks((prev) => {
      const next = prev.map((s, i) => (i === idx ? { ...s, done: !s.done } : s));
      if (next.length) {
        const allDone = next.every((s) => s.done);
        const anyDone = next.some((s) => s.done);
        setStatus(allDone ? "COMPLETED" : anyDone ? "IN_PROGRESS" : "PENDING");
      }
      return next;
    });
  };

  const setQuickDue = (offsetDays: number | null) => {
    if (offsetDays === null) {
      setNoDeadline(true);
      setDueDate("");
      return;
    }
    setNoDeadline(false);
    const d = new Date(Date.now() + offsetDays * 24 * 3600 * 1000);
    d.setHours(17, 0, 0, 0);
    setDueDate(toLocalDateTimeInput(d.toISOString()));
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      let dueIso: string | null = null;
      let parsedDueObj: Date | null = null;
      if (!noDeadline && dueDate.trim()) {
        const parsedDue = new Date(dueDate.trim());
        if (Number.isNaN(parsedDue.getTime())) {
          throw new Error("Invalid due date format. Use YYYY-MM-DDTHH:MM or tap a quick date chip.");
        }
        parsedDueObj = parsedDue;
        dueIso = parsedDue.toISOString();
      }

      const reminderEnabled = reminderMode !== "OFF";
      let remindIso: string | null = null;
      if (reminderEnabled) {
        if (reminderMode === "CUSTOM" && customRemindAt.trim()) {
          const parsedRem = new Date(customRemindAt.trim());
          if (Number.isNaN(parsedRem.getTime())) {
            throw new Error("Invalid custom reminder time. Use YYYY-MM-DDTHH:MM.");
          }
          remindIso = parsedRem.toISOString();
        } else if (reminderMode === "15M" && parsedDueObj) {
          remindIso = new Date(parsedDueObj.getTime() - 15 * 60 * 1000).toISOString();
        } else if (reminderMode === "1H" && parsedDueObj) {
          remindIso = new Date(parsedDueObj.getTime() - 60 * 60 * 1000).toISOString();
        } else if (reminderMode === "1D" && parsedDueObj) {
          remindIso = new Date(parsedDueObj.getTime() - 24 * 60 * 60 * 1000).toISOString();
        }
      }

      const hrs = Math.max(0, Math.min(24, Number(estHours) || 0));
      const mins = Math.max(0, Math.min(59, Number(estMinutes) || 0));
      const totalEstimated = hrs * 60 + mins || user?.default_estimated_minutes || 60;

      const payload = {
        title: title.trim(),
        description: description.trim(),
        subject: selectedSubject,
        task_type: taskType,
        priority,
        status,
        recurrence,
        estimated_minutes: totalEstimated,
        subtasks,
        due_date: dueIso,
        remind_at: remindIso,
        reminder_enabled: reminderEnabled,
      };
      return editingId
        ? apiRequest(`/tasks/${editingId}/`, { method: "PUT", body: JSON.stringify(payload) })
        : apiRequest("/tasks/", { method: "POST", body: JSON.stringify(payload) });
    },
    onSuccess: () => {
      setModalOpen(false);
      resetForm();
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["subjects"] });
    },
    onError: (err: any) => Alert.alert("Could not save task", err.message),
  });

  const toggleMutation = useMutation({
    mutationFn: (id: number) => apiRequest(`/tasks/${id}/toggle/`, { method: "PATCH" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["subjects"] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: ({ id, force }: { id: number; force?: boolean }) =>
      apiRequest(`/tasks/${id}/${force ? "?force=true" : ""}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["subjects"] });
    },
  });

  const restoreMutation = useMutation({
    mutationFn: (id: number) => apiRequest(`/tasks/${id}/restore/`, { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const tasks = data?.results || [];

  const statusLabel = (s: Task["status"]) =>
    s === "IN_PROGRESS" ? "In Progress" : s === "COMPLETED" ? "Done" : "To Do";

  return (
    <NeuScreen>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, gap: 14 }}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { refetch(); }} />}
      >
        <View className="flex-row items-center justify-between">
          <Text style={{ color: palette.text }} className="text-2xl font-extrabold">
            My Tasks
          </Text>
          <NeuButton title="+ New Task" primary onPress={openAddModal} />
        </View>

        <NeuInput value={search} onChangeText={setSearch} placeholder="Search tasks..." />

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {(
            [
              { key: "ALL", label: "All" },
              { key: "PENDING", label: "To Do" },
              { key: "IN_PROGRESS", label: "In Progress" },
              { key: "OVERDUE", label: "Overdue" },
              { key: "COMPLETED", label: "Done" },
              { key: "TRASH", label: "Trash" },
            ] as const
          ).map((f) => (
            <NeuPill key={f.key} label={f.label} active={filter === f.key} onPress={() => setFilter(f.key)} />
          ))}
        </ScrollView>

        {filter !== "TRASH" ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            <NeuPill label="Sort: Due" active={sort === "due_date"} onPress={() => setSort("due_date")} />
            <NeuPill label="Sort: High Prio" active={sort === "-priority"} onPress={() => setSort("-priority")} />
            <NeuPill label={`All ${ws.groupPlural}`} active={subjectFilter === null} onPress={() => setSubjectFilter(null)} />
            {subjects.map((s) => (
              <NeuPill
                key={s.id}
                label={s.code || s.name}
                active={subjectFilter === s.id}
                onPress={() => setSubjectFilter(s.id)}
              />
            ))}
          </ScrollView>
        ) : null}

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
                <NeuInset className="px-2 py-0.5">
                  <Text style={{ color: palette.textSecondary }} className="text-[10px] font-bold">
                    {statusLabel(t.status)}
                  </Text>
                </NeuInset>
                <NeuInset className="px-2 py-0.5">
                  <Text style={{ color: palette.textSecondary }} className="text-[10px] font-bold">
                    {t.task_type}
                  </Text>
                </NeuInset>
                {t.estimated_minutes ? (
                  <NeuInset className="px-2 py-0.5">
                    <Text style={{ color: palette.textSecondary }} className="text-[10px] font-bold">
                      {t.estimated_minutes >= 60
                        ? `${Math.floor(t.estimated_minutes / 60)}h${t.estimated_minutes % 60 ? ` ${t.estimated_minutes % 60}m` : ""}`
                        : `${t.estimated_minutes}m`}
                    </Text>
                  </NeuInset>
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
                {t.due_date ? `Due ${new Date(t.due_date).toLocaleString()}` : "Flexible (No deadline)"}
                {t.reminder_enabled === false
                  ? " • Reminder off"
                  : t.remind_at
                  ? ` • Remind ${new Date(t.remind_at).toLocaleString()}`
                  : ""}
              </Text>

              {t.subtasks_total > 0 ? (
                <Text style={{ color: palette.muted }} className="text-[11px] font-bold">
                  Checklist: {t.subtasks_done}/{t.subtasks_total} steps done
                </Text>
              ) : null}

              {t.description ? (
                <Text style={{ color: palette.muted }} className="text-xs">
                  {t.description}
                </Text>
              ) : null}

              <View className="flex-row flex-wrap justify-end gap-2 pt-1">
                {filter === "TRASH" ? (
                  <>
                    <NeuButton title="Restore" onPress={() => restoreMutation.mutate(t.id)} />
                    <NeuButton title="Delete Forever" danger onPress={() => deleteMutation.mutate({ id: t.id, force: true })} />
                  </>
                ) : (
                  <>
                    <NeuButton title="Edit" onPress={() => openEditModal(t)} />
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

      {/* Add / Edit Task Modal (Full Web Parity + Safe Top Clearance) */}
      <NeuBottomSheetModal visible={modalOpen} onClose={() => setModalOpen(false)}>
              <Text style={{ color: palette.text }} className="text-lg font-extrabold">
                {editingId ? "Edit Task" : "Add New Task"}
              </Text>

              <NeuInput label="Task Title" value={title} onChangeText={setTitle} placeholder={ws.taskPlaceholder} />

              {subjects.length > 0 ? (
                <View className="gap-1.5">
                  <Text style={{ color: palette.muted }} className="text-[11px] font-bold uppercase tracking-wider">
                    {ws.groupSingular}
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                    <NeuPill label={`No ${ws.groupSingular}`} active={selectedSubject === null} onPress={() => setSelectedSubject(null)} />
                    {subjects.map((s) => (
                      <NeuPill key={s.id} label={s.name} active={selectedSubject === s.id} onPress={() => setSelectedSubject(s.id)} />
                    ))}
                  </ScrollView>
                </View>
              ) : null}

              <View className="gap-1.5">
                <Text style={{ color: palette.muted }} className="text-[11px] font-bold uppercase tracking-wider">
                  Task Type
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {ws.taskTypes.map((opt) => (
                    <NeuPill key={opt.value} label={opt.label} active={taskType === opt.value} onPress={() => setTaskType(opt.value)} />
                  ))}
                </ScrollView>
              </View>

              {/* Priority & Status */}
              <NeuInset className="gap-3">
                <View className="gap-1.5">
                  <Text style={{ color: palette.muted }} className="text-[11px] font-bold uppercase tracking-wider">
                    Priority
                  </Text>
                  <View className="flex-row gap-2">
                    {([
                      { v: 1 as const, label: "Low", dot: "#10b981" },
                      { v: 2 as const, label: "Medium", dot: "#f59e0b" },
                      { v: 3 as const, label: "High", dot: "#f43f5e" },
                    ]).map((p) => {
                      const active = priority === p.v;
                      return (
                        <Pressable
                          key={p.v}
                          onPress={() => setPriority(p.v)}
                          className="flex-1 flex-row items-center justify-center gap-1.5 rounded-full py-2"
                          style={{
                            backgroundColor: active ? palette.accent : palette.surface,
                            borderWidth: 1,
                            borderColor: active ? "transparent" : palette.border,
                          }}
                        >
                          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: p.dot }} />
                          <Text
                            style={{ color: active ? palette.accentFg : palette.textSecondary }}
                            className="text-xs font-bold"
                          >
                            {p.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                <View className="gap-1.5">
                  <Text style={{ color: palette.muted }} className="text-[11px] font-bold uppercase tracking-wider">
                    Status
                  </Text>
                  <View className="flex-row gap-2">
                    {STATUS_OPTIONS.map((st) => (
                      <View key={st.value} className="flex-1">
                        <Pressable
                          onPress={() => setStatus(st.value)}
                          className="items-center justify-center rounded-full py-2"
                          style={{
                            backgroundColor: status === st.value ? palette.accent : palette.surface,
                            borderWidth: 1,
                            borderColor: status === st.value ? "transparent" : palette.border,
                          }}
                        >
                          <Text
                            style={{ color: status === st.value ? palette.accentFg : palette.textSecondary }}
                            className="text-xs font-bold"
                          >
                            {st.label}
                          </Text>
                        </Pressable>
                      </View>
                    ))}
                  </View>
                </View>
              </NeuInset>

              <View className="gap-2">
                <Text style={{ color: palette.muted }} className="text-[11px] font-bold uppercase tracking-wider">
                  Due Date &amp; Time (Optional)
                </Text>
                <View className="flex-row flex-wrap gap-1.5">
                  <NeuPill label="Today 5 PM" active={false} onPress={() => setQuickDue(0)} />
                  <NeuPill label="Tomorrow" active={false} onPress={() => setQuickDue(1)} />
                  <NeuPill label="+7 Days" active={false} onPress={() => setQuickDue(7)} />
                  <NeuPill label="No Deadline" active={noDeadline} onPress={() => setQuickDue(null)} />
                </View>
                {!noDeadline ? (
                  <NeuInput
                    value={dueDate}
                    onChangeText={(v) => {
                      setNoDeadline(false);
                      setDueDate(v);
                    }}
                    placeholder="2026-12-30T17:00"
                  />
                ) : null}
              </View>

              <View className="gap-1.5">
                <Text style={{ color: palette.muted }} className="text-[11px] font-bold uppercase tracking-wider">
                  Repeat Schedule
                </Text>
                <View className="flex-row flex-wrap gap-2">
                  {RECURRENCE_OPTIONS.map((r) => (
                    <NeuPill key={r.value} label={r.label} active={recurrence === r.value} onPress={() => setRecurrence(r.value)} />
                  ))}
                </View>
              </View>

              {/* Per-Task Reminder Selector */}
              <NeuInset className="gap-2">
                <View className="flex-row items-center justify-between">
                  <Text style={{ color: palette.muted }} className="text-[11px] font-bold uppercase tracking-wider">
                    Reminder Alert
                  </Text>
                  <Text style={{ color: palette.muted }} className="text-[11px]">
                    Default: {user?.reminder_hours ?? 48}h before
                  </Text>
                </View>
                <View className="flex-row flex-wrap gap-1.5">
                  {(
                    [
                      { key: "DEFAULT", label: "Default" },
                      { key: "15M", label: "15m before" },
                      { key: "1H", label: "1h before" },
                      { key: "1D", label: "1d before" },
                      { key: "CUSTOM", label: "Custom Time" },
                      { key: "OFF", label: "Off" },
                    ] as const
                  ).map((opt) => (
                    <NeuPill
                      key={opt.key}
                      label={opt.label}
                      active={reminderMode === opt.key}
                      onPress={() => {
                        setReminderMode(opt.key);
                        if (opt.key === "CUSTOM" && !customRemindAt) {
                          const base = !noDeadline && dueDate ? new Date(dueDate) : new Date(Date.now() + 3600 * 1000);
                          const target = !noDeadline && dueDate ? new Date(base.getTime() - 30 * 60 * 1000) : base;
                          setCustomRemindAt(toLocalDateTimeInput(target.toISOString()));
                        }
                      }}
                    />
                  ))}
                </View>
                {reminderMode === "CUSTOM" ? (
                  <NeuInput
                    label="Notify Me At (YYYY-MM-DDTHH:MM)"
                    value={customRemindAt}
                    onChangeText={setCustomRemindAt}
                    placeholder="2026-12-30T08:00"
                  />
                ) : null}
              </NeuInset>

              {/* Estimated Study / Focus Time */}
              <NeuInset className="gap-2.5">
                <View className="flex-row items-center justify-between">
                  <Text style={{ color: palette.muted }} className="text-[11px] font-bold uppercase tracking-wider">
                    {ws.estTimeLabel}
                  </Text>
                  <Text style={{ color: palette.muted }} className="text-[11px]">
                    Default: {user?.default_estimated_minutes ?? 60}m
                  </Text>
                </View>
                <View className="flex-row gap-2">
                  <View className="flex-1">
                    <NeuInput label="Hours (0-24)" value={estHours} onChangeText={setEstHours} keyboardType="numeric" />
                  </View>
                  <View className="flex-1">
                    <NeuInput label="Minutes (0-59)" value={estMinutes} onChangeText={setEstMinutes} keyboardType="numeric" />
                  </View>
                </View>
                <View className="flex-row flex-wrap gap-1.5">
                  {[
                    { label: "15m", mins: 15 },
                    { label: "30m", mins: 30 },
                    { label: "1h", mins: 60 },
                    { label: "2h", mins: 120 },
                    { label: "Clear", mins: 0 },
                  ].map((q) => (
                    <NeuPill key={q.label} label={q.label} onPress={() => setQuickEstimate(q.mins)} />
                  ))}
                </View>
              </NeuInset>

              <NeuInput
                label="Notes (Optional)"
                value={description}
                onChangeText={setDescription}
                multiline
                placeholder="Add helpful reminders or instructions..."
              />

              {/* Steps / Checklist */}
              <NeuInset className="gap-2">
                <Text style={{ color: palette.muted }} className="text-[11px] font-bold uppercase tracking-wider">
                  Steps / Checklist (Optional)
                </Text>
                <View className="flex-row items-center gap-2">
                  <View className="flex-1">
                    <NeuInput value={newSubtask} onChangeText={setNewSubtask} placeholder={ws.subtaskPlaceholder} />
                  </View>
                  <NeuButton title="Add" onPress={addSubtask} />
                </View>
                {subtasks.map((s, idx) => (
                  <View key={s.id} className="flex-row items-center justify-between gap-2 pt-1">
                    <Pressable onPress={() => toggleSubtask(idx)} className="flex-1 flex-row items-center gap-2">
                      <View
                        className="h-5 w-5 items-center justify-center rounded-md"
                        style={{
                          backgroundColor: s.done ? palette.accent : palette.surface,
                          borderWidth: 1,
                          borderColor: palette.border,
                        }}
                      >
                        {s.done ? <Text style={{ color: palette.accentFg }} className="text-[10px] font-extrabold">✓</Text> : null}
                      </View>
                      <Text
                        style={{
                          color: palette.text,
                          textDecorationLine: s.done ? "line-through" : "none",
                          opacity: s.done ? 0.5 : 1,
                        }}
                        className="flex-1 text-xs font-semibold"
                      >
                        {s.title}
                      </Text>
                    </Pressable>
                    <Pressable onPress={() => setSubtasks((prev) => prev.filter((_, i) => i !== idx))}>
                      <Text className="text-xs font-bold text-rose-500">Remove</Text>
                    </Pressable>
                  </View>
                ))}
              </NeuInset>

              <View className="flex-row gap-3 pt-2">
                <NeuButton title="Cancel" onPress={() => setModalOpen(false)} className="flex-1" />
                <NeuButton
                  title={editingId ? "Update Task" : "Save Task"}
                  primary
                  loading={saveMutation.isPending}
                  onPress={() => {
                    if (title.trim().length < 2) {
                      Alert.alert("Validation", "Task title must be at least 2 characters.");
                      return;
                    }
                    saveMutation.mutate();
                  }}
                  className="flex-1"
                />
              </View>
      </NeuBottomSheetModal>
    </NeuScreen>
  );
}
