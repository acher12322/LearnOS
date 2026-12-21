package cd.cc.learnz.learnos;

import android.graphics.Color;

import org.json.JSONObject;

import java.util.Locale;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * Shared thread-safe Pomodoro focus session store synced between WebView JS bridge,
 * MainActivity lifecycle, and FloatingFocusService (overlay bubble + ongoing notification).
 */
public final class FocusSessionState {

    public interface Listener {
        void onFocusStateChanged(Snapshot snapshot);
        void onAppForegroundChanged(boolean inForeground);
        void onNativeCommand(String command);
    }

    public static final class Snapshot {
        public final String status;       // "idle" | "running" | "paused"
        public final String phase;        // "focus" | "short_break" | "long_break"
        public final int remainingSeconds;
        public final int durationSeconds;
        public final long targetEndAt;    // epoch ms when running, 0 otherwise
        public final long startedAt;      // stable across pause, resume and time extensions
        public final String taskTitle;
        public final int accentColor;
        public final boolean isDark;

        public Snapshot(
                String status,
                String phase,
                int remainingSeconds,
                int durationSeconds,
                long targetEndAt,
                long startedAt,
                String taskTitle,
                int accentColor,
                boolean isDark
        ) {
            this.status = status;
            this.phase = phase;
            this.remainingSeconds = Math.max(0, remainingSeconds);
            this.durationSeconds = Math.max(1, durationSeconds);
            this.targetEndAt = targetEndAt;
            this.startedAt = startedAt;
            this.taskTitle = taskTitle != null ? taskTitle : "";
            this.accentColor = accentColor;
            this.isDark = isDark;
        }

        public static Snapshot idle() {
            return new Snapshot("idle", "focus", 1500, 1500, 0L, 0L, "", 0xFF2563EB, false);
        }

        public boolean isActive() {
            return "running".equals(status) || "paused".equals(status);
        }

        public boolean isRunning() {
            return "running".equals(status);
        }

        public boolean isBreak() {
            return !"focus".equals(phase);
        }

        public int getLiveRemainingSeconds() {
            if ("running".equals(status) && targetEndAt > 0L) {
                long diffMs = targetEndAt - System.currentTimeMillis();
                if (diffMs <= 0L) return 0;
                return (int) Math.ceil(diffMs / 1000.0);
            }
            return Math.max(0, remainingSeconds);
        }

        public int getProgressPercent() {
            int rem = getLiveRemainingSeconds();
            int elapsed = Math.max(0, durationSeconds - rem);
            return Math.min(100, Math.max(0, (int) Math.round((elapsed * 100.0) / durationSeconds)));
        }

        public String getPhaseLabel() {
            if ("paused".equals(status)) return "已暂停";
            if ("short_break".equals(phase)) return "短休中";
            if ("long_break".equals(phase)) return "长休中";
            return "深度专注中";
        }

        public static String formatCountdown(int totalSeconds) {
            int clamped = Math.max(0, totalSeconds);
            int mins = clamped / 60;
            int secs = clamped % 60;
            return String.format(Locale.US, "%02d:%02d", mins, secs);
        }

        public Snapshot toggledLocally() {
            long now = System.currentTimeMillis();
            if ("running".equals(status)) {
                int rem = getLiveRemainingSeconds();
                return new Snapshot("paused", phase, rem, durationSeconds, 0L, startedAt, taskTitle, accentColor, isDark);
            } else if ("paused".equals(status)) {
                long nextEnd = now + (long) remainingSeconds * 1000L;
                return new Snapshot("running", phase, remainingSeconds, durationSeconds, nextEnd, startedAt, taskTitle, accentColor, isDark);
            }
            return this;
        }
    }

    private static volatile Snapshot current = Snapshot.idle();
    private static volatile boolean appInForeground = true;
    private static volatile boolean overlayDismissedForSession = false;
    private static volatile boolean pendingToggleSyncToWeb = false;
    private static final CopyOnWriteArrayList<Listener> listeners = new CopyOnWriteArrayList<>();

    private FocusSessionState() {}

    public static Snapshot get() {
        return current;
    }

    public static boolean isAppInForeground() {
        return appInForeground;
    }

    public static boolean isOverlayDismissedForSession() {
        return overlayDismissedForSession;
    }

    public static void dismissOverlayForSession() {
        overlayDismissedForSession = true;
    }

    public static void resetOverlayDismissal() {
        overlayDismissedForSession = false;
    }

    public static boolean consumePendingToggleSyncToWeb() {
        boolean val = pendingToggleSyncToWeb;
        pendingToggleSyncToWeb = false;
        return val;
    }

    public static void addListener(Listener l) {
        listeners.addIfAbsent(l);
    }

    public static void removeListener(Listener l) {
        listeners.remove(l);
    }

    public static void setAppInForeground(boolean fg) {
        appInForeground = fg;
        if (fg) {
            overlayDismissedForSession = false;
        }
        for (Listener l : listeners) {
            l.onAppForegroundChanged(fg);
        }
    }

    public static void updateFromJson(String json) {
        if (json == null || json.isEmpty()) return;
        try {
            JSONObject obj = new JSONObject(json);
            String status = obj.optString("status", "idle");
            String phase = obj.optString("phase", "focus");
            int rem = obj.optInt("remainingSeconds", 1500);
            int dur = obj.optInt("durationSeconds", 1500);
            long target = obj.isNull("targetEndAt") ? 0L : obj.optLong("targetEndAt", 0L);
            String title = obj.optString("taskTitle", "");
            String accentStr = obj.optString("accentHex", "#2563EB");
            boolean isDark = obj.optBoolean("isDark", false);

            int accent = parseSafeColor(accentStr, isDark ? 0xFF5EEAD4 : 0xFF2563EB);
            Snapshot prev = current;
            // Older web clients do not send startedAt. Keep the same round on
            // pause/resume, but never carry an exemption across idle or break.
            long startedAt = obj.optLong("startedAt", 0L);
            if (startedAt <= 0 && ("running".equals(status) || "paused".equals(status))) {
                startedAt = prev.isActive() && phase.equals(prev.phase)
                        ? prev.startedAt : System.currentTimeMillis();
            }
            Snapshot next = new Snapshot(status, phase, rem, dur, target, startedAt, title, accent, isDark);
            current = next;

            // If a brand new running session started, re-enable floating bubble
            if (!prev.isActive() && next.isActive()) {
                overlayDismissedForSession = false;
            }
            for (Listener l : listeners) {
                l.onFocusStateChanged(next);
            }
        } catch (Exception ignored) {
            // Ignore malformed JSON payloads
        }
    }

    public static void toggleFromNativeControl() {
        Snapshot prev = current;
        if (!prev.isActive()) return;
        Snapshot next = prev.toggledLocally();
        current = next;
        pendingToggleSyncToWeb = true;
        for (Listener l : listeners) {
            l.onFocusStateChanged(next);
            l.onNativeCommand("toggle");
        }
    }

    public static void requestOpenFocusInWeb() {
        for (Listener l : listeners) {
            l.onNativeCommand("open_focus");
        }
    }

    public static void notifyStrictModeChanged() {
        for (Listener l : listeners) {
            l.onNativeCommand("strict_changed");
        }
    }

    public static int parseSafeColor(String hex, int fallback) {
        if (hex == null) return fallback;
        String trimmed = hex.trim();
        if (!trimmed.startsWith("#")) return fallback;
        try {
            return Color.parseColor(trimmed);
        } catch (Exception e) {
            return fallback;
        }
    }
}
