import React from "react";
import { Image, Pressable, ScrollView, Text, View } from "react-native";
import {
  Bell,
  Calendar,
  CheckSquare,
  Moon,
  Sparkles,
  Sun,
  Timer,
} from "lucide-react-native";
import { NeuButton, NeuCard, NeuInset, NeuScreen } from "../../components/NeuUI";
import { useTheme } from "../../theme/ThemeContext";

const LOGO = require("../../../assets/humanon_logo.png");
const HERO_IMAGE = require("../../../assets/landing_hero.jpg");

const FEATURES = [
  {
    icon: CheckSquare,
    title: "Tasks, Checklists & Repeat",
    desc: "Track work, personal goals, assignments, or exams with optional deadlines and smart priority ranking.",
  },
  {
    icon: Calendar,
    title: "Conflict-Free Schedules",
    desc: "Structured Mon–Sun weekly routines or class timetables with automatic overlap detection.",
  },
  {
    icon: Timer,
    title: "Cross-Device Focus Timer",
    desc: "Focus and break Pomodoro timer synced with your account so progress carries anywhere.",
  },
  {
    icon: Bell,
    title: "Reminders & Adaptive Modes",
    desc: "Switch between Student / Academic and Personal / Work modes anytime, plus custom reminders.",
  },
];

const STEPS = [
  { step: "1", title: "Pick your workspace mode", desc: "Choose Student / Academic or Personal / Work mode—switch anytime in Settings." },
  { step: "2", title: "Add categories & tasks", desc: "Save weekly schedules and tasks (with or without deadlines)—conflicts are flagged automatically." },
  { step: "3", title: "Stay in sync everywhere", desc: "Use the Focus Timer, check Analytics, and switch seamlessly between Web & Mobile." },
];

