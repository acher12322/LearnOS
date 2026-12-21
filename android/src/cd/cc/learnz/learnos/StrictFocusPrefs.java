package cd.cc.learnz.learnos;

import android.app.AppOpsManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.os.Build;
import android.os.Process;
import android.provider.Settings;
import android.view.inputmethod.InputMethodInfo;
import android.view.inputmethod.InputMethodManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Persists Strict Focus Mode settings & user-approved study app whitelist in SharedPreferences,
 * checks Usage Stats permission, resolves safe system packages (Phone/Dialer/Launcher/IME/SystemUI),
 * and enumerates installed launcher apps for the web whitelist picker.
 */
public final class StrictFocusPrefs {

    private static final String PREFS_NAME = "learnos_strict_focus_v1";
    private static final String KEY_ENABLED = "strict_enabled";
    private static final String KEY_RELEASED_ROUND = "strict_released_started_at";
    private static final String KEY_WHITELIST = "whitelist_packages";

    private StrictFocusPrefs() {}

    public static boolean isEnabled(Context context) {
        SharedPreferences sp = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        return sp.getBoolean(KEY_ENABLED, false);
    }

    public static void setEnabled(Context context, boolean enabled) {
        SharedPreferences sp = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        sp.edit().putBoolean(KEY_ENABLED, enabled).remove(KEY_RELEASED_ROUND).apply();
    }

