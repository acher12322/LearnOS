package cd.cc.learnz.learnos;

/** Standalone JVM check. Compile alongside StrictFocusPolicy.java without an Android runtime. */
public final class StrictFocusPolicyTest {
    public static void main(String[] args) {
        int checks = 0;
        for (int mask = 0; mask < 64; mask++) {
            boolean running = (mask & 1) != 0, enabled = (mask & 2) != 0;
            boolean released = (mask & 4) != 0, usage = (mask & 8) != 0;
            boolean overlay = (mask & 16) != 0, foreground = (mask & 32) != 0;
            StrictFocusPolicy policy = StrictFocusPolicy.evaluate(
                    running, enabled, released, usage, overlay, foreground);
            boolean eligible = running && enabled && !released && usage && overlay;
            if ((policy == StrictFocusPolicy.GUARDING) != (eligible && !foreground)
                    || (policy == StrictFocusPolicy.READY) != (eligible && foreground)
                    || (policy == StrictFocusPolicy.RELEASED) != (running && enabled && released)
                    || (policy == StrictFocusPolicy.OFF) != (!running || !enabled)
                    || (policy == StrictFocusPolicy.NEEDS_PERMISSION) !=
                        (running && enabled && !released && (!usage || !overlay))) {
                throw new AssertionError("Unexpected strict focus state for mask " + mask + ": " + policy);
            }
            checks++;
        }
        System.out.println("Strict focus permission and session cases passed: " + checks);
    }
}
