import React, { useState } from "react";
import { Alert, Pressable, ScrollView, Text, View } from "react-native";
import { ArrowLeft } from "lucide-react-native";
import { useAuth } from "../../auth/AuthContext";
import { NeuButton, NeuCard, NeuInput, NeuPill, NeuScreen } from "../../components/NeuUI";
import { useTheme } from "../../theme/ThemeContext";

export function RegisterScreen({ navigation }: any) {
  const { register } = useAuth();
  const { palette } = useTheme();
  const [step, setStep] = useState<1 | 2>(1);
  const [form, setForm] = useState({
    account_mode: "STUDENT" as "STUDENT" | "GENERAL",
    first_name: "",
    middle_name: "",
    last_name: "",
    date_of_birth: "",
    course: "",
    year_level: "",
    occupation: "",
    username: "",
    email: "",
    password: "",
  });
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const setField = (key: keyof typeof form, val: string) => setForm((prev) => ({ ...prev, [key]: val }));

  const handleNext = () => {
    if (!form.first_name.trim() || !form.last_name.trim() || !form.date_of_birth.trim()) {
      Alert.alert("Required", "Enter first name, last name, and date of birth (YYYY-MM-DD).");
      return;
    }
    setStep(2);
  };

  const handleSubmit = async () => {
    if (!form.username.trim() || !form.email.trim() || form.password.length < 8) {
      Alert.alert("Check details", "Enter a username, valid email, and password (8+ chars with letter & number).");
      return;
    }
    if (!confirmPassword) {
      Alert.alert("Confirm password", "Please retype your password to confirm.");
      return;
    }
    if (form.password !== confirmPassword) {
      Alert.alert("Password mismatch", "Passwords do not match. Please check and try again.");
      return;
    }
    setSubmitting(true);
    try {
      await register(form);
    } catch (err: any) {
      Alert.alert("Registration Failed", err.message || "Please check your details.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <NeuScreen>
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 20, paddingBottom: 32 }}
      >
          <View className="mb-4 flex-row items-center">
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
          </View>
          <NeuCard className="gap-4 p-6">
            <View className="items-center gap-1">
              <Text style={{ color: palette.text }} className="text-xl font-extrabold">
                Create Account
              </Text>
              <Text style={{ color: palette.muted }} className="text-xs">
                Step {step} of 2 &bull; {step === 1 ? "Workspace & Profile" : "Login Details"}
              </Text>
            </View>

            {step === 1 ? (
              <>
                <View className="gap-1.5">
                  <Text style={{ color: palette.muted }} className="text-[11px] font-bold uppercase tracking-wider">
                    Workspace Mode
                  </Text>
                  <View className="flex-row gap-2">
                    <NeuPill
                      label="Student / Academic"
                      active={form.account_mode === "STUDENT"}
                      onPress={() => setField("account_mode", "STUDENT")}
                    />
                    <NeuPill
                      label="Personal / Work"
                      active={form.account_mode === "GENERAL"}
                      onPress={() => setField("account_mode", "GENERAL")}
                    />
                  </View>
                </View>
                <NeuInput label="First Name" value={form.first_name} onChangeText={(v) => setField("first_name", v)} placeholder="Juan" />
                <NeuInput label="Middle Name (Optional)" value={form.middle_name} onChangeText={(v) => setField("middle_name", v)} placeholder="Santos" />
                <NeuInput label="Last Name" value={form.last_name} onChangeText={(v) => setField("last_name", v)} placeholder="Dela Cruz" />
                <NeuInput label="Date of Birth (YYYY-MM-DD)" value={form.date_of_birth} onChangeText={(v) => setField("date_of_birth", v)} placeholder="2004-05-15" />
                {form.account_mode === "GENERAL" ? (
                  <NeuInput
                    label="Occupation / Role (Optional)"
                    value={form.occupation}
                    onChangeText={(v) => setField("occupation", v)}
                    placeholder="e.g. Software Developer"
                  />
                ) : (
                  <>
                    <NeuInput label="Course (Optional)" value={form.course} onChangeText={(v) => setField("course", v)} placeholder="e.g. BSIT" />
                    <NeuInput label="Year Level (Optional)" value={form.year_level} onChangeText={(v) => setField("year_level", v)} placeholder="e.g. 4th Year" />
                  </>
                )}
                <NeuButton title="Next" primary onPress={handleNext} />
              </>
            ) : (
              <>
                <NeuInput label="Username" value={form.username} onChangeText={(v) => setField("username", v)} autoCapitalize="none" placeholder="juan_dev" />
                <NeuInput label="Email" value={form.email} onChangeText={(v) => setField("email", v)} autoCapitalize="none" keyboardType="email-address" placeholder="you@email.com" />
                <NeuInput label="Password" value={form.password} onChangeText={(v) => setField("password", v)} secureTextEntry placeholder="8+ chars, letter & number" />
                <View className="gap-1">
                  <NeuInput label="Confirm Password" value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry placeholder="Retype your password" />
                  {confirmPassword.length > 0 && confirmPassword !== form.password ? (
                    <Text className="px-1 text-[11px] font-semibold text-rose-600">
                      Passwords do not match.
                    </Text>
                  ) : null}
                </View>
                <View className="flex-row gap-3">
                  <NeuButton title="Back" onPress={() => setStep(1)} className="flex-1" />
                  <NeuButton title="Create Account" primary loading={submitting} onPress={handleSubmit} className="flex-1" />
                </View>
              </>
            )}

            <Pressable onPress={() => navigation.navigate("Login")} className="items-center pt-1">
              <Text style={{ color: palette.muted }} className="text-xs">
                Already have an account? <Text style={{ color: palette.text }} className="font-extrabold underline">Sign in</Text>
              </Text>
            </Pressable>
          </NeuCard>
        </ScrollView>
    </NeuScreen>
  );
}
