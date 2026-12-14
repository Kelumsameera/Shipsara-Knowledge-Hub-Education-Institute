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
import assetLoginHero from "./assets/login-hero.jpg";
import assetLogo from "./assets/logo.png";
import { api, API_URL, ApiError } from "./src/api";
import { clearTokens, getTokens, saveTokens } from "./src/storage";
import { registerPushDevice, unregisterPushDevice } from "./src/push";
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
          <ImageBackground source={assetLoginHero} style={styles.loginHero} resizeMode="cover">
            <Pressable onPress={() => setLang(lang === "si" ? "en" : "si")} style={styles.langPill} accessibilityRole="button">
              <Text style={styles.langPillText}>{T.other}</Text>
            </Pressable>
            <Image source={assetLogo} style={styles.loginLogo} resizeMode="contain" accessibilityLabel="Sipsara Knowledge Hub" />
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

function Home({
  context,
  onLogout,
}: {
  context: Context;
  onLogout: () => void;
}) {
  const [locale, setLocale] = useState<"en" | "si">("en");
  const [summary, setSummary] = useState<any>(null);
  const [children, setChildren] = useState<Child[]>([]);
  const [selectedChild, setSelectedChild] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [section, setSection] = useState<MobileSection>("home");
  const isSi = locale === "si";
  const activeStudentId = context.studentId || selectedChild;
  const role = context.role
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());
  useEffect(() => {
    let live = true;
    setBusy(true);
    setError("");
    (async () => {
      try {
        if (activeStudentId) {
          const r = await api<any>(`/me/students/${activeStudentId}/summary`);
          if (live) setSummary(r.data);
        } else if (context.guardianId) {
          const r = await api<{ data: Child[] }>("/me/children");
          if (live) setChildren(r.data);
        }
      } catch (e) {
        if (live)
          setError(
            e instanceof ApiError ? e.code : "Unable to load your dashboard",
          );
      } finally {
        if (live) setBusy(false);
      }
    })();
    return () => {
      live = false;
    };
  }, [activeStudentId, context.guardianId]);
  async function showQr() {
    try {
      const r = await api<{ data: { qr: string } }>("/attendance/my-qr");
      setQr(r.data.qr);
    } catch (e) {
      setError(e instanceof ApiError ? e.code : "Unable to load QR");
    }
  }
  if (context.permissions.includes("attendance.scan"))
    return (
      <SafeAreaView style={styles.safeLight}>
        <StatusBar style="dark" />
        <ScrollView contentContainerStyle={styles.home}>
          <View style={styles.top}>
            <View>
              <Text style={styles.eyebrow}>SIPSARA KNOWLEDGE HUB</Text>
              <Text style={styles.homeTitle}>
                {isSi ? "පැමිණීම" : "Attendance"}
              </Text>
              <Text style={styles.muted}>{role}</Text>
            </View>
            <Pressable
              onPress={() => setLocale(isSi ? "en" : "si")}
              style={styles.lang}
            >
              <Text>{isSi ? "EN" : "සිං"}</Text>
            </Pressable>
          </View>
          <MobileScanner isSi={isSi} />
          <Pressable onPress={onLogout} style={styles.outline}>
            <Text style={styles.outlineText}>
              {isSi ? "ඉවත් වන්න" : "Sign out"}
            </Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    );
  const displayName =
    activeStudentId && summary?.student
      ? isSi
        ? summary.student.fullNameSi || summary.student.fullNameEn
        : summary.student.fullNameEn
      : "";
  return (
    <SafeAreaView style={styles.safeLight}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={styles.home}>
        <View style={styles.top}>
          <View>
            <Text style={styles.eyebrow}>SIPSARA KNOWLEDGE HUB</Text>
            <Text style={styles.homeTitle}>
              {isSi ? "ආයුබෝවන්" : "Welcome back"}
            </Text>
            <Text style={styles.muted}>{displayName || role}</Text>
          </View>
          <Pressable
            onPress={() => setLocale(isSi ? "en" : "si")}
            style={styles.lang}
          >
            <Text>{isSi ? "EN" : "සිං"}</Text>
          </Pressable>
        </View>
        <View style={styles.hero}>
          <Text style={styles.heroTitle}>
            {isSi ? "ඔබගේ ඉගෙනුම් ගමන" : "Your learning journey"}
          </Text>
          <Text style={styles.heroText}>
            {isSi
              ? "පන්ති, පැමිණීම සහ ප්‍රතිඵල එකම තැනකින්."
              : "Classes, attendance and progress in one place."}
          </Text>
        </View>
        {busy ? (
          <ActivityIndicator color={purple} style={{ margin: 28 }} />
        ) : error ? (
          <Text style={styles.errorLight}>{error}</Text>
        ) : activeStudentId && section !== "home" ? (
          <MobileDetail
            studentId={activeStudentId}
            section={section}
            isSi={isSi}
            onBack={() => setSection("home")}
          />
        ) : activeStudentId ? (
          <StudentView
            summary={summary}
            isSi={isSi}
            onQr={showQr}
            onOpen={setSection}
            onBack={
              context.guardianId
                ? () => {
                    setSelectedChild(null);
                    setSummary(null);
                  }
                : undefined
            }
          />
        ) : context.guardianId ? (
          <ParentView
            children={children}
            isSi={isSi}
            onSelect={(id) => setSelectedChild(id)}
          />
        ) : (
          <StaffView role={role} isSi={isSi} />
        )}
        {qr && (
          <View style={styles.qrBox}>
            <Pressable onPress={() => setQr(null)}>
              <Text style={styles.close}>×</Text>
            </Pressable>
            <QRCode value={qr} size={220} color={ink} backgroundColor="#fff" />
            <Text style={styles.muted}>
              {isSi
                ? "පැමිණීම සලකුණු කිරීමට මෙම QR පෙන්වන්න."
                : "Show this QR to mark attendance."}
            </Text>
          </View>
        )}
        <Pressable onPress={onLogout} style={styles.outline}>
          <Text style={styles.outlineText}>
            {isSi ? "ඉවත් වන්න" : "Sign out"}
          </Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}
