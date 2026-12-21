// Other tabs may still hold a previous user's tasks and component state.
// Share only an invalidation marker, never account data or credentials.
const SESSION_CHANGE = "learnos_session_changed";

export function notifySessionChange() {
  try {
    window.localStorage.setItem(SESSION_CHANGE, String(Date.now()));
  } catch {
    // Private browsing may restrict storage. Bootstrap still verifies the session.
  }
}

export function watchSessionChange() {
  const reload = () => window.location.reload();
  const onStorage = (event: StorageEvent) => {
    if (event.key === SESSION_CHANGE) reload();
  };
  const onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted) reload();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener("pageshow", onPageShow);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("pageshow", onPageShow);
  };
}
