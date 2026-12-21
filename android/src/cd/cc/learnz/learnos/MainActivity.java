package cd.cc.learnz.learnos;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.Settings;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * LearnOS Native Android Shell wrapping https://learnz.cc.cd with:
 * - Zero browser chrome, persistent login cookies, hardware acceleration
 * - Dynamic status bar & navigation bar theme synchronization (all 8 Light/Dark palettes)
 * - Native file chooser (course schedule screenshot upload) & .ics download support
 * - Native WakeLock during Pomodoro focus
 * - Seamless JS <-> Native handoff to FloatingFocusService (background floating clock + lockscreen notification)
 */
public final class MainActivity extends Activity implements FocusSessionState.Listener {

    public static final String EXTRA_OPEN_FOCUS = "learnos_open_focus";
    private static final String APP_ORIGIN = "https://learnz.cc.cd";
    private static final String APP_HOST = "learnz.cc.cd";
    private String appVersion = "";
    private static final int REQ_FILE_CHOOSER = 3001;
    private static final int REQ_POST_NOTIFICATIONS = 3002;

    private FrameLayout rootLayout;
    private WebView webView;
    private LinearLayout splashOverlay;
    private LinearLayout errorOverlay;
    private TextView errorMessageView;

    private ValueCallback<Uri[]> filePathCallback;
    private long lastBackPressMs = 0L;
    private boolean pageLoadedOnce = false;
    private boolean pendingOpenFocus = false;
    private boolean mainFrameHadError = false;
    private volatile boolean updateDownloading = false;
    private File pendingInstallApkFile = null;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        final boolean systemNight = (getResources().getConfiguration().uiMode
                & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;

        rootLayout = new FrameLayout(this);
        rootLayout.setBackgroundColor(systemNight ? 0xFF0B0D13 : 0xFFEEF1F6);

        // 1. Sleek Native Launch Splash Overlay (added first so it is safe even if WebView init fails)
        splashOverlay = buildSplashOverlay(systemNight);

        // 2. Clean Native Offline / Retry Overlay
        errorOverlay = buildErrorOverlay(systemNight);
        errorOverlay.setVisibility(View.GONE);

        // 3. Hardware-Accelerated Fullscreen WebView (guarded against OEM WebView crashes)
        try {
            webView = new WebView(this);
            webView.setBackgroundColor(systemNight ? 0xFF0B0D13 : 0xFFEEF1F6);
            webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
            configureWebView(webView);
            rootLayout.addView(webView, new FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT
            ));
        } catch (Throwable t) {
            webView = null;
        }

