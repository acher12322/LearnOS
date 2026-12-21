package cd.cc.learnz.learnos;

import android.animation.ValueAnimator;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStats;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.DisplayMetrics;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.view.animation.DecelerateInterpolator;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.util.List;
import java.util.Set;

/**
 * Native Android Foreground Service powering:
 * 1. Ongoing lockscreen & status-bar Pomodoro countdown notification (works on all Android phones)
 * 2. QQ-Music-style draggable floating mini-clock companion pill when the user leaves LearnOS
 *    while a focus session is active (requires SYSTEM_ALERT_WINDOW permission).
 */
public final class FloatingFocusService extends Service implements FocusSessionState.Listener {

    public static final String ACTION_SYNC = "cd.cc.learnz.learnos.ACTION_SYNC";
    public static final String ACTION_TOGGLE = "cd.cc.learnz.learnos.ACTION_TOGGLE";
    public static final String ACTION_STOP = "cd.cc.learnz.learnos.ACTION_STOP";

    private static final String CHANNEL_TIMER = "learnos_focus_timer_v1";
    private static final String CHANNEL_DONE = "learnos_focus_done_v1";
    private static final int NOTIF_ID_ONGOING = 4021;
    private static final int NOTIF_ID_DONE = 4022;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private WindowManager windowManager;
    private NotificationManager notificationManager;

    private View overlayRoot;
    private GradientDrawable overlayBg;
    private MiniCrabIconView crabView;
    private TextView timeText;
    private TextView subtitleText;
    private TextView toggleBtn;
    private GradientDrawable toggleBg;
    private TextView closeBtn;
    private View progressTrack;
    private View progressFill;
    private GradientDrawable progressFillBg;
    private WindowManager.LayoutParams overlayParams;

    // Strict Focus Mode full-screen shield & foreground app monitor
    private UsageStatsManager usageStatsManager;
    private Set<String> systemExemptPackages;
    private String lastKnownForegroundPkg = null;
    private long lastEventCursorMs = 0L;
    private View strictShieldRoot;
    private MiniCrabIconView shieldCrabView;
    private TextView shieldBlockedLabel;
    private TextView shieldTimeText;
    private TextView shieldTaskText;
    private TextView shieldReturnBtn;
    private GradientDrawable shieldReturnBg;
    private TextView shieldEscapeBtn;
    private View shieldCard;
    private GradientDrawable shieldCardBg;
    private long escapeConfirmArmedUntilMs = 0L;
    private long shieldGraceUntilMs = 0L;
    private String currentBlockedPkg = null;

    private boolean foregroundStarted = false;
    private boolean notifiedCompletionForTarget = false;
    private long lastTargetEndAt = 0L;

    private final Runnable strictMonitorRunnable = new Runnable() {
        @Override
        public void run() {
            FocusSessionState.Snapshot snap = FocusSessionState.get();
            if (strictPolicy(snap) != StrictFocusPolicy.GUARDING) {
                removeStrictShield();
                return;
            }
            if (System.currentTimeMillis() < shieldGraceUntilMs) {
                handler.postDelayed(this, 350L);
                return;
            }
            String fgPkg = detectForegroundPackage();
            if (fgPkg != null && isPackageBlocked(fgPkg)) {
                showOrUpdateStrictShield(snap, fgPkg);
                removeOverlay();
            } else {
                removeStrictShield();
                syncOverlayVisibilityAndContent(snap);
            }
            handler.postDelayed(this, 500L);
        }
    };

    private final Runnable tickRunnable = new Runnable() {
        @Override
        public void run() {
            FocusSessionState.Snapshot snap = FocusSessionState.get();
            if (!snap.isActive()) {
                stopSelfCleanly();
                return;
            }
            int liveRem = snap.getLiveRemainingSeconds();
            if (snap.isRunning() && snap.targetEndAt > 0L && liveRem <= 0) {
                if (!notifiedCompletionForTarget || lastTargetEndAt != snap.targetEndAt) {
                    notifiedCompletionForTarget = true;
                    lastTargetEndAt = snap.targetEndAt;
                    postCompletionNotification(snap);
                }
                stopSelfCleanly();
                return;
            }
            updateNotification(snap);
            if (strictShieldRoot != null && currentBlockedPkg != null) {
                bindStrictShieldContent(snap, currentBlockedPkg);
            } else {
                syncOverlayVisibilityAndContent(snap);
            }
            if (snap.isRunning()) {
                handler.postDelayed(this, 1000L);
            }
        }
    };

