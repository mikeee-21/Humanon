import React, { useState } from "react";
import { Alert, KeyboardAvoidingView, Modal, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "../../api/client";
import { ClassSchedule, Subject } from "../../api/types";
import { useAuth } from "../../auth/AuthContext";
import { NeuButton, NeuCard, NeuInput, NeuInset, NeuPill, NeuScreen } from "../../components/NeuUI";
import { useTheme } from "../../theme/ThemeContext";
import { getWorkspaceLabels } from "../../utils/workspace";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const COLOR_SWATCHES = [
  "#4f46e5", "#2563eb", "#0ea5e9", "#06b6d4",
  "#10b981", "#84cc16", "#f59e0b", "#f97316",
  "#ef4444", "#ec4899", "#8b5cf6", "#334155",
];

function fmtTime12(hhmm: string) {
  const parts = (hhmm || "").split(":");
  if (parts.length < 2) return hhmm;
  let h = Number(parts[0]);
  const m = parts[1].slice(0, 2);
  const ampm = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${h}:${m} ${ampm}`;
}

export function SubjectsScreen() {
  const { palette } = useTheme();
  const { user } = useAuth();
  const ws = getWorkspaceLabels(user);
  const qc = useQueryClient();
  const [tab, setTab] = useState<"SUBJECTS" | "TIMETABLE">("SUBJECTS");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);

  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [instructor, setInstructor] = useState("");
  const [semester, setSemester] = useState<"1st Semester" | "2nd Semester" | "Year-Round">(ws.defaultSemester);
  const [color, setColor] = useState("#047857");
  const [dayOfWeek, setDayOfWeek] = useState(0);
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("10:30");
  const [slots, setSlots] = useState<ClassSchedule[]>([]);

  const { data: subjects = [], isRefetching, refetch } = useQuery({
    queryKey: ["subjects"],
    queryFn: () => apiRequest<Subject[]>("/subjects/"),
  });

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setCode("");
    setInstructor("");
    setSemester(ws.defaultSemester);
    setColor("#047857");
    setDayOfWeek(0);
    setStartTime("09:00");
    setEndTime("10:30");
    setSlots([]);
  };

  const openAddModal = () => {
    resetForm();
    setModalOpen(true);
  };

  const openEditModal = (s: Subject) => {
    setEditingId(s.id);
    setName(s.name || "");
    setCode(s.code || "");
    setInstructor(s.instructor || "");
    setSemester(
      s.semester === "2nd Semester"
        ? "2nd Semester"
        : s.semester === "Year-Round"
        ? "Year-Round"
        : "1st Semester"
    );
    setColor(s.color || "#4f46e5");
    setSlots(
      (s.schedules || []).map((sc) => ({
        day_of_week: sc.day_of_week,
        start_time: String(sc.start_time).slice(0, 5),
        end_time: String(sc.end_time).slice(0, 5),
      }))
    );
    setModalOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      const normalizedColor = /^#[0-9a-fA-F]{6}$/.test(color.trim()) ? color.trim() : "#4f46e5";
      const payload = {
        name: name.trim(),
        code: code.trim(),
        instructor: instructor.trim(),
        semester,
        color: normalizedColor,
        schedules: slots,
      };
      return editingId
        ? apiRequest(`/subjects/${editingId}/`, { method: "PUT", body: JSON.stringify(payload) })
        : apiRequest("/subjects/", { method: "POST", body: JSON.stringify(payload) });
    },
    onSuccess: () => {
      setModalOpen(false);
      resetForm();
      qc.invalidateQueries({ queryKey: ["subjects"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err: any) => Alert.alert("Schedule / Validation Error", err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => apiRequest(`/subjects/${id}/`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["subjects"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const handleAddSlot = () => {
    const start = startTime.trim();
    const end = endTime.trim();
    if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) {
      Alert.alert("Invalid Time", "Use 24-hour HH:MM format (e.g. 09:00 and 10:30).");
      return;
    }
    if (end <= start) {
      Alert.alert("Invalid Time", "Class End time must be later than Class Start time.");
      return;
    }
    setSlots((prev) => [...prev, { day_of_week: dayOfWeek, start_time: start, end_time: end }]);
  };

  return (
    <NeuScreen>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, gap: 14 }}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { refetch(); }} />}
      >
        <View className="flex-row items-center justify-between">
          <View>
            <Text style={{ color: palette.text }} className="text-2xl font-extrabold">
              {ws.groupPlural}
            </Text>
            <Text style={{ color: palette.muted }} className="text-xs font-semibold">
              {subjects.length} {ws.groupSingular.toLowerCase()}{subjects.length === 1 ? "" : "s"}
            </Text>
          </View>
          <NeuButton title={`+ Add ${ws.groupSingular}`} primary onPress={openAddModal} />
        </View>

        <View className="flex-row gap-2">
          <NeuPill label={ws.groupPlural} active={tab === "SUBJECTS"} onPress={() => setTab("SUBJECTS")} />
          <NeuPill label={ws.scheduleTab} active={tab === "TIMETABLE"} onPress={() => setTab("TIMETABLE")} />
        </View>

        {tab === "SUBJECTS" ? (
          subjects.length ? (
            subjects.map((s) => {
              const pct = s.total_tasks > 0 ? Math.round((s.completed_tasks / s.total_tasks) * 100) : 0;
              return (
                <NeuCard key={s.id} className="gap-3 overflow-hidden pt-5">
                  <View
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      right: 0,
                      height: 5,
                      backgroundColor: s.color || "#4f46e5",
                    }}
                  />
                  <View className="flex-row items-start justify-between gap-2">
                    <View className="flex-1 flex-row items-center gap-2.5">
                      <View style={{ backgroundColor: s.color || "#4f46e5" }} className="h-3.5 w-3.5 rounded-full" />
                      <View className="flex-1">
                        <View className="flex-row flex-wrap items-center gap-1.5">
                          <Text style={{ color: palette.text }} className="text-base font-extrabold">
                            {s.name}
                          </Text>
                          {s.code ? (
                            <View style={{ backgroundColor: s.color || "#4f46e5" }} className="rounded-full px-2 py-0.5">
                              <Text className="text-[10px] font-bold text-white">{s.code}</Text>
                            </View>
                          ) : null}
                        </View>
                        <Text style={{ color: palette.muted }} className="mt-0.5 text-xs">
                          {s.semester} &bull; {s.instructor || "No instructor set"}
                        </Text>
                      </View>
                    </View>
                  </View>

                  {s.schedules?.length ? (
                    <View className="flex-row flex-wrap gap-1.5">
                      {s.schedules.map((sc, idx) => (
                        <NeuInset key={idx} className="px-2.5 py-1.5">
                          <Text style={{ color: palette.text }} className="text-[11px] font-bold">
                            {sc.formatted_label || `${DAYS[sc.day_of_week]} ${fmtTime12(sc.start_time)} - ${fmtTime12(sc.end_time)}`}
                          </Text>
                        </NeuInset>
                      ))}
                    </View>
                  ) : null}

                  <NeuInset className="gap-2">
                    <View className="flex-row justify-around">
                      <View className="items-center">
                        <Text style={{ color: palette.text }} className="text-sm font-extrabold">{s.pending_tasks}</Text>
                        <Text style={{ color: palette.muted }} className="text-[10px] font-bold uppercase">Pending</Text>
                      </View>
                      <View className="items-center">
                        <Text style={{ color: s.overdue_tasks ? "#e11d48" : palette.text }} className="text-sm font-extrabold">{s.overdue_tasks}</Text>
                        <Text style={{ color: palette.muted }} className="text-[10px] font-bold uppercase">Overdue</Text>
                      </View>
                      <View className="items-center">
                        <Text className="text-sm font-extrabold text-emerald-600">{s.completed_tasks}</Text>
                        <Text style={{ color: palette.muted }} className="text-[10px] font-bold uppercase">Done</Text>
                      </View>
                    </View>
                    <View className="flex-row items-center gap-2">
                      <View className="h-2 flex-1 overflow-hidden rounded-full" style={{ backgroundColor: palette.bg }}>
                        <View
                          style={{
                            width: `${pct}%`,
                            height: "100%",
                            borderRadius: 999,
                            backgroundColor: s.color || palette.accent,
                          }}
                        />
                      </View>
                      <Text style={{ color: palette.text }} className="text-[11px] font-extrabold">{pct}%</Text>
                    </View>
                  </NeuInset>

                  <View className="flex-row justify-end gap-2">
                    <NeuButton title="Edit" onPress={() => openEditModal(s)} className="px-3.5 py-1.5" />
                    <NeuButton
                      title="Delete"
                      danger
                      onPress={() =>
                        Alert.alert("Delete Subject?", "Tasks will stay in My Tasks.", [
                          { text: "Cancel", style: "cancel" },
                          { text: "Delete", style: "destructive", onPress: () => deleteMutation.mutate(s.id) },
                        ])
                      }
                      className="px-3.5 py-1.5"
                    />
                  </View>
                </NeuCard>
              );
            })
          ) : (
            <NeuCard className="items-center py-10">
              <Text style={{ color: palette.muted }} className="text-sm font-bold">
                No subjects added yet.
              </Text>
            </NeuCard>
          )
        ) : (
          DAYS.map((dayLabel, idx) => {
            const daySlots = subjects.flatMap((s) =>
              (s.schedules || [])
                .filter((sc) => sc.day_of_week === idx)
                .map((sc) => ({ subject: s, slot: sc }))
            );
            return (
              <NeuCard key={dayLabel} className="gap-2">
                <Text style={{ color: palette.text }} className="text-sm font-extrabold">
                  {dayLabel}
                </Text>
                {daySlots.length ? (
                  daySlots.map((item, i) => (
                    <NeuInset key={i} className="flex-row items-center justify-between">
                      <View className="flex-row items-center gap-2">
                        <View style={{ backgroundColor: item.subject.color }} className="h-3 w-3 rounded-full" />
                        <Text style={{ color: palette.text }} className="text-xs font-extrabold">
                          {item.subject.name}
                        </Text>
                      </View>
                      <Text style={{ color: palette.muted }} className="text-[11px] font-semibold">
                        {item.slot.formatted_label?.replace(`${dayLabel} `, "")}
                      </Text>
                    </NeuInset>
                  ))
                ) : (
                  <Text style={{ color: palette.muted }} className="text-[11px]">
                    No classes scheduled
                  </Text>
                )}
              </NeuCard>
            );
          })
        )}
      </ScrollView>

      <Modal visible={modalOpen} animationType="slide" transparent>
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
          <View className="flex-1 justify-end bg-black/35">
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: "flex-end" }}>
            <NeuCard animated={false} className="gap-3.5 rounded-b-none p-6">
              <Text style={{ color: palette.text }} className="text-lg font-extrabold">
                {editingId ? `Edit ${ws.groupSingular}` : `Add ${ws.groupSingular}`}
              </Text>
              <NeuInput
                label={`${ws.groupSingular} Name`}
                value={name}
                onChangeText={setName}
                placeholder={ws.isGeneral ? "e.g., Work Projects" : "e.g., Web Systems"}
              />
              <View className="flex-row gap-2">
                <View className="flex-1">
                  <NeuInput label={ws.isGeneral ? "Tag (Optional)" : "Code (Optional)"} value={code} onChangeText={setCode} placeholder={ws.isGeneral ? "WORK" : "IT-302"} />
                </View>
                <View className="flex-1">
                  <NeuInput label={ws.isGeneral ? "Team / Lead" : "Instructor"} value={instructor} onChangeText={setInstructor} placeholder={ws.isGeneral ? "Optional" : "Prof. Reyes"} />
                </View>
              </View>

              <View className="gap-1.5">
                <Text style={{ color: palette.muted }} className="text-[11px] font-bold uppercase tracking-wider">
                  {ws.isGeneral ? "Schedule Scope" : "Semester"}
                </Text>
                <View className="flex-row flex-wrap gap-2">
                  <NeuPill label="Year-Round" active={semester === "Year-Round"} onPress={() => setSemester("Year-Round")} />
                  <NeuPill label="1st Semester" active={semester === "1st Semester"} onPress={() => setSemester("1st Semester")} />
                  <NeuPill label="2nd Semester" active={semester === "2nd Semester"} onPress={() => setSemester("2nd Semester")} />
                </View>
              </View>

              {/* Tag Color Picker (Swatches + Custom Hex) */}
              <NeuInset className="gap-2.5">
                <View className="flex-row items-center justify-between">
                  <Text style={{ color: palette.muted }} className="text-[11px] font-bold uppercase tracking-wider">
                    Tag Color
                  </Text>
                  <View className="flex-row items-center gap-2">
                    <View
                      style={{
                        backgroundColor: /^#[0-9a-fA-F]{6}$/.test(color) ? color : "#4f46e5",
                        width: 18,
                        height: 18,
                        borderRadius: 9,
                        borderWidth: 1,
                        borderColor: palette.border,
                      }}
                    />
                    <Text style={{ color: palette.text }} className="text-xs font-extrabold uppercase">
                      {color}
                    </Text>
                  </View>
                </View>
                <View className="flex-row flex-wrap gap-2.5">
                  {COLOR_SWATCHES.map((hex) => {
                    const selected = color.toLowerCase() === hex.toLowerCase();
                    return (
                      <Pressable
                        key={hex}
                        onPress={() => setColor(hex)}
                        style={{
                          width: 30,
                          height: 30,
                          borderRadius: 15,
                          backgroundColor: hex,
                          borderWidth: selected ? 3 : 1.5,
                          borderColor: selected ? palette.text : palette.border,
                          transform: [{ scale: selected ? 1.12 : 1 }],
                        }}
                      />
                    );
                  })}
                </View>
                <NeuInput
                  label="Custom Hex Color"
                  value={color}
                  onChangeText={setColor}
                  autoCapitalize="none"
                  placeholder="#4f46e5"
                />
              </NeuInset>

              {/* Weekly Class Schedule Slots */}
              <NeuInset className="gap-2">
                <Text style={{ color: palette.muted }} className="text-[11px] font-bold uppercase tracking-wider">
                  Class Schedule Slots (HH:MM)
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {DAYS.map((d, idx) => (
                    <NeuPill key={d} label={d.slice(0, 3)} active={dayOfWeek === idx} onPress={() => setDayOfWeek(idx)} />
                  ))}
                </ScrollView>
                <View className="flex-row gap-2">
                  <View className="flex-1">
                    <NeuInput label="Start" value={startTime} onChangeText={setStartTime} placeholder="09:00" />
                  </View>
                  <View className="flex-1">
                    <NeuInput label="End" value={endTime} onChangeText={setEndTime} placeholder="10:30" />
                  </View>
                </View>
                <NeuButton title="+ Add Class Time" onPress={handleAddSlot} />
                {slots.map((sl, i) => (
                  <View key={i} className="flex-row items-center justify-between pt-1">
                    <Text style={{ color: palette.text }} className="text-xs font-bold">
                      {DAYS[sl.day_of_week]} {fmtTime12(sl.start_time)} - {fmtTime12(sl.end_time)}
                    </Text>
                    <NeuButton
                      title="Remove"
                      danger
                      onPress={() => setSlots((prev) => prev.filter((_, idx) => idx !== i))}
                      className="px-2.5 py-1"
                    />
                  </View>
                ))}
              </NeuInset>

              <View className="flex-row gap-3 pt-1">
                <NeuButton title="Cancel" onPress={() => setModalOpen(false)} className="flex-1" />
                <NeuButton
                  title={editingId ? `Update ${ws.groupSingular}` : `Save ${ws.groupSingular}`}
                  primary
                  loading={saveMutation.isPending}
                  onPress={() => {
                    if (name.trim().length < 2) {
                      Alert.alert("Validation", "Subject name must be at least 2 characters.");
                      return;
                    }
                    saveMutation.mutate();
                  }}
                  className="flex-1"
                />
              </View>
            </NeuCard>
          </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </NeuScreen>
  );
}