    public static void releaseRound(Context context, long startedAt) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
                .putLong(KEY_RELEASED_ROUND, startedAt).apply();
    }

    public static boolean isRoundReleased(Context context, long startedAt) {
        return startedAt > 0L && context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .getLong(KEY_RELEASED_ROUND, 0L) == startedAt;
    }

    public static Set<String> getWhitelist(Context context) {
        SharedPreferences sp = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        Set<String> stored = sp.getStringSet(KEY_WHITELIST, null);
        if (stored == null) return new HashSet<>();
        return new HashSet<>(stored);
    }

    public static void setWhitelistFromJson(Context context, String jsonArrayStr) {
        Set<String> next = new HashSet<>();
        if (jsonArrayStr != null && !jsonArrayStr.trim().isEmpty()) {
            try {
                JSONArray arr = new JSONArray(jsonArrayStr);
                for (int i = 0; i < arr.length(); i++) {
                    String pkg = arr.optString(i, "").trim();
                    if (!pkg.isEmpty()) next.add(pkg);
                }
            } catch (Exception ignored) {}
        }
        SharedPreferences sp = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        sp.edit().putStringSet(KEY_WHITELIST, next).apply();
    }

    public static String getWhitelistJson(Context context) {
        JSONArray arr = new JSONArray();
        List<String> sorted = new ArrayList<>(getWhitelist(context));
        Collections.sort(sorted);
        for (String pkg : sorted) {
            arr.put(pkg);
        }
        return arr.toString();
    }

    @SuppressWarnings("deprecation")
    public static boolean hasUsageStatsPermission(Context context) {
        try {
            AppOpsManager appOps = (AppOpsManager) context.getSystemService(Context.APP_OPS_SERVICE);
            if (appOps == null) return false;
            int mode;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                mode = appOps.unsafeCheckOpNoThrow(
                        AppOpsManager.OPSTR_GET_USAGE_STATS,
                        Process.myUid(),
                        context.getPackageName()
                );
            } else {
                mode = appOps.checkOpNoThrow(
                        AppOpsManager.OPSTR_GET_USAGE_STATS,
                        Process.myUid(),
                        context.getPackageName()
                );
            }
            return mode == AppOpsManager.MODE_ALLOWED;
        } catch (Throwable ignored) {
            return false;
        }
    }

    public static boolean hasOverlayPermission(Context context) {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(context);
    }

    /**
     * Collects always-safe system packages that must NEVER be blocked (LearnOS itself,
     * emergency/phone dialer, home screen launcher, system UI, permission dialogs, input methods).
     */
    public static Set<String> resolveSystemExemptPackages(Context context) {
        Set<String> exempt = new HashSet<>();
        exempt.add(context.getPackageName());
        exempt.add("android");
        exempt.add("com.android.systemui");
        exempt.add("com.android.phone");
        exempt.add("com.android.server.telecom");
        exempt.add("com.android.incallui");
        exempt.add("com.android.dialer");
        exempt.add("com.android.emergency");
        exempt.add("com.android.packageinstaller");
        exempt.add("com.google.android.packageinstaller");
        exempt.add("com.android.permissioncontroller");
        exempt.add("com.google.android.permissioncontroller");
        exempt.add("com.miui.securitycenter");
        exempt.add("com.huawei.systemmanager");
        exempt.add("com.hihonor.systemmanager");
        exempt.add("com.coloros.safecenter");
        exempt.add("com.oplus.safecenter");
        exempt.add("com.iqoo.secure");
        exempt.add("com.vivo.permissionmanager");

        PackageManager pm = context.getPackageManager();
        if (pm != null) {
            // Home Launchers (allows switching cleanly between LearnOS and whitelisted study apps)
            try {
                Intent home = new Intent(Intent.ACTION_MAIN);
                home.addCategory(Intent.CATEGORY_HOME);
                List<ResolveInfo> homes = pm.queryIntentActivities(home, PackageManager.MATCH_DEFAULT_ONLY);
                if (homes != null) {
                    for (ResolveInfo ri : homes) {
                        if (ri.activityInfo != null && ri.activityInfo.packageName != null) {
                            exempt.add(ri.activityInfo.packageName);
                        }
                    }
                }
            } catch (Throwable ignored) {}

            // Phone / Dialer handlers (never block urgent calls)
            try {
                Intent dial = new Intent(Intent.ACTION_DIAL);
                List<ResolveInfo> dialers = pm.queryIntentActivities(dial, 0);
                if (dialers != null) {
                    for (ResolveInfo ri : dialers) {
                        if (ri.activityInfo != null && ri.activityInfo.packageName != null) {
                            exempt.add(ri.activityInfo.packageName);
                        }
                    }
                }
            } catch (Throwable ignored) {}
        }

        // Enabled Keyboards / IMEs
        try {
            InputMethodManager imm = (InputMethodManager) context.getSystemService(Context.INPUT_METHOD_SERVICE);
            if (imm != null) {
                List<InputMethodInfo> imes = imm.getEnabledInputMethodList();
                if (imes != null) {
                    for (InputMethodInfo info : imes) {
                        if (info.getPackageName() != null) exempt.add(info.getPackageName());
                    }
                }
            }
        } catch (Throwable ignored) {}

        return exempt;
    }

    public static String resolveAppLabel(Context context, String packageName) {
        if (packageName == null || packageName.isEmpty()) return "其他应用";
        try {
            PackageManager pm = context.getPackageManager();
            ApplicationInfo info = pm.getApplicationInfo(packageName, 0);
            CharSequence label = pm.getApplicationLabel(info);
            if (label != null && label.length() > 0) {
                return label.toString();
            }
        } catch (Throwable ignored) {}
        return packageName;
    }

    /**
     * Lists all user-launchable installed apps on this Android device (excluding LearnOS and
     * home launchers) as a JSON array: [{ packageName, label, isSystem }].
     */
    public static String getInstalledLaunchableAppsJson(Context context) {
        PackageManager pm = context.getPackageManager();
        if (pm == null) return "[]";

        Set<String> hidden = new HashSet<>();
        hidden.add(context.getPackageName());
        try {
            Intent home = new Intent(Intent.ACTION_MAIN);
            home.addCategory(Intent.CATEGORY_HOME);
            List<ResolveInfo> homes = pm.queryIntentActivities(home, PackageManager.MATCH_DEFAULT_ONLY);
            if (homes != null) {
                for (ResolveInfo ri : homes) {
                    if (ri.activityInfo != null && ri.activityInfo.packageName != null) {
                        hidden.add(ri.activityInfo.packageName);
                    }
                }
            }
        } catch (Throwable ignored) {}

        Map<String, JSONObject> byPkg = new HashMap<>();
        try {
            Intent main = new Intent(Intent.ACTION_MAIN);
            main.addCategory(Intent.CATEGORY_LAUNCHER);
            List<ResolveInfo> apps = pm.queryIntentActivities(main, 0);
            if (apps != null) {
                for (ResolveInfo ri : apps) {
                    if (ri.activityInfo == null || ri.activityInfo.packageName == null) continue;
                    String pkg = ri.activityInfo.packageName;
                    if (hidden.contains(pkg) || byPkg.containsKey(pkg)) continue;

                    CharSequence rawLabel = ri.loadLabel(pm);
                    String label = (rawLabel != null && rawLabel.length() > 0) ? rawLabel.toString().trim() : pkg;
                    boolean isSystem = (ri.activityInfo.applicationInfo.flags & ApplicationInfo.FLAG_SYSTEM) != 0;

                    JSONObject item = new JSONObject();
                    item.put("packageName", pkg);
                    item.put("label", label);
                    item.put("isSystem", isSystem);
                    byPkg.put(pkg, item);
                }
            }
        } catch (Throwable ignored) {}

        List<JSONObject> sorted = new ArrayList<>(byPkg.values());
        Collections.sort(sorted, (a, b) -> {
            boolean sysA = a.optBoolean("isSystem", false);
            boolean sysB = b.optBoolean("isSystem", false);
            if (sysA != sysB) return sysA ? 1 : -1; // User-installed apps first!
            return a.optString("label", "").compareToIgnoreCase(b.optString("label", ""));
        });

        JSONArray arr = new JSONArray();
        for (JSONObject item : sorted) {
            arr.put(item);
        }
        return arr.toString();
    }
}
