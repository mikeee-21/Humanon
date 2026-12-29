import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from "react-native";
import { Eye, EyeOff } from "lucide-react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../theme/ThemeContext";

export function NeuScreen({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  const { palette } = useTheme();
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(opacity, {
      toValue: 1,
      duration: 240,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [opacity]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: palette.bg }} className={className}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <Animated.View style={{ flex: 1, opacity }}>{children}</Animated.View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function NeuCard({
  children,
  className = "",
  style,
  delay = 0,
  animated = true,
}: {
  children: React.ReactNode;
  className?: string;
  style?: ViewStyle;
  delay?: number;
  animated?: boolean;
}) {
  const { palette } = useTheme();
  const opacity = useRef(new Animated.Value(animated ? 0 : 1)).current;
  const translateY = useRef(new Animated.Value(animated ? 14 : 0)).current;

  useEffect(() => {
    if (!animated) return;
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 380,
        delay,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: 420,
        delay,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [animated, delay, opacity, translateY]);

  return (
    <Animated.View
      className={`rounded-2xl p-4 ${className}`}
      style={[
        {
          opacity,
          transform: [{ translateY }],
          backgroundColor: palette.surface,
          borderWidth: 1,
          borderColor: palette.border,
          ...(Platform.OS === "ios"
            ? {
                shadowColor: palette.shadow,
                shadowOffset: { width: 0, height: 2 },
                shadowOpacity: 0.06,
                shadowRadius: 8,
              }
            : { elevation: 1 }),
        },
        style,
      ]}
    >
      {children}
    </Animated.View>
  );
}

export function NeuInset({
  children,
  className = "",
  style,
}: {
  children: React.ReactNode;
  className?: string;
  style?: ViewStyle;
}) {
  const { palette } = useTheme();
  return (
    <View
      className={`rounded-2xl p-3 ${className}`}
      style={[
        {
          backgroundColor: palette.inset,
          borderWidth: 1,
          borderColor: palette.border,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function NeuButton({
  title,
  onPress,
  primary = false,
  danger = false,
  loading = false,
  disabled = false,
  className = "",
}: {
  title: string;
  onPress: () => void;
  primary?: boolean;
  danger?: boolean;
  loading?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  const { palette } = useTheme();
  const scale = useRef(new Animated.Value(1)).current;
  const bg = primary ? palette.accent : palette.surface;
  const fg = primary ? palette.accentFg : danger ? "#e11d48" : palette.text;

  const animateTo = (toValue: number) => {
    Animated.spring(scale, {
      toValue,
      useNativeDriver: true,
      speed: 36,
      bounciness: 6,
    }).start();
  };

  return (
    <Animated.View style={{ transform: [{ scale }] }} className={className}>
      <Pressable
        onPress={onPress}
        onPressIn={() => animateTo(0.96)}
        onPressOut={() => animateTo(1)}
        disabled={disabled || loading}
        className="items-center justify-center rounded-xl px-4 py-3"
        style={{
          backgroundColor: bg,
          borderWidth: 1,
          borderColor: primary ? "transparent" : palette.border,
          opacity: disabled ? 0.5 : 1,
          elevation: primary ? 2 : 0,
        }}
      >
        {loading ? (
          <ActivityIndicator color={fg} size="small" />
        ) : (
          <Text style={{ color: fg }} className="text-xs font-extrabold">
            {title}
          </Text>
        )}
      </Pressable>
    </Animated.View>
  );
}

export function NeuPill({
  label,
  active = false,
  onPress,
}: {
  label: string;
  active?: boolean;
  onPress: () => void;
}) {
  const { palette } = useTheme();
  const scale = useRef(new Animated.Value(1)).current;

  const animateTo = (toValue: number) => {
    Animated.spring(scale, {
      toValue,
      useNativeDriver: true,
      speed: 40,
      bounciness: 8,
    }).start();
  };

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable
        onPress={onPress}
        onPressIn={() => animateTo(0.94)}
        onPressOut={() => animateTo(1)}
        className="rounded-full px-3.5 py-1.5"
        style={{
          backgroundColor: active ? palette.accent : palette.inset,
          borderWidth: 1,
          borderColor: active ? palette.accent : palette.border,
        }}
      >
        <Text
          style={{ color: active ? palette.accentFg : palette.textSecondary }}
          className="text-xs font-bold"
        >
          {label}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

export function NeuInput(props: TextInputProps & { label?: string }) {
  const { label, style, secureTextEntry, ...rest } = props;
  const { palette } = useTheme();
  const [hidden, setHidden] = useState(true);
  const isPassword = Boolean(secureTextEntry);

  return (
    <View className="gap-1.5">
      {label ? (
        <Text style={{ color: palette.muted }} className="text-[11px] font-bold uppercase tracking-wider">
          {label}
        </Text>
      ) : null}
      {isPassword ? (
        <View
          className="flex-row items-center rounded-xl"
          style={{
            backgroundColor: palette.surface,
            borderWidth: 1,
            borderColor: palette.border,
          }}
        >
          <TextInput
            placeholderTextColor={palette.muted}
            {...rest}
            secureTextEntry={hidden}
            className="flex-1 px-4 py-3 text-sm"
            style={[{ color: palette.text }, style]}
          />
          <Pressable
            onPress={() => setHidden((prev) => !prev)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={hidden ? "Show password" : "Hide password"}
            className="px-3.5 py-3"
          >
            {hidden ? (
              <Eye color={palette.muted} size={18} />
            ) : (
              <EyeOff color={palette.text} size={18} />
            )}
          </Pressable>
        </View>
      ) : (
        <TextInput
          placeholderTextColor={palette.muted}
          {...rest}
          className="rounded-xl px-4 py-3 text-sm"
          style={[
            {
              backgroundColor: palette.surface,
              color: palette.text,
              borderWidth: 1,
              borderColor: palette.border,
            },
            style,
          ]}
        />
      )}
    </View>
  );
}

export function PriorityBadge({ priority }: { priority: 1 | 2 | 3 }) {
  const map = {
    1: { label: "Low", bg: "#ecfdf5", fg: "#047857" },
    2: { label: "Medium", bg: "#fffbeb", fg: "#92400e" },
    3: { label: "High", bg: "#fff1f2", fg: "#e11d48" },
  }[priority] || { label: "Medium", bg: "#fffbeb", fg: "#92400e" };

  return (
    <View style={{ backgroundColor: map.bg }} className="rounded-full px-2.5 py-0.5">
      <Text style={{ color: map.fg }} className="text-[10px] font-extrabold">
        {map.label}
      </Text>
    </View>
  );
}

export function NeuBottomSheetModal({
  visible,
  onClose,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const { palette } = useTheme();
  const insets = useSafeAreaInsets();
  const topClearance = Math.max(insets.top, StatusBar.currentHeight || 0, 28) + 28;
  const bottomClearance = Math.max(insets.bottom, 16) + 12;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={{ flex: 1 }}
      >
        <View
          style={{
            flex: 1,
            justifyContent: "flex-end",
            backgroundColor: "rgba(15, 23, 42, 0.38)",
            paddingTop: topClearance,
          }}
        >
          <Pressable style={{ flex: 1 }} onPress={onClose} />
          <View
            style={{
              backgroundColor: palette.surface,
              borderTopLeftRadius: 28,
              borderTopRightRadius: 28,
              borderTopWidth: 1,
              borderLeftWidth: 1,
              borderRightWidth: 1,
              borderColor: palette.border,
              maxHeight: "100%",
              overflow: "hidden",
              ...(Platform.OS === "ios"
                ? {
                    shadowColor: palette.shadow,
                    shadowOffset: { width: 0, height: -4 },
                    shadowOpacity: 0.12,
                    shadowRadius: 16,
                  }
                : { elevation: 10 }),
            }}
          >
            <View className="items-center pb-2 pt-3">
              <View
                style={{
                  width: 40,
                  height: 4,
                  borderRadius: 999,
                  backgroundColor: palette.border,
                }}
              />
            </View>
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{
                paddingHorizontal: 22,
                paddingTop: 6,
                paddingBottom: bottomClearance,
                gap: 14,
              }}
            >
              {children}
            </ScrollView>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
