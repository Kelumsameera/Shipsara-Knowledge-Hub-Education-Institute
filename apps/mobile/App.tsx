import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Image,
  ImageBackground,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { CameraView, useCameraPermissions } from "expo-camera";
import QRCode from "react-native-qrcode-svg";
import { api, API_URL, ApiError } from "./src/api";
import { clearTokens, getTokens, saveTokens } from "./src/storage";
import { registerPushDevice } from "./src/push";
import { enqueueScan, flushScans, pendingScans } from "./src/offline";
import type { QueuedScan } from "./src/offline";

type Context = {
  role: string;
  studentId?: string;
  guardianId?: string;
  teacherId?: string;
  permissions: string[];
};
type MobileSection =
  "home" | "timetable" | "assignments" | "exams" | "payments" | "notifications";
type Child = {
  id: string;
  studentNo: string | null;
  fullNameEn: string;
  fullNameSi: string | null;
  grade?: { nameEn: string; nameSi?: string | null };
};
const purple = "#5b21b6";
const ink = "#24104f";

const LOGIN_TEXT = {
  si: {
    title: "ඔබගේ ගිණුමට ඇතුල් වන්න",
    subtitle: "ඔබගේ පන්ති, පාඨමාලා සහ ඉගෙනුම් සම්පත් වෙත පිවිසෙන්න",
    identifier: "ඊමේල්, දුරකථන අංකය හෝ සිසු අංකය",
    password: "මුරපදය",
    show: "මුරපදය පෙන්වන්න",
    hide: "මුරපදය සඟවන්න",
    mfaCode: "ඉලක්කම් 6ක කේතය",
    login: "ඇතුල් වන්න",
    loading: "රැඳී සිටින්න…",
    forgot: "මුරපදය අමතකද?",
    register: "සිසුවෙකු ලියාපදිංචි කරන්න",
    invalid: "ඔබ ඇතුළත් කළ තොරතුරු නිවැරදි නැත.",
    locked: "උත්සාහයන් වැඩියි. මිනිත්තු කිහිපයකට පසු නැවත උත්සාහ කරන්න.",
    suspended: "මෙම ගිණුම අත්හිටුවා ඇත. කරුණාකර ආයතනය අමතන්න.",
    offline: "සම්බන්ධ විය නොහැක. අන්තර්ජාලය පරීක්ෂා කර නැවත උත්සාහ කරන්න.",
    other: "English",
  },
  en: {
    title: "Log in to your account",
    subtitle: "Access your classes, courses and learning resources",
    identifier: "Email, phone number or student ID",
    password: "Password",
    show: "Show password",
    hide: "Hide password",
    mfaCode: "6-digit code",
    login: "Log in",
    loading: "Please wait…",
    forgot: "Forgot password?",
    register: "Register a student",
    invalid: "The details you entered are not correct.",
    locked: "Too many tries. Please wait a few minutes and try again.",
    suspended: "This account is suspended. Please contact the institute.",
    offline: "Cannot connect. Check your internet and try again.",
    other: "සිංහල",
  },
};
const WEB_URL = API_URL.replace(/\/api\/v1\/?$/, "");

