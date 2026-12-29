import React, { useEffect, useRef, useState } from "react";
import { Alert, ScrollView, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "../../api/client";
import { StudySession, Task } from "../../api/types";
import { useAuth } from "../../auth/AuthContext";
import { NeuButton, NeuCard, NeuInput, NeuInset, NeuPill, NeuScreen } from "../../components/NeuUI";
import { useTheme } from "../../theme/ThemeContext";
import { getWorkspaceLabels } from "../../utils/workspace";

export function FocusScreen({ route }: any) {
  const { palette } = useTheme();
  const { user } = useAuth();
  const ws = getWorkspaceLabels(user);
  const qc = useQueryClient();
  const [mode, setMode] = useState<"FOCUS" | "BREAK">("FOCUS");
  const [plannedMins, setPlannedMins] = useState(25);
  const [customMins, setCustomMins] = useState("");
  const [remainingSecs, setRemainingSecs] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [note, setNote] = useState("");
  const [selectedTaskId, setSelectedTaskId] = useState<number | null>(route?.params?.taskId || null);
  const [resumedFromId, setResumedFromId] = useState<number | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (route?.params?.taskId) {
      setSelectedTaskId(route.params.taskId);
    }
  }, [route?.params?.taskId]);

  const { data } = useQuery({
    queryKey: ["sessions"],
    queryFn: () => apiRequest<{ summary: any; data: StudySession[] }>("/sessions/"),
  });

  const { data: activeTasksRes } = useQuery({
    queryKey: ["focus-tasks"],
    queryFn: () => apiRequest<{ results: Task[] }>("/tasks/?status=PENDING"),
  });

  const logMutation = useMutation({
    mutationFn: (payload: any) =>
      apiRequest("/sessions/", { method: "POST", body: JSON.stringify(payload) }),
    onSuccess: () => {
      setNote("");
      setResumedFromId(null);
      qc.invalidateQueries({ queryKey: ["sessions"] });
      qc.invalidateQueries({ queryKey: ["analytics"] });
    },
  });

  const deleteSessionMutation = useMutation({
    mutationFn: (id: number) => apiRequest(`/sessions/${id}/`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["sessions"] });
      qc.invalidateQueries({ queryKey: ["analytics"] });
    },
  });

  useEffect(() => {
    if (!running) return;
    intervalRef.current = setInterval(() => {
      setRemainingSecs((prev) => {
        if (prev <= 1) {
          clearInterval(intervalRef.current!);
          setRunning(false);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          Alert.alert("Session Complete!", `Logged ${plannedMins}m of ${mode === "FOCUS" ? "study" : "break"}.`);
          logMutation.mutate({
            duration_minutes: plannedMins,
            planned_minutes: plannedMins,
            remaining_seconds: 0,
            mode,
            task: selectedTaskId,
            note,
            resumed_from_id: resumedFromId,
          });
          return plannedMins * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [running]);

  const selectPreset = (mins: number) => {
    setRunning(false);
    setPlannedMins(mins);
    setRemainingSecs(mins * 60);
  };

  const applyCustomDuration = () => {
    const parsed = Number(customMins);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 180) {
      Alert.alert("Invalid Duration", "Enter a custom duration between 1 and 180 minutes.");
      return;
    }
    selectPreset(Math.round(parsed));
    setCustomMins("");
  };

  const saveEarly = () => {
    setRunning(false);
    const elapsed = plannedMins * 60 - remainingSecs;
    const elapsedMins = elapsed > 0 ? Math.max(1, Math.round(elapsed / 60)) : plannedMins;
    const remAfter = elapsed > 0 && remainingSecs > 0 ? remainingSecs : 0;
    logMutation.mutate({
      duration_minutes: elapsedMins,
      planned_minutes: plannedMins,
      remaining_seconds: remAfter,
      mode,
      task: selectedTaskId,
      note,
      resumed_from_id: resumedFromId,
    });
    setRemainingSecs(plannedMins * 60);
  };

  const minsDisplay = `${String(Math.floor(remainingSecs / 60)).padStart(2, "0")}:${String(remainingSecs % 60).padStart(2, "0")}`;
  const summary = data?.summary || {};
  const sessions = data?.data || [];
  const activeTasks = activeTasksRes?.results || [];

  return (
    <NeuScreen>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, gap: 16 }}>
        <Text style={{ color: palette.text }} className="text-2xl font-extrabold">
          Focus Timer
        </Text>

        <View className="flex-row gap-3">
          <NeuCard className="flex-1">
            <Text style={{ color: palette.muted }} className="text-[10px] font-bold uppercase">Today</Text>
            <Text style={{ color: palette.text }} className="text-xl font-extrabold">{summary.today_minutes || 0}m</Text>
          </NeuCard>
          <NeuCard className="flex-1">
            <Text style={{ color: palette.muted }} className="text-[10px] font-bold uppercase">7 Days</Text>
            <Text style={{ color: palette.text }} className="text-xl font-extrabold">{summary.week_minutes || 0}m</Text>
          </NeuCard>
          <NeuCard className="flex-1">
            <Text style={{ color: palette.muted }} className="text-[10px] font-bold uppercase">Streak</Text>
            <Text style={{ color: palette.text }} className="text-xl font-extrabold">{summary.streak_days || 0}d</Text>
          </NeuCard>
        </View>

        <NeuCard className="items-center gap-4 p-6">
          <View className="flex-row gap-2">
            <NeuPill
              label={ws.focusModeLabel}
              active={mode === "FOCUS"}
              onPress={() => { setRunning(false); setMode("FOCUS"); setPlannedMins(25); setRemainingSecs(1500); }}
            />
            <NeuPill
              label="Break"
              active={mode === "BREAK"}
              onPress={() => { setRunning(false); setMode("BREAK"); setPlannedMins(5); setRemainingSecs(300); }}
            />
          </View>

          <NeuInset className="h-44 w-44 items-center justify-center rounded-full">
            <Text style={{ color: palette.muted }} className="text-[10px] font-bold uppercase tracking-widest">
              {running ? (mode === "FOCUS" ? "STUDYING" : "BREAK") : "READY"}
            </Text>
            <Text style={{ color: palette.text }} className="mt-1 text-4xl font-extrabold">
              {minsDisplay}
            </Text>
          </NeuInset>

          <View className="flex-row flex-wrap justify-center gap-2">
            {[5, 15, 25, 45, 60].map((m) => (
              <NeuPill key={m} label={m === 60 ? "1h" : `${m}m`} active={plannedMins === m} onPress={() => selectPreset(m)} />
            ))}
          </View>

          {/* Custom Minutes */}
          <View className="w-full flex-row items-end gap-2">
            <View className="flex-1">
              <NeuInput
                label="Custom Minutes (1–180)"
                value={customMins}
                onChangeText={setCustomMins}
                keyboardType="numeric"
                placeholder="e.g., 35"
              />
            </View>
            <NeuButton title="Set" onPress={applyCustomDuration} />
          </View>

          {/* Linked Task Selector */}
          <View className="w-full gap-1.5">
            <Text style={{ color: palette.muted }} className="text-[11px] font-bold uppercase tracking-wider">
              Focusing On Task (Optional)
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              <NeuPill label={ws.focusGeneralLabel} active={selectedTaskId === null} onPress={() => setSelectedTaskId(null)} />
              {activeTasks.map((t) => (
                <NeuPill
                  key={t.id}
                  label={t.title.length > 22 ? `${t.title.slice(0, 22)}…` : t.title}
                  active={selectedTaskId === t.id}
                  onPress={() => setSelectedTaskId(t.id)}
                />
              ))}
            </ScrollView>
          </View>

          <View className="w-full">
            <NeuInput label="Session Note (Optional)" value={note} onChangeText={setNote} placeholder="What are you studying?" />
          </View>

          <View className="w-full flex-row gap-2">
            <NeuButton title={running ? "Pause" : "Start"} primary onPress={() => setRunning((r) => !r)} className="flex-1" />
            <NeuButton title="Reset" onPress={() => { setRunning(false); setRemainingSecs(plannedMins * 60); }} />
            <NeuButton title="Save Early" onPress={saveEarly} />
          </View>
        </NeuCard>

        <NeuCard className="gap-3">
          <Text style={{ color: palette.text }} className="text-base font-extrabold">
            Recent Sessions (Cross-Device Synced)
          </Text>
          {sessions.length ? (
            sessions.map((s) => (
              <NeuInset key={s.id} className="flex-row items-center justify-between gap-2">
                <View className="flex-1">
                  <Text style={{ color: palette.text }} className="text-xs font-extrabold">
                    {s.mode} &bull; {s.duration_minutes}m {s.task_title ? `• ${s.task_title}` : ""}
                  </Text>
                  {s.note ? (
                    <Text style={{ color: palette.muted }} className="text-[11px]">{s.note}</Text>
                  ) : null}
                  {s.is_resumable ? (
                    <Text className="text-[11px] font-bold text-amber-600">
                      Partial ({Math.ceil(s.remaining_seconds / 60)}m remaining)
                    </Text>
                  ) : null}
                </View>
                <View className="flex-row gap-1.5">
                  {s.is_resumable ? (
                    <NeuButton
                      title="Continue"
                      primary
                      onPress={() => {
                        setResumedFromId(s.id);
                        setMode(s.mode);
                        setSelectedTaskId(s.task);
                        setPlannedMins(Math.max(1, Math.round(s.remaining_seconds / 60)));
                        setRemainingSecs(s.remaining_seconds);
                        setRunning(true);
                      }}
                      className="px-2.5 py-1.5"
                    />
                  ) : null}
                  <NeuButton
                    title="Delete"
                    danger
                    onPress={() => deleteSessionMutation.mutate(s.id)}
                    className="px-2.5 py-1.5"
                  />
                </View>
              </NeuInset>
            ))
          ) : (
            <Text style={{ color: palette.muted }} className="text-xs">
              No study sessions logged yet.
            </Text>
          )}
        </NeuCard>
      </ScrollView>
    </NeuScreen>
  );
}
