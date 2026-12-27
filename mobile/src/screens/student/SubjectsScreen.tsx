import React, { useState } from "react";
import { Alert, Modal, RefreshControl, ScrollView, Text, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "../../api/client";
import { ClassSchedule, Subject } from "../../api/types";
import { NeuButton, NeuCard, NeuInput, NeuInset, NeuPill, NeuScreen } from "../../components/NeuUI";
import { useTheme } from "../../theme/ThemeContext";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function SubjectsScreen() {
  const { palette } = useTheme();
  const qc = useQueryClient();
  const [tab, setTab] = useState<"SUBJECTS" | "TIMETABLE">("SUBJECTS");
  const [modalOpen, setModalOpen] = useState(false);

  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [instructor, setInstructor] = useState("");
  const [semester, setSemester] = useState<"1st Semester" | "2nd Semester">("1st Semester");
  const [dayOfWeek, setDayOfWeek] = useState(0);
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("10:30");
  const [slots, setSlots] = useState<ClassSchedule[]>([]);

  const { data: subjects = [], isRefetching, refetch } = useQuery({
    queryKey: ["subjects"],
    queryFn: () => apiRequest<Subject[]>("/subjects/"),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest("/subjects/", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          code: code.trim(),
          instructor: instructor.trim(),
          semester,
          color: "#4f46e5",
          schedules: slots,
        }),
      }),
    onSuccess: () => {
      setModalOpen(false);
      setName("");
      setCode("");
      setInstructor("");
      setSlots([]);
      qc.invalidateQueries({ queryKey: ["subjects"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err: any) => Alert.alert("Schedule / Validation Error", err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => apiRequest(`/subjects/${id}/`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["subjects"] }),
  });

  return (
    <NeuScreen>
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 14 }}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { refetch(); }} />}
      >
        <View className="flex-row items-center justify-between">
          <Text style={{ color: palette.text }} className="text-2xl font-extrabold">
            Subjects
          </Text>
          <NeuButton title="+ Add Subject" primary onPress={() => setModalOpen(true)} />
        </View>

        <View className="flex-row gap-2">
          <NeuPill label="Subjects" active={tab === "SUBJECTS"} onPress={() => setTab("SUBJECTS")} />
          <NeuPill label="Weekly Timetable" active={tab === "TIMETABLE"} onPress={() => setTab("TIMETABLE")} />
        </View>

        {tab === "SUBJECTS" ? (
          subjects.length ? (
            subjects.map((s) => (
              <NeuCard key={s.id} className="gap-2.5">
                <View className="flex-row items-center justify-between">
                  <View className="flex-row items-center gap-2.5">
                    <View style={{ backgroundColor: s.color }} className="h-3.5 w-3.5 rounded-full" />
                    <Text style={{ color: palette.text }} className="text-base font-extrabold">
                      {s.name} {s.code ? `(${s.code})` : ""}
                    </Text>
                  </View>
                  <NeuButton title="Delete" danger onPress={() => deleteMutation.mutate(s.id)} className="px-3 py-1.5" />
                </View>
                <Text style={{ color: palette.muted }} className="text-xs">
                  {s.semester} {s.instructor ? `• ${s.instructor}` : ""}
                </Text>
                {s.schedules?.length ? (
                  <View className="gap-1.5">
                    {s.schedules.map((sc, idx) => (
                      <NeuInset key={idx} className="py-2">
                        <Text style={{ color: palette.text }} className="text-xs font-bold">
                          {sc.formatted_label}
                        </Text>
                      </NeuInset>
                    ))}
                  </View>
                ) : null}
                <Text style={{ color: palette.muted }} className="text-[11px] font-semibold">
                  {s.pending_tasks} pending &bull; {s.completed_tasks} done &bull; {s.overdue_tasks} overdue
                </Text>
              </NeuCard>
            ))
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
        <View className="flex-1 justify-end bg-black/50">
          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "flex-end" }}>
            <NeuCard className="gap-3 rounded-b-none p-6">
              <Text style={{ color: palette.text }} className="text-lg font-extrabold">
                Add Subject
              </Text>
              <NeuInput label="Subject Name" value={name} onChangeText={setName} placeholder="Web Systems" />
              <NeuInput label="Code (Optional)" value={code} onChangeText={setCode} placeholder="IT-302" />
              <NeuInput label="Instructor (Optional)" value={instructor} onChangeText={setInstructor} placeholder="Prof. Reyes" />

              <View className="flex-row gap-2">
                <NeuPill label="1st Semester" active={semester === "1st Semester"} onPress={() => setSemester("1st Semester")} />
                <NeuPill label="2nd Semester" active={semester === "2nd Semester"} onPress={() => setSemester("2nd Semester")} />
              </View>

              <NeuInset className="gap-2">
                <Text style={{ color: palette.muted }} className="text-[11px] font-bold uppercase">
                  Add Weekly Schedule Slot (HH:MM)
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
                <NeuButton
                  title="+ Add Slot"
                  onPress={() => setSlots((prev) => [...prev, { day_of_week: dayOfWeek, start_time: startTime, end_time: endTime }])}
                />
                {slots.map((sl, i) => (
                  <View key={i} className="flex-row items-center justify-between pt-1">
                    <Text style={{ color: palette.text }} className="text-xs font-bold">
                      {DAYS[sl.day_of_week]} {sl.start_time} - {sl.end_time}
                    </Text>
                    <NeuButton title="Remove" danger onPress={() => setSlots((prev) => prev.filter((_, idx) => idx !== i))} className="px-2.5 py-1" />
                  </View>
                ))}
              </NeuInset>

              <View className="flex-row gap-3 pt-1">
                <NeuButton title="Cancel" onPress={() => setModalOpen(false)} className="flex-1" />
                <NeuButton title="Save Subject" primary loading={createMutation.isPending} onPress={() => createMutation.mutate()} className="flex-1" />
              </View>
            </NeuCard>
          </ScrollView>
        </View>
      </Modal>
    </NeuScreen>
  );
}
