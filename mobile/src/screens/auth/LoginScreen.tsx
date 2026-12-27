import React, { useState } from "react";
import { Alert, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { ArrowLeft, Moon, Sun } from "lucide-react-native";
import { useAuth } from "../../auth/AuthContext";
import { NeuButton, NeuCard, NeuInput, NeuScreen } from "../../components/NeuUI";
import { useTheme } from "../../theme/ThemeContext";

const LOGO = require("../../../assets/humanon_logo.png");

export function LoginScreen({ navigation }: any) {
  const { login } = useAuth();
  const { palette, isDark, toggleMode } = useTheme();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleLogin = async () => {
    if (!identifier.trim() || !password) {
      Alert.alert("Missing fields", "Enter your username or email and password.");
      return;
    }
    setSubmitting(true);
    try {
      await login(identifier.trim(), password);
    } catch (err: any) {
      Alert.alert("Sign In Failed", err.message || "Could not sign in.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <NeuScreen>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 20 }}>
          <View className="mb-5 flex-row items-center justify-between">
            <Pressable
              onPress={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate("Landing"))}
              className="flex-row items-center gap-1.5 rounded-2xl px-3.5 py-2.5"
              style={{ backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border, elevation: 2 }}
            >
              <ArrowLeft color={palette.text} size={16} />
              <Text style={{ color: palette.text }} className="text-xs font-bold">
                Home
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                toggleMode();
              }}
              className="h-10 w-10 items-center justify-center rounded-2xl"
              style={{ backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border, elevation: 2 }}
            >
              {isDark ? <Sun color={palette.text} size={17} /> : <Moon color={palette.text} size={17} />}
            </Pressable>
          </View>

          <NeuCard className="gap-4 p-6">
            <View className="items-center gap-1.5 pb-2">
              <View
                className="mb-1 h-14 w-14 items-center justify-center rounded-2xl"
                style={{ backgroundColor: palette.inset, borderWidth: 1, borderColor: palette.border }}
              >
                <Image source={LOGO} style={{ width: 38, height: 38 }} resizeMode="contain" />
              </View>
              <Text style={{ color: palette.text }} className="text-2xl font-extrabold">
                Welcome Back
              </Text>
              <Text style={{ color: palette.muted }} className="text-xs text-center">
                Sign in to sync your classes, tasks &amp; focus timer
              </Text>
            </View>

            <NeuInput
              label="Username or Email"
              value={identifier}
              onChangeText={setIdentifier}
              autoCapitalize="none"
              placeholder="e.g. juan_dev"
            />
            <NeuInput
              label="Password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              placeholder="Enter your password"
            />

            <NeuButton title="Sign In" primary loading={submitting} onPress={handleLogin} className="mt-2" />

            <Pressable onPress={() => navigation.navigate("Register")} className="pt-2 items-center">
              <Text style={{ color: palette.muted }} className="text-xs">
                Don't have an account?{" "}
                <Text style={{ color: palette.text }} className="font-extrabold underline">
                  Create one
                </Text>
              </Text>
            </Pressable>
          </NeuCard>
        </ScrollView>
      </KeyboardAvoidingView>
    </NeuScreen>
  );
}