    public static void syncService(Context context) {
        FocusSessionState.Snapshot snap = FocusSessionState.get();
        if (!snap.isActive()) {
            Intent stop = new Intent(context, FloatingFocusService.class);
            stop.setAction(ACTION_STOP);
            try {
                context.stopService(stop);
            } catch (Exception ignored) {}
            return;
        }
        Intent intent = new Intent(context, FloatingFocusService.class);
        intent.setAction(ACTION_SYNC);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent);
            } else {
                context.startService(intent);
            }
        } catch (Exception ignored) {
            // Gracefully ignore background start restrictions on strict OEMs
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        windowManager = (WindowManager) getSystemService(WINDOW_SERVICE);
        notificationManager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        usageStatsManager = (UsageStatsManager) getSystemService(USAGE_STATS_SERVICE);
        systemExemptPackages = StrictFocusPrefs.resolveSystemExemptPackages(this);
        createNotificationChannels();
        FocusSessionState.addListener(this);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_SYNC;

        if (ACTION_STOP.equals(action)) {
            stopSelfCleanly();
            return START_NOT_STICKY;
        }
        if (ACTION_TOGGLE.equals(action)) {
            FocusSessionState.toggleFromNativeControl();
        }

        FocusSessionState.Snapshot snap = FocusSessionState.get();
        if (!snap.isActive()) {
            stopSelfCleanly();
            return START_NOT_STICKY;
        }

        if (snap.targetEndAt != lastTargetEndAt) {
            notifiedCompletionForTarget = false;
        }

        ensureForeground(snap);
        syncOverlayVisibilityAndContent(snap);
        rescheduleTick(snap);
        rescheduleStrictMonitor(snap);
        return START_STICKY;
    }

    @Override
    public void onFocusStateChanged(FocusSessionState.Snapshot snapshot) {
        handler.post(() -> {
            if (!snapshot.isActive()) {
                stopSelfCleanly();
                return;
            }
            if (snapshot.targetEndAt != lastTargetEndAt) {
                notifiedCompletionForTarget = false;
            }
            ensureForeground(snapshot);
            updateNotification(snapshot);
            syncOverlayVisibilityAndContent(snapshot);
            rescheduleTick(snapshot);
            rescheduleStrictMonitor(snapshot);
        });
    }

    @Override
    public void onAppForegroundChanged(boolean inForeground) {
        handler.post(() -> {
            if (inForeground) {
                lastKnownForegroundPkg = getPackageName();
                lastEventCursorMs = System.currentTimeMillis();
                shieldGraceUntilMs = 0L;
                removeStrictShield();
            }
            FocusSessionState.Snapshot snap = FocusSessionState.get();
            if (!snap.isActive()) {
                stopSelfCleanly();
                return;
            }
            syncOverlayVisibilityAndContent(snap);
            rescheduleStrictMonitor(snap);
        });
    }

    @Override
    public void onNativeCommand(String command) {
        // Handled by MainActivity WebView
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacks(tickRunnable);
        handler.removeCallbacks(strictMonitorRunnable);
        FocusSessionState.removeListener(this);
        removeStrictShield();
        removeOverlay();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void rescheduleTick(FocusSessionState.Snapshot snap) {
        handler.removeCallbacks(tickRunnable);
        if (snap.isRunning()) {
            handler.postDelayed(tickRunnable, 1000L);
        }
    }

    private void stopSelfCleanly() {
        handler.removeCallbacks(tickRunnable);
        handler.removeCallbacks(strictMonitorRunnable);
        removeStrictShield();
        removeOverlay();
        if (foregroundStarted) {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    stopForeground(STOP_FOREGROUND_REMOVE);
                } else {
                    stopForeground(true);
                }
            } catch (Exception ignored) {}
            foregroundStarted = false;
        }
        stopSelf();
    }

    private void createNotificationChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || notificationManager == null) return;

        NotificationChannel ongoing = new NotificationChannel(
                CHANNEL_TIMER,
                "番茄专注实时倒计时",
                NotificationManager.IMPORTANCE_LOW
        );
        ongoing.setDescription("专注期间在状态栏与锁屏显示实时倒计时");
        ongoing.setShowBadge(false);
        ongoing.enableVibration(false);
        ongoing.setSound(null, null);
        notificationManager.createNotificationChannel(ongoing);

        NotificationChannel done = new NotificationChannel(
                CHANNEL_DONE,
                "专注完成提醒",
                NotificationManager.IMPORTANCE_DEFAULT
        );
        done.setDescription("本轮番茄专注结束时的轻柔提醒");
        notificationManager.createNotificationChannel(done);
    }

    private void ensureForeground(FocusSessionState.Snapshot snap) {
        Notification notification = buildOngoingNotification(snap);
        try {
            if (!foregroundStarted) {
                if (Build.VERSION.SDK_INT >= 34) {
                    startForeground(
                            NOTIF_ID_ONGOING,
                            notification,
                            ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
                    );
                } else {
                    startForeground(NOTIF_ID_ONGOING, notification);
                }
                foregroundStarted = true;
            } else if (notificationManager != null) {
                notificationManager.notify(NOTIF_ID_ONGOING, notification);
            }
        } catch (Exception ignored) {}
    }

    private void updateNotification(FocusSessionState.Snapshot snap) {
        if (notificationManager == null || !foregroundStarted) return;
        try {
            notificationManager.notify(NOTIF_ID_ONGOING, buildOngoingNotification(snap));
        } catch (Exception ignored) {}
    }

    private Notification buildOngoingNotification(FocusSessionState.Snapshot snap) {
        int rem = snap.getLiveRemainingSeconds();
        String countdown = FocusSessionState.Snapshot.formatCountdown(rem);
        String title = countdown + " · " + snap.getPhaseLabel();
        String subtitle = !snap.taskTitle.isEmpty()
                ? snap.taskTitle
                : (snap.isBreak() ? "放松呼吸，休息片刻" : "点击返回 LearnOS 番茄钟");

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        openIntent.putExtra(MainActivity.EXTRA_OPEN_FOCUS, true);
        PendingIntent contentPi = PendingIntent.getActivity(
                this, 100, openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent toggleIntent = new Intent(this, FloatingFocusService.class);
        toggleIntent.setAction(ACTION_TOGGLE);
        PendingIntent togglePi = PendingIntent.getService(
                this, 101, toggleIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent closeIntent = new Intent(this, FloatingFocusService.class);
        closeIntent.setAction(ACTION_STOP);
        PendingIntent closePi = PendingIntent.getService(
                this, 102, closeIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_TIMER)
                : new Notification.Builder(this);

        StrictFocusPolicy policy = strictPolicy(snap);

        builder.setSmallIcon(R.drawable.ic_stat_focus)
                .setContentTitle(title + policy.label)
                .setContentText(subtitle)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setShowWhen(false)
                .setColor(snap.accentColor)
                .setProgress(100, snap.getProgressPercent(), false)
                .setContentIntent(contentPi)
                .addAction(new Notification.Action.Builder(
                        null, snap.isRunning() ? "暂停" : "继续", togglePi
                ).build());

        if (policy != StrictFocusPolicy.GUARDING && policy != StrictFocusPolicy.READY) {
            builder.addAction(new Notification.Action.Builder(
                    null, "隐藏", closePi
            ).build());
        }

        // The public lock-screen variant contains no task title or controls.
        Notification.Builder redacted = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_TIMER) : new Notification.Builder(this);
        builder.setVisibility(Notification.VISIBILITY_PRIVATE)
                .setPublicVersion(redacted.setSmallIcon(R.drawable.ic_stat_focus)
                        .setContentTitle(title + policy.label).setShowWhen(false)
                        .setOngoing(true).build());
        return builder.build();
    }

    private void postCompletionNotification(FocusSessionState.Snapshot snap) {
        if (notificationManager == null) return;
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        openIntent.putExtra(MainActivity.EXTRA_OPEN_FOCUS, true);
        PendingIntent contentPi = PendingIntent.getActivity(
                this, 109, openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_DONE)
                : new Notification.Builder(this);

        String title = snap.isBreak() ? "休息结束，准备继续学习" : "本轮番茄专注完成 ✨";
        String body = !snap.taskTitle.isEmpty()
                ? "已完成「" + snap.taskTitle + "」本轮专注，点击回 LearnOS 记录时长"
                : "点击回到 LearnOS 验收任务或开启 5 分钟休息";

        builder.setSmallIcon(R.drawable.ic_stat_focus)
                .setContentTitle(title)
                .setContentText(body)
                .setAutoCancel(true)
                .setColor(snap.accentColor)
                .setContentIntent(contentPi);

        try {
            notificationManager.notify(NOTIF_ID_DONE, builder.build());
        } catch (Exception ignored) {}
    }

    // ==================== Floating Mini-Clock Companion Pill (QQ-Music Style) ====================

    private void syncOverlayVisibilityAndContent(FocusSessionState.Snapshot snap) {
        boolean shouldShow = snap.isActive()
                && !FocusSessionState.isAppInForeground()
                && !FocusSessionState.isOverlayDismissedForSession()
                && canDrawOverlays();

        if (!shouldShow) {
            removeOverlay();
            return;
        }
        if (overlayRoot == null) {
            createAndAttachOverlay(snap);
        }
        bindOverlayContent(snap);
    }

    private boolean canDrawOverlays() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(this);
    }

    private int dp(float val) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP, val, getResources().getDisplayMetrics()
        ));
    }

    private void createAndAttachOverlay(FocusSessionState.Snapshot snap) {
        if (windowManager == null) return;

        FrameLayout outer = new FrameLayout(this);
        overlayBg = new GradientDrawable();
        overlayBg.setCornerRadius(dp(24));
        outer.setBackground(overlayBg);
        outer.setElevation(dp(12));
        outer.setClipToOutline(true);

        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);

        // Main horizontal content row
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(dp(10), dp(8), dp(8), dp(7));

        // 1. Pixel Mini-Crab Avatar Badge
        crabView = new MiniCrabIconView(this);
        LinearLayout.LayoutParams crabLp = new LinearLayout.LayoutParams(dp(28), dp(28));
        crabLp.rightMargin = dp(8);
        row.addView(crabView, crabLp);

        // 2. Crisp Tabular Countdown + 1-line Task Label
        LinearLayout textCol = new LinearLayout(this);
        textCol.setOrientation(LinearLayout.VERTICAL);
        textCol.setGravity(Gravity.CENTER_VERTICAL);

        timeText = new TextView(this);
        timeText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15.5f);
        timeText.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        timeText.setFontFeatureSettings("tnum");
        timeText.setIncludeFontPadding(false);

        subtitleText = new TextView(this);
        subtitleText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10.5f);
        subtitleText.setSingleLine(true);
        subtitleText.setEllipsize(TextUtils.TruncateAt.END);
        subtitleText.setMaxWidth(dp(116));
        subtitleText.setIncludeFontPadding(false);
        LinearLayout.LayoutParams subLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
        subLp.topMargin = dp(2);

        textCol.addView(timeText);
        textCol.addView(subtitleText, subLp);
        LinearLayout.LayoutParams textLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
        textLp.rightMargin = dp(8);
        row.addView(textCol, textLp);

        // 3. One-Tap Circular Pause / Resume Button
        toggleBtn = new TextView(this);
        toggleBtn.setGravity(Gravity.CENTER);
        toggleBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f);
        toggleBg = new GradientDrawable();
        toggleBg.setShape(GradientDrawable.OVAL);
        toggleBtn.setBackground(toggleBg);
        toggleBtn.setOnClickListener(v -> FocusSessionState.toggleFromNativeControl());
        LinearLayout.LayoutParams toggleLp = new LinearLayout.LayoutParams(dp(30), dp(30));
        toggleLp.rightMargin = dp(4);
        row.addView(toggleBtn, toggleLp);

        // 4. Subtle Dismiss Icon Button (hides bubble while notification keeps ticking)
        closeBtn = new TextView(this);
        closeBtn.setGravity(Gravity.CENTER);
        closeBtn.setText("×");
        closeBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f);
        closeBtn.setOnClickListener(v -> {
            FocusSessionState.dismissOverlayForSession();
            removeOverlay();
        });
        row.addView(closeBtn, new LinearLayout.LayoutParams(dp(24), dp(28)));

        col.addView(row);

        // 5. Hairline Progress Strip at Bottom Edge
        FrameLayout trackWrap = new FrameLayout(this);
        trackWrap.setPadding(dp(12), 0, dp(12), dp(5));

        progressTrack = new View(this);
        GradientDrawable trackBg = new GradientDrawable();
        trackBg.setCornerRadius(dp(2));
        trackBg.setColor(0x2294A3B8);
        progressTrack.setBackground(trackBg);
        trackWrap.addView(progressTrack, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, dp(2.5f)
        ));

        progressFill = new View(this);
        progressFillBg = new GradientDrawable();
        progressFillBg.setCornerRadius(dp(2));
        progressFill.setBackground(progressFillBg);
        trackWrap.addView(progressFill, new FrameLayout.LayoutParams(dp(24), dp(2.5f)));

        col.addView(trackWrap);
        outer.addView(col);

        int windowType = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                : WindowManager.LayoutParams.TYPE_PHONE;

        overlayParams = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.WRAP_CONTENT,
                windowType,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                PixelFormat.TRANSLUCENT
        );
        overlayParams.gravity = Gravity.TOP | Gravity.START;
        overlayParams.x = dp(14);
        overlayParams.y = dp(92);

        attachDragAndTapListener(outer);

        try {
            windowManager.addView(outer, overlayParams);
            overlayRoot = outer;
        } catch (Exception ignored) {
            overlayRoot = null;
        }
    }

    private void attachDragAndTapListener(View target) {
        target.setOnTouchListener(new View.OnTouchListener() {
            private int startX, startY;
            private float downRawX, downRawY;
            private boolean dragged;

            @Override
            public boolean onTouch(View v, MotionEvent event) {
                if (overlayParams == null || windowManager == null) return false;
                switch (event.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        startX = overlayParams.x;
                        startY = overlayParams.y;
                        downRawX = event.getRawX();
                        downRawY = event.getRawY();
                        dragged = false;
                        return true;
                    case MotionEvent.ACTION_MOVE:
                        float dx = event.getRawX() - downRawX;
                        float dy = event.getRawY() - downRawY;
                        if (Math.hypot(dx, dy) > dp(6)) {
                            dragged = true;
                        }
                        if (dragged) {
                            DisplayMetrics dm = getResources().getDisplayMetrics();
                            int maxX = Math.max(0, dm.widthPixels - v.getWidth());
                            int maxY = Math.max(0, dm.heightPixels - v.getHeight() - dp(36));
                            overlayParams.x = Math.max(0, Math.min(maxX, Math.round(startX + dx)));
                            overlayParams.y = Math.max(dp(28), Math.min(maxY, Math.round(startY + dy)));
                            try {
                                windowManager.updateViewLayout(v, overlayParams);
                            } catch (Exception ignored) {}
                        }
                        return true;
                    case MotionEvent.ACTION_UP:
                    case MotionEvent.ACTION_CANCEL:
                        if (!dragged) {
                            openMainAppToFocus();
                        } else {
                            snapOverlayToNearestEdge(v);
                        }
                        return true;
                    default:
                        return false;
                }
            }
        });
    }

    private void snapOverlayToNearestEdge(View v) {
        if (overlayParams == null || windowManager == null) return;
        DisplayMetrics dm = getResources().getDisplayMetrics();
        int margin = dp(10);
        int curX = overlayParams.x;
        int centerX = curX + v.getWidth() / 2;
        int targetX = centerX < dm.widthPixels / 2
                ? margin
                : Math.max(margin, dm.widthPixels - v.getWidth() - margin);

        ValueAnimator anim = ValueAnimator.ofInt(curX, targetX);
        anim.setDuration(220L);
        anim.setInterpolator(new DecelerateInterpolator());
        anim.addUpdateListener(a -> {
            if (overlayRoot == null || overlayParams == null || windowManager == null) return;
            overlayParams.x = (Integer) a.getAnimatedValue();
            try {
                windowManager.updateViewLayout(overlayRoot, overlayParams);
            } catch (Exception ignored) {}
        });
        anim.start();
    }

    private void openMainAppToFocus() {
        Intent open = new Intent(this, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        open.putExtra(MainActivity.EXTRA_OPEN_FOCUS, true);
        startActivity(open);
    }

    private void bindOverlayContent(FocusSessionState.Snapshot snap) {
        if (overlayRoot == null) return;

        int accent = snap.isBreak() ? 0xFF10B981 : snap.accentColor;
        boolean dark = snap.isDark;

        if (dark) {
            overlayBg.setColor(0xEE0D121E);
            overlayBg.setStroke(dp(1), withAlpha(accent, 0x77));
            timeText.setTextColor(0xFFF8FAFC);
            subtitleText.setTextColor(0xFF94A3B8);
            toggleBg.setColor(0x26FFFFFF);
            toggleBtn.setTextColor(0xFFFFFFFF);
            closeBtn.setTextColor(0x9994A3B8);
        } else {
            overlayBg.setColor(0xF5FFFFFF);
            overlayBg.setStroke(dp(1), withAlpha(accent, 0x66));
            timeText.setTextColor(0xFF0F172A);
            subtitleText.setTextColor(0xFF64748B);
            toggleBg.setColor(withAlpha(accent, 0x20));
            toggleBtn.setTextColor(accent);
            closeBtn.setTextColor(0xFF94A3B8);
        }

        crabView.updateStyle(snap.isBreak(), snap.isRunning(), accent, dark);
        timeText.setText(FocusSessionState.Snapshot.formatCountdown(snap.getLiveRemainingSeconds()));

        String sub = !snap.taskTitle.isEmpty() ? snap.taskTitle : snap.getPhaseLabel();
        subtitleText.setText(sub);
        toggleBtn.setText(snap.isRunning() ? "❚❚" : "▶");

        progressFillBg.setColor(accent);
        int pct = snap.getProgressPercent();
        progressTrack.post(() -> {
            if (progressTrack == null || progressFill == null) return;
            int totalW = progressTrack.getWidth();
            if (totalW <= 0) totalW = dp(170);
            int fillW = Math.max(dp(6), Math.round(totalW * (pct / 100f)));
            FrameLayout.LayoutParams lp = (FrameLayout.LayoutParams) progressFill.getLayoutParams();
            if (lp.width != fillW) {
                lp.width = fillW;
                progressFill.setLayoutParams(lp);
            }
        });
    }

    private void removeOverlay() {
        if (overlayRoot != null && windowManager != null) {
            try {
                windowManager.removeView(overlayRoot);
            } catch (Exception ignored) {}
            overlayRoot = null;
        }
    }

    // ==================== Strict Focus Mode: Foreground Monitor & Full-Screen Lock Shield ====================

    private StrictFocusPolicy strictPolicy(FocusSessionState.Snapshot snap) {
        boolean focus = snap.isRunning() && !snap.isBreak() && snap.getLiveRemainingSeconds() > 0;
        boolean enabled = focus && StrictFocusPrefs.isEnabled(this);
        return StrictFocusPolicy.evaluate(focus, enabled,
                enabled && StrictFocusPrefs.isRoundReleased(this, snap.startedAt),
                enabled && StrictFocusPrefs.hasUsageStatsPermission(this),
                enabled && canDrawOverlays(), FocusSessionState.isAppInForeground());
    }

    private void rescheduleStrictMonitor(FocusSessionState.Snapshot snap) {
        handler.removeCallbacks(strictMonitorRunnable);
        if (strictPolicy(snap) == StrictFocusPolicy.GUARDING) {
            handler.post(strictMonitorRunnable);
        } else {
            removeStrictShield();
        }
    }

    @SuppressWarnings("deprecation")
    private String detectForegroundPackage() {
        if (usageStatsManager == null) return lastKnownForegroundPkg;
        long now = System.currentTimeMillis();
        long start = lastEventCursorMs > 0L
                ? Math.max(now - 60_000L, lastEventCursorMs)
                : now - 15_000L;
        try {
            UsageEvents events = usageStatsManager.queryEvents(start, now);
            if (events != null) {
                UsageEvents.Event ev = new UsageEvents.Event();
                while (events.hasNextEvent()) {
                    events.getNextEvent(ev);
                    // MOVE_TO_FOREGROUND (1) equals ACTIVITY_RESUMED (1) across API 24-35
                    if (ev.getEventType() == UsageEvents.Event.MOVE_TO_FOREGROUND
                            && ev.getTimeStamp() > lastEventCursorMs) {
                        String pkg = ev.getPackageName();
                        if (pkg != null && !pkg.isEmpty()) {
                            lastKnownForegroundPkg = pkg;
                            lastEventCursorMs = ev.getTimeStamp();
                        }
                    }
                }
            }
        } catch (Throwable ignored) {}

        if (lastKnownForegroundPkg == null || lastKnownForegroundPkg.isEmpty()) {
            try {
                List<UsageStats> stats = usageStatsManager.queryUsageStats(
                        UsageStatsManager.INTERVAL_DAILY, now - 120_000L, now
                );
                if (stats != null) {
                    long latestTs = 0L;
                    for (UsageStats s : stats) {
                        if (s.getLastTimeUsed() > latestTs && s.getPackageName() != null) {
                            latestTs = s.getLastTimeUsed();
                            lastKnownForegroundPkg = s.getPackageName();
                        }
                    }
                }
            } catch (Throwable ignored) {}
        }
        return lastKnownForegroundPkg;
    }

    private boolean isPackageBlocked(String packageName) {
        if (packageName == null || packageName.isEmpty()) return false;
        if (systemExemptPackages != null && systemExemptPackages.contains(packageName)) {
            return false;
        }
        Set<String> whitelist = StrictFocusPrefs.getWhitelist(this);
        return !whitelist.contains(packageName);
    }

    private void showOrUpdateStrictShield(FocusSessionState.Snapshot snap, String blockedPkg) {
        currentBlockedPkg = blockedPkg;
        if (strictShieldRoot == null) {
            createAndAttachStrictShield(snap);
        }
        bindStrictShieldContent(snap, blockedPkg);
    }

    private void createAndAttachStrictShield(FocusSessionState.Snapshot snap) {
        if (windowManager == null) return;

        FrameLayout backdrop = new FrameLayout(this) {
            @Override
            public boolean dispatchKeyEvent(KeyEvent event) {
                if (event != null && event.getKeyCode() == KeyEvent.KEYCODE_BACK) {
                    if (event.getAction() == KeyEvent.ACTION_UP) {
                        shieldGraceUntilMs = System.currentTimeMillis() + 1500L;
                        removeStrictShield();
                        openMainAppToFocus();
                    }
                    return true;
                }
                return super.dispatchKeyEvent(event);
            }
        };
        backdrop.setBackgroundColor(0xF6070B14);
        backdrop.setClickable(true);
        backdrop.setFocusable(true);
        backdrop.setFocusableInTouchMode(true);

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER_HORIZONTAL);
        card.setPadding(dp(24), dp(28), dp(24), dp(24));
        shieldCard = card;
        shieldCardBg = new GradientDrawable();
        shieldCardBg.setCornerRadius(dp(28));
        shieldCardBg.setColor(0xFF101626);
        card.setBackground(shieldCardBg);
        card.setElevation(dp(16));

        // 1. Mini-Crab Shield Emblem
        shieldCrabView = new MiniCrabIconView(this);
        LinearLayout.LayoutParams crabLp = new LinearLayout.LayoutParams(dp(56), dp(56));
        card.addView(shieldCrabView, crabLp);

        // 2. Strict Mode Pill Badge
        TextView badge = new TextView(this);
        badge.setText("强力专注模式 · 拦截中");
        badge.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f);
        badge.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        badge.setTextColor(0xFFFCA5A5);
        badge.setPadding(dp(12), dp(4), dp(12), dp(4));
        GradientDrawable badgeBg = new GradientDrawable();
        badgeBg.setCornerRadius(dp(99));
        badgeBg.setColor(0x24F43F5E);
        badgeBg.setStroke(dp(1), 0x55F43F5E);
        badge.setBackground(badgeBg);
        LinearLayout.LayoutParams badgeLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
        badgeLp.topMargin = dp(14);
        card.addView(badge, badgeLp);

        // 3. Blocked App Explanation
        shieldBlockedLabel = new TextView(this);
        shieldBlockedLabel.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f);
        shieldBlockedLabel.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        shieldBlockedLabel.setTextColor(0xFFF8FAFC);
        shieldBlockedLabel.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams blkLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
        blkLp.topMargin = dp(14);
        card.addView(shieldBlockedLabel, blkLp);

        // 4. Huge Tabular Live Countdown
        shieldTimeText = new TextView(this);
        shieldTimeText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 44f);
        shieldTimeText.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        shieldTimeText.setFontFeatureSettings("tnum");
        shieldTimeText.setTextColor(0xFFFFFFFF);
        shieldTimeText.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams tmLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
        tmLp.topMargin = dp(14);
        card.addView(shieldTimeText, tmLp);

        // 5. Bound Study Task Label
        shieldTaskText = new TextView(this);
        shieldTaskText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f);
        shieldTaskText.setTextColor(0xFF94A3B8);
        shieldTaskText.setGravity(Gravity.CENTER);
        shieldTaskText.setSingleLine(true);
        shieldTaskText.setEllipsize(TextUtils.TruncateAt.END);
        LinearLayout.LayoutParams tkLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
        tkLp.topMargin = dp(4);
        card.addView(shieldTaskText, tkLp);

        // 6. Primary CTA: Return to LearnOS Immediately
        shieldReturnBtn = new TextView(this);
        shieldReturnBtn.setText("回到 LearnOS 继续专注");
        shieldReturnBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14.5f);
        shieldReturnBtn.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        shieldReturnBtn.setTextColor(0xFFFFFFFF);
        shieldReturnBtn.setGravity(Gravity.CENTER);
        shieldReturnBg = new GradientDrawable();
        shieldReturnBg.setCornerRadius(dp(24));
        shieldReturnBtn.setBackground(shieldReturnBg);
        shieldReturnBtn.setOnClickListener(v -> {
            shieldGraceUntilMs = System.currentTimeMillis() + 1500L;
            removeStrictShield();
            openMainAppToFocus();
        });
        LinearLayout.LayoutParams retLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, dp(48)
        );
        retLp.topMargin = dp(24);
        card.addView(shieldReturnBtn, retLp);

        // 7. Double-Tap Safety Hatch (Never locks out user permanently in real emergencies)
        shieldEscapeBtn = new TextView(this);
        shieldEscapeBtn.setText("紧急解除强力模式");
        shieldEscapeBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f);
        shieldEscapeBtn.setTextColor(0xFF64748B);
        shieldEscapeBtn.setGravity(Gravity.CENTER);
        shieldEscapeBtn.setPadding(dp(12), dp(10), dp(12), dp(6));
        shieldEscapeBtn.setOnClickListener(v -> {
            long now = System.currentTimeMillis();
            if (now <= escapeConfirmArmedUntilMs) {
                escapeConfirmArmedUntilMs = 0L;
                FocusSessionState.Snapshot current = FocusSessionState.get();
                StrictFocusPrefs.releaseRound(this, current.startedAt);
                handler.removeCallbacks(strictMonitorRunnable);
                removeStrictShield();
                updateNotification(current);
                FocusSessionState.notifyStrictModeChanged();
                syncOverlayVisibilityAndContent(FocusSessionState.get());
                Toast.makeText(this, "本轮强力专注已解除，下轮自动恢复", Toast.LENGTH_SHORT).show();
            } else {
                escapeConfirmArmedUntilMs = now + 4000L;
                shieldEscapeBtn.setText("再点一次确认解除强力模式");
                shieldEscapeBtn.setTextColor(0xFFFCA5A5);
                handler.postDelayed(() -> {
                    if (shieldEscapeBtn != null && System.currentTimeMillis() > escapeConfirmArmedUntilMs) {
                        shieldEscapeBtn.setText("紧急解除强力模式");
                        shieldEscapeBtn.setTextColor(0xFF64748B);
                    }
                }, 4100L);
            }
        });
        LinearLayout.LayoutParams escLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
        escLp.topMargin = dp(10);
        card.addView(shieldEscapeBtn, escLp);

        DisplayMetrics dm = getResources().getDisplayMetrics();
        int cardWidth = Math.min(dp(340), dm.widthPixels - dp(40));
        FrameLayout.LayoutParams cardLp = new FrameLayout.LayoutParams(
                cardWidth, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.CENTER
        );
        backdrop.addView(card, cardLp);

        int windowType = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                : WindowManager.LayoutParams.TYPE_PHONE;

        WindowManager.LayoutParams shieldParams = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.MATCH_PARENT,
                windowType,
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
                        | WindowManager.LayoutParams.FLAG_FULLSCREEN,
                PixelFormat.TRANSLUCENT
        );
        shieldParams.gravity = Gravity.CENTER;

        try {
            windowManager.addView(backdrop, shieldParams);
            strictShieldRoot = backdrop;
        } catch (Exception ignored) {
            strictShieldRoot = null;
        }
    }

    private void bindStrictShieldContent(FocusSessionState.Snapshot snap, String blockedPkg) {
        if (strictShieldRoot == null) return;
        int accent = snap.accentColor;
        if (shieldCardBg != null) {
            shieldCardBg.setStroke(dp(1), withAlpha(accent, 0x66));
        }
        if (shieldReturnBg != null) {
            shieldReturnBg.setColor(accent);
        }
        if (shieldCrabView != null) {
            shieldCrabView.updateStyle(false, true, accent, true);
        }
        if (shieldBlockedLabel != null) {
            String appName = StrictFocusPrefs.resolveAppLabel(this, blockedPkg);
            shieldBlockedLabel.setText("「" + appName + "」不在学习白名单内");
        }
        if (shieldTimeText != null) {
            shieldTimeText.setText(FocusSessionState.Snapshot.formatCountdown(snap.getLiveRemainingSeconds()));
        }
        if (shieldTaskText != null) {
            shieldTaskText.setText(!snap.taskTitle.isEmpty()
                    ? "当前专注：" + snap.taskTitle
                    : "保持专注，完成后即可自由使用手机");
        }
    }

    private void removeStrictShield() {
        currentBlockedPkg = null;
        escapeConfirmArmedUntilMs = 0L;
        if (strictShieldRoot != null && windowManager != null) {
            try {
                windowManager.removeView(strictShieldRoot);
            } catch (Exception ignored) {}
            strictShieldRoot = null;
            shieldCard = null;
            shieldCardBg = null;
            shieldCrabView = null;
            shieldBlockedLabel = null;
            shieldTimeText = null;
            shieldTaskText = null;
            shieldReturnBtn = null;
            shieldReturnBg = null;
            shieldEscapeBtn = null;
        }
    }

    private static int withAlpha(int color, int alpha) {
        return Color.argb(alpha, Color.red(color), Color.green(color), Color.blue(color));
    }
}