function Login({ onDone }: { onDone: (c: Context) => void }) {
  const [lang, setLang] = useState<"si" | "en">("si");
  const T = LOGIN_TEXT[lang];
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [needMfa, setNeedMfa] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit() {
    setBusy(true);
    setError("");
    try {
      const r = await api<{
        data: { accessToken: string; refreshToken: string; context: Context };
      }>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ identifier: identifier.trim(), password, ...(needMfa ? { mfaCode } : {}) }),
      });
      await saveTokens(r.data.accessToken, r.data.refreshToken);
      onDone(r.data.context);
    } catch (e) {
      if (e instanceof ApiError && e.code === "MFA_REQUIRED") { setNeedMfa(true); return; }
      if (!(e instanceof ApiError)) setError(T.offline);
      else if (e.status === 429) setError(T.locked);
      else if (e.code === "auth.suspended") setError(T.suspended);
      else setError(T.invalid);
    } finally {
      setBusy(false);
    }
  }
  const disabled = busy || !identifier || !password;
  return (
    <SafeAreaView style={styles.loginSafe}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
          <ImageBackground source={require("./assets/login-hero.jpg")} style={styles.loginHero} resizeMode="cover">
            <Pressable onPress={() => setLang(lang === "si" ? "en" : "si")} style={styles.langPill} accessibilityRole="button">
              <Text style={styles.langPillText}>{T.other}</Text>
            </Pressable>
            <Image source={require("./assets/logo.png")} style={styles.loginLogo} resizeMode="contain" accessibilityLabel="Sipsara Knowledge Hub" />
          </ImageBackground>
          <View style={styles.loginCard}>
            <Text style={styles.loginTitle}>{T.title}</Text>
            <Text style={styles.loginSub}>{T.subtitle}</Text>
            <Text style={styles.loginLabel}>{T.identifier}</Text>
            <TextInput
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="username"
              keyboardType="email-address"
              value={identifier}
              onChangeText={setIdentifier}
              style={styles.loginInput}
            />
            <Text style={styles.loginLabel}>{T.password}</Text>
            <View style={styles.pwRow}>
              <TextInput
                secureTextEntry={!showPw}
                autoComplete="password"
                value={password}
                onChangeText={setPassword}
                style={[styles.loginInput, { flex: 1, marginTop: 0, borderWidth: 0 }]}
                onSubmitEditing={() => !disabled && submit()}
              />
              <Pressable onPress={() => setShowPw(!showPw)} style={styles.pwToggle} accessibilityRole="button">
                <Text style={styles.pwToggleText}>{showPw ? T.hide : T.show}</Text>
              </Pressable>
            </View>
            {needMfa ? (
              <>
                <Text style={styles.loginLabel}>{T.mfaCode}</Text>
                <TextInput keyboardType="number-pad" maxLength={6} value={mfaCode} onChangeText={setMfaCode} style={styles.loginInput} autoComplete="one-time-code" />
              </>
            ) : null}
            {error ? <Text style={styles.loginError}>{error}</Text> : null}
            <Pressable disabled={disabled} onPress={submit} style={[styles.loginButton, disabled && { opacity: 0.55 }]} accessibilityRole="button">
              <Text style={styles.loginButtonText}>{busy ? T.loading : T.login}</Text>
            </Pressable>
            <Pressable onPress={() => Linking.openURL(`${WEB_URL}/forgot-password`)}>
              <Text style={styles.loginLink}>{T.forgot}</Text>
            </Pressable>
            <Pressable onPress={() => Linking.openURL(`${WEB_URL}/register`)}>
              <Text style={styles.loginLink}>{T.register}</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  loginSafe: { flex: 1, backgroundColor: "#efe6fb" },
  loginHero: { height: 300, justifyContent: "flex-end", alignItems: "flex-end" },
  langPill: { position: "absolute", top: 14, right: 14, backgroundColor: "#fff", borderColor: "#4c1d95", borderWidth: 2, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 7 },
  langPillText: { color: "#4c1d95", fontWeight: "700" },
  loginLogo: { width: 170, height: 114, marginRight: 8, marginBottom: -6 },
  loginCard: { backgroundColor: "rgba(255,255,255,0.97)", marginHorizontal: 14, marginTop: 14, marginBottom: 24, borderRadius: 32, borderTopWidth: 5, borderLeftWidth: 1, borderRightWidth: 1, borderColor: "#f4c430", paddingHorizontal: 22, paddingTop: 24, paddingBottom: 20, shadowColor: "#4c1d95", shadowOpacity: 0.2, shadowRadius: 20, shadowOffset: { width: 0, height: 12 }, elevation: 6 },
  loginTitle: { color: "#5b1fa6", fontSize: 24, fontWeight: "800", textAlign: "center" },
  loginSub: { color: "#5f5870", textAlign: "center", marginTop: 6, marginBottom: 14, lineHeight: 21 },
  loginLabel: { color: "#1f1530", fontWeight: "700", fontSize: 16, marginTop: 14, marginBottom: 6 },
  loginInput: { backgroundColor: "#fff", borderColor: "#d9c9f3", borderWidth: 1.5, borderRadius: 14, paddingHorizontal: 16, height: 50, color: ink },
  pwRow: { flexDirection: "row", alignItems: "center", borderColor: "#d9c9f3", borderWidth: 1.5, borderRadius: 14, backgroundColor: "#fff", paddingRight: 5 },
  pwToggle: { borderColor: "#4c1d95", borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  pwToggleText: { color: "#4c1d95", fontWeight: "700", fontSize: 13 },
  loginError: { color: "#b42318", backgroundColor: "#ffe7e5", padding: 12, borderRadius: 12, marginTop: 14 },
  loginButton: { height: 54, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: "#6d28d9", marginTop: 22 },
  loginButtonText: { color: "#fff", fontWeight: "800", fontSize: 17 },
  loginLink: { color: "#4c1d95", textAlign: "center", textDecorationLine: "underline", fontSize: 16, marginTop: 16 },
  safe: { flex: 1, backgroundColor: purple },
  safeLight: { flex: 1, backgroundColor: "#f8f5ff" },
  loading: { flex: 1, alignItems: "center", justifyContent: "center" },
  login: { flex: 1, justifyContent: "center", padding: 28 },
  brand: {
    color: "#f8c33a",
    fontSize: 30,
    fontWeight: "800",
    marginBottom: 40,
  },
  title: { color: "#fff", fontSize: 30, fontWeight: "800" },
  mutedLight: { color: "#d8c5f4", marginTop: 5, lineHeight: 21 },
  muted: { color: "#6b6480", marginTop: 5, lineHeight: 21 },
  input: {
    backgroundColor: "#fff",
    borderRadius: 13,
    paddingHorizontal: 16,
    height: 52,
    marginTop: 16,
    color: ink,
  },
  primary: {
    height: 52,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#f4bc2d",
    marginTop: 20,
  },
  primaryText: { color: ink, fontWeight: "800", fontSize: 16 },
  error: { color: "#ffd6d6", marginTop: 12 },
  errorLight: {
    color: "#b42318",
    backgroundColor: "#ffe7e5",
    padding: 14,
    borderRadius: 12,
    marginTop: 20,
  },
  endpoint: { color: "#d8c5f4", fontSize: 11, marginTop: 24 },
  home: { padding: 20 },
  top: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  eyebrow: { color: purple, fontSize: 11, fontWeight: "800", letterSpacing: 1 },
  homeTitle: { color: ink, fontSize: 29, fontWeight: "800", marginTop: 8 },
  lang: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#e4d9f5",
  },
  hero: {
    backgroundColor: "#eadcff",
    borderRadius: 20,
    padding: 22,
    marginTop: 24,
  },
  heroTitle: { color: ink, fontSize: 22, fontWeight: "800" },
  heroText: { color: "#5e5274", marginTop: 8, lineHeight: 21 },
  summary: {
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 18,
    marginTop: 16,
    borderWidth: 1,
    borderColor: "#e2d5f5",
  },
  summaryTitle: { color: ink, fontWeight: "800", fontSize: 16 },
  summaryValue: {
    color: purple,
    fontWeight: "900",
    fontSize: 42,
    marginTop: 5,
  },
  child: {
    backgroundColor: "#fff",
    borderRadius: 14,
    padding: 16,
    marginTop: 12,
    borderWidth: 1,
    borderColor: "#e2d5f5",
  },
  childName: { color: ink, fontWeight: "800", fontSize: 16 },
  answerInput: {
    minHeight: 92,
    borderWidth: 1,
    borderColor: "#e2d5f5",
    borderRadius: 12,
    padding: 12,
    marginTop: 14,
    color: ink,
    textAlignVertical: "top",
  },
  assignmentActions: { flexDirection: "row", gap: 10, marginTop: 12 },
  outlineSmall: {
    flex: 1,
    borderWidth: 1,
    borderColor: purple,
    borderRadius: 10,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
  },
  primarySmall: {
    flex: 1,
    backgroundColor: "#f4bc2d",
    borderRadius: 10,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
  },
  successText: { color: "#16803c", fontWeight: "800", marginTop: 12 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 16 },
  tile: {
    width: "47%",
    minHeight: 120,
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: "#e2d5f5",
  },
  tileIcon: {
    width: 32,
    height: 32,
    backgroundColor: "#eee5ff",
    borderRadius: 10,
  },
  tileText: { color: ink, fontWeight: "800", marginTop: 14 },
  tileHint: { color: "#837794", fontSize: 12, marginTop: 5 },
  qrBox: {
    alignItems: "center",
    backgroundColor: "#fff",
    borderRadius: 18,
    padding: 20,
    marginTop: 18,
    borderWidth: 1,
    borderColor: "#e2d5f5",
  },
  close: { alignSelf: "flex-end", fontSize: 24, color: "#6b6480" },
  outline: {
    borderWidth: 1,
    borderColor: purple,
    borderRadius: 13,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 28,
  },
  back: { alignItems: "center", padding: 14 },
  outlineText: { color: purple, fontWeight: "800" },
});