export function LandingScreen({ navigation }: any) {
  const { palette, isDark, toggleMode } = useTheme();

  return (
    <NeuScreen>
      <View className="flex-1">
        {/* Top Brand Bar */}
        <View className="flex-row items-center justify-between px-5 pb-2 pt-3">
          <View className="flex-row items-center gap-3">
            <View
              className="h-11 w-11 items-center justify-center rounded-2xl"
              style={{
                backgroundColor: palette.surface,
                borderWidth: 1,
                borderColor: palette.border,
                elevation: 3,
              }}
            >
              <Image source={LOGO} style={{ width: 28, height: 28 }} resizeMode="contain" />
            </View>
            <View>
              <Text style={{ color: palette.text }} className="text-base font-extrabold tracking-tight">
                Humanon
              </Text>
              <Text style={{ color: palette.muted }} className="text-[11px] font-semibold">
                Task &amp; Focus Planner
              </Text>
            </View>
          </View>

          <Pressable
            onPress={() => {
              toggleMode();
            }}
            accessibilityLabel="Toggle dark mode"
            className="h-11 w-11 items-center justify-center rounded-2xl"
            style={{
              backgroundColor: palette.surface,
              borderWidth: 1,
              borderColor: palette.border,
              elevation: 2,
            }}
          >
            {isDark ? <Sun color={palette.text} size={18} /> : <Moon color={palette.text} size={18} />}
          </Pressable>
        </View>

        {/* Scrollable Content */}
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 28, gap: 18 }}
          showsVerticalScrollIndicator={false}
        >
          {/* Hero Section */}
          <NeuCard delay={60} className="gap-4 p-5">
            <View
              className="self-start flex-row items-center gap-1.5 rounded-full px-3 py-1.5"
              style={{
                backgroundColor: palette.accentSoft,
                borderWidth: 1,
                borderColor: palette.accentSoftBorder,
              }}
            >
              <Sparkles color={palette.accentSoftText} size={13} />
              <Text style={{ color: palette.accentSoftText }} className="text-[11px] font-bold">
                For Students &amp; Daily Professionals
              </Text>
            </View>

            <Text style={{ color: palette.text }} className="text-2xl font-extrabold leading-tight tracking-tight">
              Organize schedules, finish tasks on time, and work with focus.
            </Text>

            <Text style={{ color: palette.muted }} className="text-xs leading-5">
              Choose Student / Academic mode or Personal / Work mode—Humanon puts your tasks, conflict-checked schedules, cross-device focus timer, and reminders in one calm workspace.
            </Text>

            <NeuInset className="overflow-hidden p-1.5">
              <Image
                source={HERO_IMAGE}
                style={{ width: "100%", height: 170, borderRadius: 12 }}
                resizeMode="cover"
              />
            </NeuInset>

            <View className="flex-row gap-2">
              {[
                { label: "2 Modes", value: "Student & Work" },
                { label: "Weekly Grid", value: "Overlap Check" },
                { label: "Focus Timer", value: "Cloud Sync" },
              ].map((stat) => (
                <NeuInset key={stat.label} className="flex-1 items-center py-2.5 px-2">
                  <Text style={{ color: palette.text }} className="text-[11px] font-extrabold text-center">
                    {stat.value}
                  </Text>
                  <Text style={{ color: palette.muted }} className="mt-0.5 text-[10px] font-semibold text-center">
                    {stat.label}
                  </Text>
                </NeuInset>
              ))}
            </View>
          </NeuCard>

          {/* Features */}
          <View className="gap-3">
            <Text style={{ color: palette.muted }} className="px-1 text-[11px] font-extrabold uppercase tracking-wider">
              Everything you need
            </Text>
            {FEATURES.map((item, idx) => {
              const Icon = item.icon;
              return (
                <NeuCard key={item.title} delay={140 + idx * 70} className="flex-row items-start gap-3.5 p-4">
                  <View
                    className="h-11 w-11 items-center justify-center rounded-xl"
                    style={{
                      backgroundColor: palette.accentSoft,
                      borderWidth: 1,
                      borderColor: palette.accentSoftBorder,
                    }}
                  >
                    <Icon color={palette.accentSoftText} size={19} />
                  </View>
                  <View className="flex-1">
                    <Text style={{ color: palette.text }} className="text-sm font-extrabold">
                      {item.title}
                    </Text>
                    <Text style={{ color: palette.muted }} className="mt-1 text-xs leading-4">
                      {item.desc}
                    </Text>
                  </View>
                </NeuCard>
              );
            })}
          </View>

          {/* How It Works */}
          <NeuCard delay={420} className="gap-3.5 p-5">
            <Text style={{ color: palette.text }} className="text-base font-extrabold">
              How it works
            </Text>
            {STEPS.map((s) => (
              <NeuInset key={s.step} className="flex-row items-start gap-3 p-3.5">
                <View
                  className="h-7 w-7 items-center justify-center rounded-full"
                  style={{ backgroundColor: palette.accent }}
                >
                  <Text style={{ color: palette.accentFg }} className="text-xs font-extrabold">
                    {s.step}
                  </Text>
                </View>
                <View className="flex-1">
                  <Text style={{ color: palette.text }} className="text-xs font-extrabold">
                    {s.title}
                  </Text>
                  <Text style={{ color: palette.muted }} className="mt-0.5 text-[11px] leading-4">
                    {s.desc}
                  </Text>
                </View>
              </NeuInset>
            ))}
          </NeuCard>
        </ScrollView>

        {/* Bottom Sticky Action Dock */}
        <View
          className="px-5 pb-4 pt-3"
          style={{
            backgroundColor: palette.bg,
            borderTopWidth: 1,
            borderTopColor: palette.border,
          }}
        >
          <View className="flex-row gap-3">
            <NeuButton
              title="Sign In"
              onPress={() => navigation.navigate("Login")}
              className="flex-1"
            />
            <NeuButton
              title="Get Started"
              primary
              onPress={() => navigation.navigate("Register")}
              className="flex-1"
            />
          </View>
        </View>
      </View>
    </NeuScreen>
  );
}
