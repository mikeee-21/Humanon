import React, { useEffect, useRef, useState } from "react";
import { Alert, ScrollView, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "../../api/client";
import { StudySession } from "../../api/types";
import { NeuButton, NeuCard, NeuInput, NeuInset, NeuPill, NeuScreen } from "../../components/NeuUI";
import { useTheme } from "../../theme/ThemeContext";

export function FocusScreen({ route }: any) {
  const { palette } = useTheme();
  const qc = useQueryClient();
  const [mode, setMode] = useState<"FOCUS" | "BREAK">("FOCUS");
  const [plannedMins, setPlannedMins] = useState(25);
  const [remainingSecs, setRemainingSecs] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [note, setNote] = useState("");
  const [resumedFromId, setResumedFromId] = useState<number | null>(null);
  const taskId = route?.params?.taskId || null;
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const { data } = useQuery({
    queryKey: ["sessions"],
    queryFn: () => apiRequest<{ summary: any; data: StudySession[] }>("/sessions/"),
  });

  const logMutation = useMutation({
    mutationFn: (payload: any) =>
      apiRequest("/sessions/", { method: "POST", body: JSON.stringify(payload) }),
    onSuccess: () => {
      setNote("");
      setResumedFromId(null);
      qc.invalidateQueries({ queryKey: ["sessions"] });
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
            task: taskId,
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
      task: taskId,
      note,
      resumed_from_id: resumedFromId,
    });
    setRemainingSecs(plannedMins * 60);
  };

  const minsDisplay = `${String(Math.floor(remainingSecs / 60)).padStart(2, "0")}:${String(remainingSecs % 60).padStart(2, "0")}`;
  const summary = data?.summary || {};
  const sessions = data?.data || [];

  return (
    <NeuScreen>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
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
              label="Study"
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
          {sessions.map((s) => (
            <NeuInset key={s.id} className="flex-row items-center justify-between gap-2">
              <View className="flex-1">
                <Text style={{ color: palette.text }} className="text-xs font-extrabold">
                  {s.mode} &bull; {s.duration_minutes}m {s.task_title ? `• ${s.task_title}` : ""}
                </Text>
                {s.is_resumable ? (
                  <Text className="text-[11px] font-bold text-amber-600">
                    Partial ({Math.ceil(s.remaining_seconds / 60)}m remaining)
                  </Text>
                ) : null}
              </View>
              {s.is_resumable ? (
                <NeuButton
                  title="Continue"
                  primary
                  onPress={() => {
                    setResumedFromId(s.id);
                    setMode(s.mode);
                    setPlannedMins(Math.max(1, Math.round(s.remaining_seconds / 60)));
                    setRemainingSecs(s.remaining_seconds);
                    setRunning(true);
                  }}
                  className="px-3 py-1.5"
                />
              ) : null}
            </NeuInset>
          ))}
        </NeuCard>
      </ScrollView>
    </NeuScreen>
  );
}
