package cd.cc.learnz.learnos;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.view.View;

/**
 * Crisp vector-pixel mini Claude Crab / Break Leaf emblem rendered natively on Canvas
 * inside the Android floating Pomodoro companion bubble.
 */
public final class MiniCrabIconView extends View {
    private final Paint bgPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint crabPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint eyePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint dotPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint dotRingPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF rect = new RectF();

    private boolean isBreak = false;
    private boolean isRunning = true;
    private int accentColor = 0xFF5EEAD4;
    private boolean isDark = true;

    public MiniCrabIconView(Context context) {
        super(context);
        crabPaint.setColor(0xFFE07A5F);
        eyePaint.setColor(0xFF0A101F);
    }

    public void updateStyle(boolean isBreak, boolean isRunning, int accentColor, boolean isDark) {
        this.isBreak = isBreak;
        this.isRunning = isRunning;
        this.accentColor = accentColor;
        this.isDark = isDark;
        invalidate();
    }

    @Override
    protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        float w = getWidth();
        float h = getHeight();
        float cx = w * 0.5f;
        float cy = h * 0.5f;
        float r = Math.min(w, h) * 0.48f;

        // Soft circular badge well
        if (isBreak) {
            bgPaint.setColor(0x3310B981);
        } else {
            bgPaint.setColor(isDark ? 0x30E07A5F : 0x24E07A5F);
        }
        canvas.drawCircle(cx, cy, r, bgPaint);

        if (isBreak) {
            // Cozy emerald teacup / rest circle
            crabPaint.setColor(0xFF10B981);
            float cw = r * 0.84f;
            float ch = r * 0.62f;
            rect.set(cx - cw * 0.5f, cy - ch * 0.35f, cx + cw * 0.5f, cy + ch * 0.65f);
            canvas.drawRoundRect(rect, r * 0.22f, r * 0.22f, crabPaint);
            // Tiny handle
            crabPaint.setStyle(Paint.Style.STROKE);
            crabPaint.setStrokeWidth(Math.max(2f, r * 0.14f));
            canvas.drawCircle(cx + cw * 0.54f, cy + ch * 0.12f, r * 0.16f, crabPaint);
            crabPaint.setStyle(Paint.Style.FILL);
        } else {
            // Adorable pixel mini-crab silhouette
            crabPaint.setColor(0xFFE07A5F);
            float unit = r / 6.5f;

            // Raised claws
            rect.set(cx - unit * 4.2f, cy - unit * 3.1f, cx - unit * 2.4f, cy - unit * 1.1f);
            canvas.drawRoundRect(rect, unit * 0.6f, unit * 0.6f, crabPaint);
            rect.set(cx + unit * 2.4f, cy - unit * 3.1f, cx + unit * 4.2f, cy - unit * 1.1f);
            canvas.drawRoundRect(rect, unit * 0.6f, unit * 0.6f, crabPaint);

            // Plump pixel body
            rect.set(cx - unit * 3.2f, cy - unit * 1.9f, cx + unit * 3.2f, cy + unit * 2.1f);
            canvas.drawRoundRect(rect, unit * 1.1f, unit * 1.1f, crabPaint);

            // Little legs
            float legTop = cy + unit * 1.7f;
            float legBot = cy + unit * 3.1f;
            canvas.drawRect(cx - unit * 2.5f, legTop, cx - unit * 1.5f, legBot, crabPaint);
            canvas.drawRect(cx - unit * 0.5f, legTop, cx + unit * 0.5f, legBot, crabPaint);
            canvas.drawRect(cx + unit * 1.5f, legTop, cx + unit * 2.5f, legBot, crabPaint);

            // Crisp dark eyes
            float eyeSize = unit * 0.95f;
            canvas.drawRect(cx - unit * 1.7f, cy - unit * 0.6f, cx - unit * 1.7f + eyeSize, cy - unit * 0.6f + eyeSize, eyePaint);
            canvas.drawRect(cx + unit * 1.7f - eyeSize, cy - unit * 0.6f, cx + unit * 1.7f, cy - unit * 0.6f + eyeSize, eyePaint);
        }

        // Live active status dot at top-right corner
        if (isRunning) {
            float dotX = w - r * 0.28f;
            float dotY = r * 0.28f;
            float dotR = Math.max(3f, r * 0.22f);
            dotRingPaint.setColor(isDark ? 0xFF0E131F : 0xFFFFFFFF);
            canvas.drawCircle(dotX, dotY, dotR + Math.max(1.5f, dotR * 0.45f), dotRingPaint);
            dotPaint.setColor(isBreak ? 0xFF34D399 : accentColor);
            canvas.drawCircle(dotX, dotY, dotR, dotPaint);
        }
    }
}