        rootLayout.addView(splashOverlay, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT
        ));
        rootLayout.addView(errorOverlay, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT
        ));

        setContentView(rootLayout);

        // Apply system bar styling AFTER setContentView & DecorView attachment (prevents Android 11-15 InsetsController crash)
        rootLayout.post(() -> applySystemBars(systemNight ? "#0B0D13" : "#EEF1F6", systemNight));

        FocusSessionState.addListener(this);

        if (getIntent() != null && getIntent().getBooleanExtra(EXTRA_OPEN_FOCUS, false)) {
            pendingOpenFocus = true;
        }

        if (webView == null) {
            showOfflineError("当前设备系统 WebView 组件不可用，请在应用商店更新 Android System WebView 后重试");
            return;
        }

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            mainFrameHadError = false;
            webView.loadUrl(APP_ORIGIN);
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView(WebView wv) {
        try {
            appVersion = getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (PackageManager.NameNotFoundException ignored) {}
        WebSettings settings = wv.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        }
        String defaultUa = settings.getUserAgentString();
        settings.setUserAgentString(defaultUa + " LearnOSAndroid/" + appVersion);

        try {
            CookieManager cm = CookieManager.getInstance();
            cm.setAcceptCookie(true);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                cm.setAcceptThirdPartyCookies(wv, true);
            }
        } catch (Throwable ignored) {}

        wv.addJavascriptInterface(new AndroidJsBridge(), "LearnOSAndroid");

        wv.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return false;
                String scheme = uri.getScheme();
                String host = uri.getHost();
                if (("https".equalsIgnoreCase(scheme) || "http".equalsIgnoreCase(scheme))
                        && host != null
                        && (host.equalsIgnoreCase(APP_HOST) || host.endsWith("." + APP_HOST))) {
                    return false;
                }
                // Open external URLs (or mailto/tel) cleanly in Android system chooser
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {}
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (mainFrameHadError) {
                    return;
                }
                pageLoadedOnce = true;
                errorOverlay.setVisibility(View.GONE);
                fadeOutSplash();
                if (pendingOpenFocus) {
                    pendingOpenFocus = false;
                    dispatchCommandToWeb("open_focus");
                }
            }

            @Override
            public void onReceivedError(
                    WebView view, WebResourceRequest request, WebResourceError error
            ) {
                super.onReceivedError(view, request, error);
                if (request != null && request.isForMainFrame()) {
                    mainFrameHadError = true;
                    CharSequence desc = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && error != null
                            ? error.getDescription()
                            : "无法连接到云端服务器";
                    showOfflineError("网络连接中断（" + desc + "）");
                }
            }
        });

        wv.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                if (newProgress >= 85 && splashOverlay.getVisibility() == View.VISIBLE) {
                    fadeOutSplash();
                }
            }

            @Override
            public boolean onShowFileChooser(
                    WebView webView,
                    ValueCallback<Uri[]> callback,
                    FileChooserParams fileChooserParams
            ) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                try {
                    Intent chooser = fileChooserParams.createIntent();
                    startActivityForResult(chooser, REQ_FILE_CHOOSER);
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    Toast.makeText(MainActivity.this, "无法打开系统文件选择器", Toast.LENGTH_SHORT).show();
                    return false;
                }
            }
        });

        wv.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(
                    String url, String userAgent, String contentDisposition,
                    String mimeType, long contentLength
            ) {
                try {
                    DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
                    req.setMimeType(mimeType);
                    String cookies = CookieManager.getInstance().getCookie(url);
                    if (cookies != null) req.addRequestHeader("cookie", cookies);
                    req.addRequestHeader("User-Agent", userAgent);
                    String filename = URLUtil.guessFileName(url, contentDisposition, mimeType);
                    req.setTitle(filename);
                    req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                    req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, filename);
                    DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                    if (dm != null) {
                        dm.enqueue(req);
                        Toast.makeText(MainActivity.this, "已开始下载：" + filename, Toast.LENGTH_SHORT).show();
                    }
                } catch (Exception e) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                    } catch (Exception ignored) {}
                }
            }
        });
    }

    private LinearLayout buildSplashOverlay(boolean dark) {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(dark ? 0xFF0B0D13 : 0xFFEEF1F6);

        TextView title = new TextView(this);
        title.setText("LearnOS");
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 26f);
        title.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        title.setTextColor(dark ? 0xFFF8FAFC : 0xFF0F172A);
        box.addView(title, wrapCenter());

        TextView sub = new TextView(this);
        sub.setText("Personal Study OS · 正在同步云端排期");
        sub.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f);
        sub.setTextColor(dark ? 0xFF94A3B8 : 0xFF64748B);
        LinearLayout.LayoutParams subLp = wrapCenter();
        subLp.topMargin = dp(8);
        box.addView(sub, subLp);

        ProgressBar bar = new ProgressBar(this, null, android.R.attr.progressBarStyleSmall);
        LinearLayout.LayoutParams barLp = wrapCenter();
        barLp.topMargin = dp(20);
        box.addView(bar, barLp);

        return box;
    }

    private LinearLayout buildErrorOverlay(boolean dark) {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setPadding(dp(28), dp(28), dp(28), dp(28));
        box.setBackgroundColor(dark ? 0xFF0B0D13 : 0xFFEEF1F6);

        TextView heading = new TextView(this);
        heading.setText("暂时连不上云端");
        heading.setTextSize(TypedValue.COMPLEX_UNIT_SP, 19f);
        heading.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        heading.setTextColor(dark ? 0xFFF8FAFC : 0xFF0F172A);
        box.addView(heading, wrapCenter());

        errorMessageView = new TextView(this);
        errorMessageView.setText("请检查手机网络后重试");
        errorMessageView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f);
        errorMessageView.setGravity(Gravity.CENTER);
        errorMessageView.setTextColor(dark ? 0xFF94A3B8 : 0xFF64748B);
        LinearLayout.LayoutParams msgLp = wrapCenter();
        msgLp.topMargin = dp(10);
        box.addView(errorMessageView, msgLp);

        TextView retryBtn = new TextView(this);
        retryBtn.setText("重新加载 LearnOS");
        retryBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f);
        retryBtn.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        retryBtn.setTextColor(0xFFFFFFFF);
        retryBtn.setPadding(dp(24), dp(12), dp(24), dp(12));
        GradientDrawable btnBg = new GradientDrawable();
        btnBg.setColor(0xFF2659D9);
        btnBg.setCornerRadius(dp(22));
        retryBtn.setBackground(btnBg);
        retryBtn.setOnClickListener(v -> {
            if (webView == null) {
                recreate();
                return;
            }
            mainFrameHadError = false;
            errorOverlay.setVisibility(View.GONE);
            splashOverlay.setAlpha(1f);
            splashOverlay.setVisibility(View.VISIBLE);
            if (pageLoadedOnce) {
                webView.reload();
            } else {
                webView.loadUrl(APP_ORIGIN);
            }
        });
        LinearLayout.LayoutParams btnLp = wrapCenter();
        btnLp.topMargin = dp(22);
        box.addView(retryBtn, btnLp);

        return box;
    }

    private void fadeOutSplash() {
        if (splashOverlay.getVisibility() != View.VISIBLE) return;
        splashOverlay.animate()
                .alpha(0f)
                .setDuration(240L)
                .withEndAction(() -> splashOverlay.setVisibility(View.GONE))
                .start();
    }

    private void showOfflineError(String msg) {
        splashOverlay.setVisibility(View.GONE);
        if (errorMessageView != null) errorMessageView.setText(msg);
        errorOverlay.setVisibility(View.VISIBLE);
    }

    private LinearLayout.LayoutParams wrapCenter() {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
        lp.gravity = Gravity.CENTER_HORIZONTAL;
        return lp;
    }

    private int dp(float val) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP, val, getResources().getDisplayMetrics()
        ));
    }

    @SuppressWarnings("deprecation")
    private void applySystemBars(String hexColor, boolean isDark) {
        try {
            int color = FocusSessionState.parseSafeColor(hexColor, isDark ? 0xFF0B0D13 : 0xFFEEF1F6);
            Window window = getWindow();
            if (window == null) return;
            window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
            window.setStatusBarColor(color);
            window.setNavigationBarColor(color);

            if (rootLayout != null) {
                rootLayout.setBackgroundColor(color);
            }
            if (webView != null) {
                webView.setBackgroundColor(color);
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                WindowInsetsController controller = window.getInsetsController();
                if (controller != null) {
                    int lightFlags = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                            | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                    controller.setSystemBarsAppearance(isDark ? 0 : lightFlags, lightFlags);
                }
            } else {
                View decor = window.getDecorView();
                if (decor != null) {
                    int flags = decor.getSystemUiVisibility();
                    if (isDark) {
                        flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                            flags &= ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                        }
                    } else {
                        flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                            flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                        }
                    }
                    decor.setSystemUiVisibility(flags);
                }
            }
        } catch (Throwable ignored) {
            // Never crash on OEM-specific system bar quirks
        }
    }

    private void dispatchCommandToWeb(String cmd) {
        if (webView == null) return;
        String safe = "open_focus".equals(cmd)
                ? "open_focus"
                : "strict_changed".equals(cmd)
                    ? "strict_changed"
                    : "toggle";
        String js = "window.__learnosAndroidCommand && window.__learnosAndroidCommand('" + safe + "');";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    private void dispatchStateSyncToWeb(FocusSessionState.Snapshot snap) {
        if (webView == null || !snap.isActive()) return;
        String status = snap.isRunning() ? "running" : "paused";
        int rem = snap.getLiveRemainingSeconds();
        long endAt = snap.isRunning() ? snap.targetEndAt : 0L;
        String js = "window.__learnosAndroidSync && window.__learnosAndroidSync('"
                + status + "', " + rem + ", " + endAt + ", " + snap.startedAt + ");";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    private void dispatchUpdateProgressToWeb(String stage, int percent, String message) {
        if (webView == null) return;
        String safeMsg = message == null
                ? ""
                : message.replace("\\", "\\\\").replace("'", "\\'").replace("\n", " ");
        String js = "window.__learnosAndroidUpdateProgress && window.__learnosAndroidUpdateProgress('"
                + stage + "', " + percent + ", '" + safeMsg + "');";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    private boolean canRequestPackageInstallsSafe() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return true;
        try {
            return getPackageManager().canRequestPackageInstalls();
        } catch (Throwable ignored) {
            return true;
        }
    }

    private void launchApkInstaller(File apkFile) {
        if (apkFile == null || !apkFile.exists()) {
            dispatchUpdateProgressToWeb("error", 0, "安装包文件不存在，请重试下载");
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !canRequestPackageInstallsSafe()) {
            pendingInstallApkFile = apkFile;
            dispatchUpdateProgressToWeb(
                    "permission_required",
                    100,
                    "请在系统页面允许「LearnOS」安装应用，返回后将自动继续更新"
            );
            try {
                Intent perm = new Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getPackageName())
                );
                startActivity(perm);
            } catch (Exception e) {
                dispatchUpdateProgressToWeb("error", 0, "请先在手机设置中允许 LearnOS 安装未知应用");
            }
            return;
        }
        pendingInstallApkFile = null;
        dispatchUpdateProgressToWeb("installing", 100, "下载完成，正在打开安卓系统安装器...");
        try {
            Uri contentUri = ApkFileProvider.getUriForApkFile(apkFile);
            Intent installIntent = new Intent(Intent.ACTION_VIEW);
            installIntent.setDataAndType(contentUri, ApkFileProvider.APK_MIME);
            installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(installIntent);
        } catch (Throwable t) {
            dispatchUpdateProgressToWeb("error", 0, "拉起系统安装器失败，请通过手机浏览器下载安装");
        }
    }

    private void startInAppApkUpdate(String rawApkUrl, String versionName) {
        if (updateDownloading) return;
        String resolvedUrl = rawApkUrl == null ? "" : rawApkUrl.trim();
        if (resolvedUrl.startsWith("/")) {
            resolvedUrl = APP_ORIGIN + resolvedUrl;
        }
        Uri parsed = Uri.parse(resolvedUrl);
        if (parsed == null || !"https".equalsIgnoreCase(parsed.getScheme())
                || !APP_HOST.equalsIgnoreCase(parsed.getHost())
                || parsed.getPath() == null || !parsed.getPath().endsWith(".apk")) {
            dispatchUpdateProgressToWeb("error", 0, "更新地址校验未通过");
            return;
        }

        final String downloadUrl = resolvedUrl;
        final String safeVer = (versionName == null ? "latest" : versionName).replaceAll("[^0-9A-Za-z._-]", "");
        updateDownloading = true;
        dispatchUpdateProgressToWeb("downloading", 3, "正在连接云端下载 v" + safeVer + "...");

        new Thread(() -> {
            HttpURLConnection conn = null;
            File updatesDir = ApkFileProvider.getUpdatesDir(MainActivity.this);
            File tmpFile = new File(updatesDir, "LearnOS-v" + safeVer + ".tmp");
            File finalFile = new File(updatesDir, "LearnOS-v" + safeVer + ".apk");
            try {
                // Clean old cached updates
                File[] oldFiles = updatesDir.listFiles();
                if (oldFiles != null) {
                    for (File f : oldFiles) {
                        if (!f.equals(tmpFile) && !f.equals(finalFile)) {
                            //noinspection ResultOfMethodCallIgnored
                            f.delete();
                        }
                    }
                }
                URL url = new URL(downloadUrl);
                conn = (HttpURLConnection) url.openConnection();
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(30000);
                conn.setInstanceFollowRedirects(true);
                conn.connect();

                int code = conn.getResponseCode();
                if (code < 200 || code >= 300) {
                    throw new IllegalStateException("HTTP " + code);
                }

                long total = conn.getContentLengthLong();
                try (InputStream in = conn.getInputStream();
                     FileOutputStream out = new FileOutputStream(tmpFile)) {
                    byte[] buf = new byte[16384];
                    long readSum = 0;
                    int lastPct = 3;
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        out.write(buf, 0, n);
                        readSum += n;
                        if (total > 0) {
                            int pct = (int) Math.min(99, Math.max(5, (readSum * 100L) / total));
                            if (pct >= lastPct + 4) {
                                lastPct = pct;
                                dispatchUpdateProgressToWeb("downloading", pct, "正在下载新版安装包 " + pct + "%...");
                            }
                        }
                    }
                    out.flush();
                }

                if (finalFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    finalFile.delete();
                }
                if (!tmpFile.renameTo(finalFile)) {
                    throw new IllegalStateException("保存安装包失败");
                }

                runOnUiThread(() -> launchApkInstaller(finalFile));
            } catch (Throwable t) {
                if (tmpFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    tmpFile.delete();
                }
                dispatchUpdateProgressToWeb("error", 0, "下载失败（" + t.getMessage() + "），请稍后重试");
            } finally {
                if (conn != null) conn.disconnect();
                updateDownloading = false;
            }
        }, "learnos-apk-updater").start();
    }

    // ==================== Activity Lifecycle & Native Service Handoff ====================

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (intent != null && intent.getBooleanExtra(EXTRA_OPEN_FOCUS, false)) {
            if (pageLoadedOnce) {
                dispatchCommandToWeb("open_focus");
            } else {
                pendingOpenFocus = true;
            }
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
        FocusSessionState.setAppInForeground(true);
        if (FocusSessionState.consumePendingToggleSyncToWeb()) {
            dispatchStateSyncToWeb(FocusSessionState.get());
        }
        if (pendingInstallApkFile != null && pendingInstallApkFile.exists() && canRequestPackageInstallsSafe()) {
            File toInstall = pendingInstallApkFile;
            pendingInstallApkFile = null;
            launchApkInstaller(toInstall);
        }
        FloatingFocusService.syncService(this);
    }

    @Override
    protected void onPause() {
        try {
            CookieManager.getInstance().flush();
        } catch (Throwable ignored) {}
        FocusSessionState.setAppInForeground(false);
        if (FocusSessionState.get().isActive()) {
            FloatingFocusService.syncService(this);
        }
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) webView.saveState(outState);
    }

    @Override
    protected void onDestroy() {
        FocusSessionState.removeListener(this);
        if (webView != null) {
            webView.removeJavascriptInterface("LearnOSAndroid");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        long now = System.currentTimeMillis();
        if (now - lastBackPressMs < 1800L) {
            // Move to background nicely if focus timer is active so floating companion pops out!
            if (FocusSessionState.get().isActive()) {
                moveTaskToBack(true);
            } else {
                super.onBackPressed();
            }
        } else {
            lastBackPressMs = now;
            Toast.makeText(
                    this,
                    FocusSessionState.get().isActive()
                            ? "再按一次切至后台并开启悬浮专注小窗"
                            : "再按一次退出 LearnOS",
                    Toast.LENGTH_SHORT
            ).show();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_FILE_CHOOSER) {
            if (filePathCallback == null) return;
            Uri[] results = null;
            if (resultCode == RESULT_OK && data != null) {
                String dataStr = data.getDataString();
                if (dataStr != null) {
                    results = new Uri[]{Uri.parse(dataStr)};
                } else if (data.getClipData() != null) {
                    int count = data.getClipData().getItemCount();
                    results = new Uri[count];
                    for (int i = 0; i < count; i++) {
                        results[i] = data.getClipData().getItemAt(i).getUri();
                    }
                }
            }
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
        }
    }

    @Override
    public void onFocusStateChanged(FocusSessionState.Snapshot snapshot) {
        runOnUiThread(() -> FloatingFocusService.syncService(this));
    }

    @Override
    public void onAppForegroundChanged(boolean inForeground) {
        // Handled by FloatingFocusService
    }

    @Override
    public void onNativeCommand(String command) {
        if ("toggle".equals(command) && FocusSessionState.isAppInForeground()) {
            FocusSessionState.consumePendingToggleSyncToWeb();
            dispatchStateSyncToWeb(FocusSessionState.get());
        } else if ("open_focus".equals(command) || "strict_changed".equals(command)) {
            dispatchCommandToWeb(command);
        }
    }

    // ==================== WebView JavaScript Bridge (window.LearnOSAndroid) ====================

    private final class AndroidJsBridge {

        @JavascriptInterface
        public String getAppVersion() {
            return appVersion;
        }

        @JavascriptInterface
        public void setSystemBars(String bgHex, boolean isDark) {
            runOnUiThread(() -> applySystemBars(bgHex, isDark));
        }

        @JavascriptInterface
        public void syncFocusState(String payloadJson) {
            FocusSessionState.updateFromJson(payloadJson);
        }

        @JavascriptInterface
        public boolean hasOverlayPermission() {
            return Build.VERSION.SDK_INT < Build.VERSION_CODES.M
                    || Settings.canDrawOverlays(MainActivity.this);
        }

        @JavascriptInterface
        public void requestOverlayPermission() {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(MainActivity.this)) {
                    Toast.makeText(
                            MainActivity.this,
                            "请开启「显示在其他应用上层」，退到桌面即可弹出悬浮番茄小窗",
                            Toast.LENGTH_LONG
                    ).show();
                    try {
                        Intent intent = new Intent(
                                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                                Uri.parse("package:" + getPackageName())
                        );
                        startActivity(intent);
                    } catch (Exception e) {
                        try {
                            startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION));
                        } catch (Exception ignored) {}
                    }
                }
                // Also request Android 13+ notification permission so lockscreen countdown displays cleanly
                requestNotificationPermission();
            });
        }

        @JavascriptInterface
        public boolean hasNotificationPermission() {
            if (Build.VERSION.SDK_INT < 33) return true;
            return checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                    == PackageManager.PERMISSION_GRANTED;
        }

        @JavascriptInterface
        public void requestNotificationPermission() {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= 33
                        && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                        != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(
                            new String[]{Manifest.permission.POST_NOTIFICATIONS},
                            REQ_POST_NOTIFICATIONS
                    );
                }
            });
        }

        @JavascriptInterface
        public void setKeepScreenOn(boolean enabled) {
            runOnUiThread(() -> {
                Window w = getWindow();
                if (w == null) return;
                if (enabled) {
                    w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    w.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            });
        }

        @JavascriptInterface
        public boolean canInstallPackages() {
            return canRequestPackageInstallsSafe();
        }

        @JavascriptInterface
        public boolean downloadAndInstallUpdate(String apkUrl, String versionName) {
            runOnUiThread(() -> startInAppApkUpdate(apkUrl, versionName));
            return true;
        }

        @JavascriptInterface
        public void openExternalUrl(String url) {
            runOnUiThread(() -> {
                if (url == null || url.trim().isEmpty()) return;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url.trim())));
                } catch (Exception ignored) {}
            });
        }

        // ==================== Strict Focus Mode & App Whitelist Bridge ====================

        @JavascriptInterface
        public boolean hasUsageStatsPermission() {
            return StrictFocusPrefs.hasUsageStatsPermission(MainActivity.this);
        }

        @JavascriptInterface
        public void requestUsageStatsPermission() {
            runOnUiThread(() -> {
                Toast.makeText(
                        MainActivity.this,
                        "请在列表中找到「LearnOS」并开启使用情况访问权限",
                        Toast.LENGTH_LONG
                ).show();
                try {
                    Intent intent = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
                    intent.setData(Uri.parse("package:" + getPackageName()));
                    startActivity(intent);
                } catch (Exception e) {
                    try {
                        startActivity(new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS));
                    } catch (Exception ignored) {}
                }
            });
        }

        @JavascriptInterface
        public boolean isStrictModeEnabled() {
            return StrictFocusPrefs.isEnabled(MainActivity.this);
        }

        @JavascriptInterface
        public boolean isStrictFocusReleased(long startedAt) {
            return StrictFocusPrefs.isRoundReleased(MainActivity.this, startedAt);
        }

        @JavascriptInterface
        public void setStrictModeEnabled(boolean enabled) {
            StrictFocusPrefs.setEnabled(MainActivity.this, enabled);
            runOnUiThread(() -> FloatingFocusService.syncService(MainActivity.this));
        }

        @JavascriptInterface
        public String getStrictWhitelistJson() {
            return StrictFocusPrefs.getWhitelistJson(MainActivity.this);
        }

        @JavascriptInterface
        public void setStrictWhitelistJson(String jsonArray) {
            StrictFocusPrefs.setWhitelistFromJson(MainActivity.this, jsonArray);
            runOnUiThread(() -> FloatingFocusService.syncService(MainActivity.this));
        }

        @JavascriptInterface
        public String getInstalledAppsJson() {
            return StrictFocusPrefs.getInstalledLaunchableAppsJson(MainActivity.this);
        }
    }
}
