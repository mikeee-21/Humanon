import React, { useEffect, useRef } from "react";
import { Animated, Easing, Image, Platform, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "../../theme/ThemeContext";

const LOGO = require("../../../assets/humanon_logo.png");

export function SplashScreen() {
  const { palette } = useTheme();
  const logoScale = useRef(new Animated.Value(0.82)).current;
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const textOpacity = useRef(new Animated.Value(0)).current;
  const textTranslateY = useRef(new Animated.Value(16)).current;
  const pulse = useRef(new Animated.Value(1)).current;
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(logoScale, {
        toValue: 1,
        friction: 7,
        tension: 65,
        useNativeDriver: true,
      }),
      Animated.timing(logoOpacity, {
        toValue: 1,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(textOpacity, {
        toValue: 1,
        duration: 480,
        delay: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(textTranslateY, {
        toValue: 0,
        duration: 480,
        delay: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(progress, {
        toValue: 1,
        duration: 1350,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: false,
      }),
    ]).start();

    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1.08,
          duration: 900,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: 900,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    pulseLoop.start();

    return () => pulseLoop.stop();
  }, [logoOpacity, logoScale, progress, pulse, textOpacity, textTranslateY]);

  const progressWidth = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ["8%", "100%"],
  });

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: palette.bg }}>
      <View className="flex-1 items-center justify-between px-8 py-12">
        <View />

        <View className="items-center">
          <View className="items-center justify-center">
            <Animated.View
              style={{
                position: "absolute",
                width: 136,
                height: 136,
                borderRadius: 40,
                backgroundColor: palette.accentSoft,
                borderWidth: 1,
                borderColor: palette.accentSoftBorder,
                opacity: 0.9,
                transform: [{ scale: pulse }],
              }}
            />
            <Animated.View
              style={{
                width: 108,
                height: 108,
                borderRadius: 28,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: palette.surface,
                borderWidth: 1.5,
                borderColor: palette.border,
                opacity: logoOpacity,
                transform: [{ scale: logoScale }],
                ...(Platform.OS === "ios"
                  ? {
                      shadowColor: palette.shadow,
                      shadowOffset: { width: 0, height: 8 },
                      shadowOpacity: 0.1,
                      shadowRadius: 16,
                    }
                  : { elevation: 4 }),
              }}
            >
              <Image
                source={LOGO}
                style={{ width: 68, height: 68 }}
                resizeMode="contain"
              />
            </Animated.View>
          </View>

          <Animated.View
            style={{
              opacity: textOpacity,
              transform: [{ translateY: textTranslateY }],
            }}
            className="mt-7 items-center"
          >
            <Text style={{ color: palette.text }} className="text-3xl font-extrabold tracking-tight">
              Humanon
            </Text>
            <Text style={{ color: palette.muted }} className="mt-1.5 text-xs font-semibold tracking-wider uppercase">
              Task &amp; Focus Planner
            </Text>
          </Animated.View>
        </View>

        <View className="w-full max-w-[220px] items-center gap-2.5">
          <View
            className="h-2 w-full overflow-hidden rounded-full"
            style={{
              backgroundColor: palette.inset,
              borderWidth: 1,
              borderColor: palette.border,
            }}
          >
            <Animated.View
              style={{
                height: "100%",
                width: progressWidth,
                borderRadius: 999,
                backgroundColor: palette.accent,
              }}
            />
          </View>
          <Text style={{ color: palette.muted }} className="text-[11px] font-semibold">
            Preparing your workspace...
          </Text>
        </View>
      </View>
    </SafeAreaView>
  );
}