/** Amounts arrive in cents. */
const rupees = (cents: number | null | undefined) =>
  `Rs. ${((cents ?? 0) / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;

function MobileScanner({ isSi }: { isSi: boolean }) {
  const [permission, requestPermission] = useCameraPermissions();
  const [sessions, setSessions] = useState<any[]>([]);
  const [sessionId, setSessionId] = useState("");
  const [direction, setDirection] = useState<"IN" | "OUT">("IN");
  const [manual, setManual] = useState("");
  const [last, setLast] = useState("");
  const [queued, setQueued] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const busy = useState({ current: false })[0];
  const lastCode = useState({ key: "", time: 0 })[0];
  useEffect(() => {
    api<{ data: any[] }>("/attendance/sessions/active")
      .then((r) => {
        setSessions(r.data);
        if (r.data[0]) setSessionId(r.data[0].id);
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    let live = true;
    async function sync() {
      if (!live) return;
      setSyncing(true);
      const result = await flushScans();
      if (live) {
        setQueued(result.pending);
        if (result.sent || result.failed)
          setLast(
            `Synced ${result.sent} queued scan(s)` +
              (result.failed ? `, ${result.failed} refused` : ""),
          );
      }
      if (live) setSyncing(false);
    }
    pendingScans().then((n) => live && setQueued(n));
    sync();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") sync();
    });
    return () => {
      live = false;
      sub.remove();
    };
  }, []);
  async function scan(raw: string) {
    const code = raw.trim();
    if (!code || !sessionId || busy.current) return;
    busy.current = true;
    const isQr = /^(D1|C1)\./.test(code);
    const body: QueuedScan = {
      sessionId,
      ...(isQr ? { qr: code } : { studentNo: code.toUpperCase() }),
      direction,
      idempotencyKey: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      deviceTime: new Date().toISOString(),
    };
    try {
      const r = await api<any>("/attendance/scan", {
        method: "POST",
        body: JSON.stringify(body),
      });
      setLast(`${r.data.studentName || r.data.studentNo}: ${r.data.status}`);
    } catch (e) {
      const offline = !(e instanceof ApiError) || e.status === 0;
      if (offline) {
        const count = await enqueueScan(body);
        setQueued(count);
        setLast(`Saved offline. ${count} scan(s) waiting to sync.`);
      } else setLast((e as ApiError).code);
    } finally {
      busy.current = false;
      setManual("");
    }
  }
  /** The camera reports a card many times a second while it is in view: one scan is enough. */
  function onCamera(data: string) {
    const key = `${sessionId}|${direction}|${data}`;
    const again = lastCode.key === key && Date.now() - lastCode.time < 5000;
    if (again) lastCode.time = Date.now();
    if (again || busy.current) return;
    lastCode.key = key;
    lastCode.time = Date.now();
    void scan(data);
  }
  if (!permission?.granted)
    return (
      <View style={styles.summary}>
        <Text style={styles.summaryTitle}>
          {isSi ? "පැමිණීම ස්කෑන් කරන්න" : "Scan attendance"}
        </Text>
        <Text style={styles.muted}>
          {isSi
            ? "සිසු QR කේත ස්කෑන් කිරීමට කැමරාව අවසර දෙන්න."
            : "Allow camera access to scan student QR codes."}
        </Text>
        <Pressable onPress={requestPermission} style={styles.primary}>
          <Text style={styles.primaryText}>
            {isSi ? "කැමරාව අවසර දෙන්න" : "Allow camera"}
          </Text>
        </Pressable>
      </View>
    );
  return (
    <View style={styles.summary}>
      <Text style={styles.summaryTitle}>
        {isSi ? "පැමිණීම ස්කෑන් කරන්න" : "Scan attendance"}
      </Text>
      <TextInput
        value={sessionId}
        onChangeText={setSessionId}
        placeholder="Session ID"
        style={styles.input}
      />
      <View style={styles.grid}>
        <Pressable
          onPress={() => setDirection("IN")}
          style={direction === "IN" ? styles.lang : styles.outline}
        >
          <Text>Check in</Text>
        </Pressable>
        <Pressable
          onPress={() => setDirection("OUT")}
          style={direction === "OUT" ? styles.lang : styles.outline}
        >
          <Text>Check out</Text>
        </Pressable>
      </View>
      <CameraView
        style={styles.qrBox}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
        onBarcodeScanned={({ data }) => onCamera(data)}
      />
      <TextInput
        autoCapitalize="characters"
        value={manual}
        onChangeText={setManual}
        placeholder="Or enter student ID"
        style={styles.input}
      />
      <Pressable onPress={() => scan(manual)} style={styles.primary}>
        <Text style={styles.primaryText}>Record attendance</Text>
      </Pressable>
      {last ? <Text style={styles.muted}>{last}</Text> : null}
      <Text style={styles.muted}>{sessions.length} active session(s)</Text>
      {queued > 0 && (
        <Pressable
          disabled={syncing}
          onPress={async () => {
            setSyncing(true);
            const result = await flushScans();
            setQueued(result.pending);
            setSyncing(false);
            setLast(
              result.sent
                ? `Synced ${result.sent} queued scan(s)`
                : `Unable to sync yet. ${result.pending} scan(s) remain queued.`,
            );
          }}
          style={styles.outline}
        >
          <Text style={styles.outlineText}>
            {syncing ? "Syncing…" : `Sync queued scans (${queued})`}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

function TodayList({ sessions, isSi }: { sessions: any[]; isSi: boolean }) {
  return (
    <View style={styles.summary}>
      <Text style={styles.summaryTitle}>
        {isSi ? "අද කාලසටහන" : "Today's timetable"}
      </Text>
      {sessions.length ? (
        sessions.map((s) => (
          <View key={s.id} style={styles.child}>
            <Text style={styles.muted}>
              {new Date(s.startsAt).toLocaleTimeString(
                isSi ? "si-LK" : "en-LK",
                { hour: "2-digit", minute: "2-digit" },
              )}
            </Text>
            <Text style={styles.childName}>
              {isSi ? s.class?.nameSi || s.class?.nameEn : s.class?.nameEn}
            </Text>
            <Text style={styles.muted}>
              {s.classroom?.name ||
                (s.status === "CANCELLED" ? "Cancelled" : "Class")}
            </Text>
          </View>
        ))
      ) : (
        <Text style={styles.muted}>
          {isSi ? "අද පන්ති නැත." : "No classes scheduled today."}
        </Text>
      )}
    </View>
  );
}
function StaffView({ role, isSi }: { role: string; isSi: boolean }) {
  const [sessions, setSessions] = useState<any[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    const from = new Date();
    const to = new Date(from.getTime() + 7 * 86400000);
    api<{ data: any[] }>(
      `/teachers/teaching?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`,
    )
      .then((r) => setSessions(r.data))
      .catch((e) =>
        setError(e instanceof ApiError ? e.code : "Unable to load timetable"),
      );
  }, []);
  return (
    <>
      <View style={styles.summary}>
        <Text style={styles.summaryTitle}>
          {isSi ? "ආයුබෝවන්" : "Welcome back"}
        </Text>
        <Text style={styles.summaryValue}>{role}</Text>
        <Text style={styles.muted}>
          {isSi
            ? "ඔබගේ කාර්යයන් සහ පන්ති මෙහි බලන්න."
            : "Your staff workspace is ready."}
        </Text>
      </View>
      <TodayList sessions={sessions} isSi={isSi} />
      {error ? <Text style={styles.errorLight}>{error}</Text> : null}
    </>
  );
}

function MobileDetail({
  studentId,
  section,
  isSi,
  onBack,
}: {
  studentId: string;
  section: Exclude<MobileSection, "home">;
  isSi: boolean;
  onBack: () => void;
}) {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    setData(null);
    setError("");
    const now = new Date();
    const to = new Date(now.getTime() + 14 * 86400000);
    const path =
      section === "timetable"
        ? `/students/${studentId}/timetable?from=${encodeURIComponent(now.toISOString())}&to=${encodeURIComponent(to.toISOString())}`
        : section === "assignments"
          ? `/me/assignments?studentId=${studentId}`
          : section === "exams"
            ? `/me/exams?studentId=${studentId}`
            : section === "payments"
              ? `/students/${studentId}/finance`
              : "/notifications?page=1&pageSize=20";
    api<any>(path)
      .then((r) => live && setData(r.data))
      .catch(
        (e) =>
          live &&
          setError(
            e instanceof ApiError ? e.code : "Unable to load this section",
          ),
      );
    return () => {
      live = false;
    };
  }, [studentId, section]);
  const title =
    section === "timetable"
      ? isSi
        ? "කාලසටහන"
        : "Timetable"
      : section === "assignments"
        ? isSi
          ? "පැවරුම්"
          : "Assignments"
        : section === "exams"
          ? isSi
            ? "විභාග"
            : "Exams"
          : section === "payments"
            ? isSi
              ? "ගාස්තු"
              : "Payments"
            : isSi
              ? "දැනුම්දීම්"
              : "Notifications";
  const rows = Array.isArray(data)
    ? data
    : section === "payments"
      ? (data?.invoices ?? [])
      : [];
  return (
    <View style={styles.summary}>
      <Pressable onPress={onBack} style={styles.back}>
        <Text style={styles.outlineText}>‹ {isSi ? "ආපසු" : "Back"}</Text>
      </Pressable>
      <Text style={styles.summaryTitle}>{title}</Text>
      {error ? (
        <Text style={styles.errorLight}>{error}</Text>
      ) : !data ? (
        <ActivityIndicator color={purple} style={{ margin: 24 }} />
      ) : !rows.length ? (
        <Text style={styles.muted}>
          {isSi ? "දත්ත නොමැත." : "Nothing to show yet."}
        </Text>
      ) : (
        rows.slice(0, 30).map((r: any, i: number) =>
          section === "assignments" ? (
            <AssignmentCard key={r.id ?? i} assignment={r} isSi={isSi} />
          ) : (
            <View key={r.id ?? i} style={styles.child}>
              <Text style={styles.childName}>
                {section === "timetable"
                  ? r.class?.nameEn
                  : section === "exams"
                    ? r.titleEn
                    : section === "payments"
                      ? r.number
                      : r.title}
              </Text>
              <Text style={styles.muted}>
                {section === "timetable"
                  ? new Date(r.startsAt).toLocaleString()
                  : section === "exams"
                    ? `${r.state} · ${r.totalMarks ?? ""} marks`
                    : section === "payments"
                      ? `${r.status} · ${rupees(r.total)}`
                      : r.body}
              </Text>
            </View>
          ),
        )
      )}
    </View>
  );
}

function AssignmentCard({
  assignment,
  isSi,
}: {
  assignment: any;
  isSi: boolean;
}) {
  const [text, setText] = useState(assignment.submission?.text ?? "");
  const [status, setStatus] = useState<string | null>(
    assignment.submission?.status ?? null,
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const submitted = ["SUBMITTED", "MARKED"].includes(status ?? "");
  async function save(submit: boolean) {
    setBusy(true);
    setMessage("");
    try {
      await api(`/assignments/${assignment.id}/submission`, {
        method: "PUT",
        body: JSON.stringify({ text: text || null }),
      });
      if (submit) {
        await api(`/assignments/${assignment.id}/submit`, { method: "POST" });
        setStatus("SUBMITTED");
      }
      setMessage(
        isSi
          ? submit
            ? "යොමු කරන ලදී."
            : "කෙටුම්පත සුරැකිණි."
          : submit
            ? "Submitted."
            : "Draft saved.",
      );
    } catch (e) {
      setMessage(e instanceof ApiError ? e.code : "Unable to save assignment");
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={styles.child}>
      <Text style={styles.childName}>
        {isSi ? assignment.titleSi || assignment.titleEn : assignment.titleEn}
      </Text>
      <Text style={styles.muted}>
        {assignment.dueAt
          ? `${isSi ? "අවසන් දිනය" : "Due"} ${new Date(assignment.dueAt).toLocaleDateString()}`
          : ""}
      </Text>
      {assignment.instructions ? (
        <Text style={styles.muted}>{assignment.instructions}</Text>
      ) : null}
      <TextInput
        editable={!submitted}
        multiline
        value={text}
        onChangeText={setText}
        placeholder={isSi ? "ඔබේ පිළිතුර ලියන්න" : "Write your answer"}
        placeholderTextColor="#9a8daf"
        style={styles.answerInput}
      />
      {message ? <Text style={styles.muted}>{message}</Text> : null}
      {submitted ? (
        <Text style={styles.successText}>
          {isSi ? "යොමු කර ඇත" : "Submitted"}
        </Text>
      ) : (
        <View style={styles.assignmentActions}>
          <Pressable
            disabled={busy}
            onPress={() => save(false)}
            style={styles.outlineSmall}
          >
            <Text style={styles.outlineText}>
              {busy ? "…" : isSi ? "සුරකින්න" : "Save draft"}
            </Text>
          </Pressable>
          <Pressable
            disabled={busy || !text.trim()}
            onPress={() => save(true)}
            style={styles.primarySmall}
          >
            <Text style={styles.primaryText}>
              {isSi ? "යොමු කරන්න" : "Submit"}
            </Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

function StudentView({
  summary,
  isSi,
  onQr,
  onOpen,
  onBack,
}: {
  summary: any;
  isSi: boolean;
  onQr: () => void;
  onOpen: (section: MobileSection) => void;
  onBack?: () => void;
}) {
  return (
    <>
      <View style={styles.summary}>
        <Text style={styles.summaryTitle}>
          {isSi ? "අද පන්ති" : "Today's classes"}
        </Text>
        <Text style={styles.summaryValue}>{summary?.today?.length ?? 0}</Text>
        <Text style={styles.muted}>
          {isSi
            ? `මාසයේ පැමිණීම ${summary?.month?.attended ?? 0}/${summary?.month?.total ?? 0}`
            : `Attendance this month: ${summary?.month?.attended ?? 0}/${summary?.month?.total ?? 0}`}
        </Text>
      </View>
      <TodayList sessions={summary?.today ?? []} isSi={isSi} />
      <View style={styles.grid}>
        <Tile label={isSi ? "කාලසටහන" : "Timetable"} />
        <Tile label={isSi ? "පැමිණීම" : "Attendance"} />
        <Tile label={isSi ? "විභාග" : "Exams"} />
        <Tile label={isSi ? "දැනුම්දීම්" : "Notifications"} />
      </View>
      <View style={styles.grid}>
        <Pressable onPress={() => onOpen("timetable")} style={styles.outline}>
          <Text style={styles.outlineText}>
            {isSi ? "කාලසටහන" : "Timetable"}
          </Text>
        </Pressable>
        <Pressable onPress={() => onOpen("assignments")} style={styles.outline}>
          <Text style={styles.outlineText}>
            {isSi ? "පැවරුම්" : "Assignments"}
          </Text>
        </Pressable>
        <Pressable onPress={() => onOpen("exams")} style={styles.outline}>
          <Text style={styles.outlineText}>{isSi ? "විභාග" : "Exams"}</Text>
        </Pressable>
        <Pressable onPress={() => onOpen("payments")} style={styles.outline}>
          <Text style={styles.outlineText}>{isSi ? "ගාස්තු" : "Payments"}</Text>
        </Pressable>
        <Pressable
          onPress={() => onOpen("notifications")}
          style={styles.outline}
        >
          <Text style={styles.outlineText}>
            {isSi ? "දැනුම්දීම්" : "Notifications"}
          </Text>
        </Pressable>
      </View>
      <Pressable onPress={onQr} style={styles.primary}>
        <Text style={styles.primaryText}>
          {isSi ? "මගේ QR කාඩ්පත" : "Show my attendance QR"}
        </Text>
      </Pressable>
      {onBack && (
        <Pressable onPress={onBack} style={styles.back}>
          <Text style={styles.outlineText}>
            {isSi ? "දරුවන් වෙත ආපසු" : "Back to children"}
          </Text>
        </Pressable>
      )}
    </>
  );
}
function ParentView({
  children,
  isSi,
  onSelect,
}: {
  children: Child[];
  isSi: boolean;
  onSelect: (id: string) => void;
}) {
  return (
    <>
      <View style={styles.summary}>
        <Text style={styles.summaryTitle}>
          {isSi ? "සම්බන්ධ දරුවන්" : "Linked children"}
        </Text>
        <Text style={styles.summaryValue}>{children.length}</Text>
        <Text style={styles.muted}>
          {isSi
            ? "දරුවෙකු තෝරා ඔහුගේ/ඇයගේ ප්‍රගතිය බලන්න."
            : "Select a child to view attendance and progress."}
        </Text>
      </View>
      {children.map((child) => (
        <Pressable
          key={child.id}
          onPress={() => onSelect(child.id)}
          style={styles.child}
        >
          <Text style={styles.childName}>
            {isSi ? child.fullNameSi || child.fullNameEn : child.fullNameEn}
          </Text>
          <Text style={styles.muted}>
            {child.studentNo || ""} · {child.grade?.nameEn || ""}
          </Text>
        </Pressable>
      ))}
    </>
  );
}
function Tile({ label }: { label: string }) {
  if (label === "Notifications" || label === "දැනුම්දීම්")
    return <NotificationsTile label={label} />;
  if (label === "Exams" || label === "විභාග") return <ExamsTile label={label} />;
  return (
    <View style={styles.tile}>
      <View style={styles.tileIcon} />
      <Text style={styles.tileText}>{label}</Text>
      <Text style={styles.tileHint}>Open</Text>
    </View>
  );
}
function ExamsTile({ label }: { label: string }) {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    api<{ data: any[] }>("/me/exams")
      .then((r) =>
        setCount(
          r.data.filter((e) => e.state === "OPEN" || e.state === "UPCOMING")
            .length,
        ),
      )
      .catch(() => setCount(null));
  }, []);
  return (
    <View style={styles.tile}>
      <View style={styles.tileIcon} />
      <Text style={styles.tileText}>{label}</Text>
      <Text style={styles.tileHint}>
        {count === null ? "Unavailable" : `${count} available`}
      </Text>
    </View>
  );
}
function NotificationsTile({ label }: { label: string }) {
  const [unread, setUnread] = useState<number | null>(null);
  useEffect(() => {
    refresh();
  }, []);
  async function refresh() {
    api<{ meta?: { unread?: number } }>(
      "/notifications?page=1&pageSize=1&unread=true",
    )
      .then((r) => setUnread(r.meta?.unread ?? 0))
      .catch(() => setUnread(null));
  }
  async function open() {
    try {
      const r = await api<{
        data: {
          id: string;
          title: string;
          body: string;
          readAt: string | null;
        }[];
      }>("/notifications?page=1&pageSize=10");
      const text = r.data.length
        ? r.data
            .slice(0, 4)
            .map((n) => `${n.readAt ? "" : "• "}${n.title}\n${n.body}`)
            .join("\n\n")
        : "No notifications";
      Alert.alert(label, text, [
        { text: "Close" },
        ...(unread
          ? [
              {
                text: "Mark all read",
                onPress: async () => {
                  await api("/notifications/read-all", { method: "POST" });
                  setUnread(0);
                },
              },
            ]
          : []),
      ]);
    } catch {
      Alert.alert(label, "Unable to load notifications");
    }
  }
  return (
    <Pressable onPress={open} style={styles.tile}>
      <View style={styles.tileIcon} />
      <Text style={styles.tileText}>{label}</Text>
      <Text style={styles.tileHint}>
        {unread === null
          ? "Unavailable"
          : unread
            ? `${unread} unread`
            : "All caught up"}
      </Text>
    </Pressable>
  );
}
export default function App() {
  const [context, setContext] = useState<Context | null>(null);
  const [checking, setChecking] = useState(true);
  useEffect(() => {
    getTokens().then(async (t) => {
      if (t.accessToken) {
        try {
          const r = await api<{ data: Context }>("/auth/me");
          setContext(r.data);
        } catch {
          await clearTokens();
        }
      }
      setChecking(false);
    });
  }, []);
  useEffect(() => {
    if (context) registerPushDevice().catch(() => {});
  }, [context]);
  if (checking)
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={purple} />
      </View>
    );
  return context ? (
    <Home
      context={context}
      onLogout={async () => {
        // Stop this phone's notifications and end the session; signing out works without a connection too.
        await unregisterPushDevice().catch(() => {});
        await api("/auth/logout", { method: "POST" }).catch(() => {});
        await clearTokens();
        setContext(null);
      }}
    />
  ) : (
    <Login onDone={setContext} />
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
