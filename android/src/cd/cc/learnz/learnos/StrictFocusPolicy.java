package cd.cc.learnz.learnos;

/** The notification and the foreground-app monitor must agree on readiness. */
enum StrictFocusPolicy {
    OFF(""), RELEASED(" · 本轮已解除"), NEEDS_PERMISSION(" · 强力模式待授权"),
    READY(" · 强力模式就绪"), GUARDING(" · 强力守护");

    final String label;

    StrictFocusPolicy(String label) {
        this.label = label;
    }

    static StrictFocusPolicy evaluate(boolean runningFocus, boolean enabled, boolean released,
                                      boolean usage, boolean overlay, boolean inForeground) {
        if (!runningFocus || !enabled) return OFF;
        if (released) return RELEASED;
        if (!usage || !overlay) return NEEDS_PERMISSION;
        return inForeground ? READY : GUARDING;
    }
}
