import { useEffect, useRef, useState } from "react";
import { dismissToast, useToastStore, type Toast } from "./store";
import styles from "./Toast.module.css";

/** At most this many at once; the rest wait their turn, oldest first. */
const MAX_VISIBLE = 3;
const DISMISS_MS = 6000;

/** Short notices over the page. The region is always mounted, so a screen reader hears each
 *  one arrive; none takes focus. */
export function ToastStack({ className }: { className?: string }) {
  const toasts = useToastStore((state) => state.toasts);
  return (
    <div className={[styles.stack, className].filter(Boolean).join(" ")} role="region" aria-label="Notifications" aria-live="polite">
      {toasts.slice(0, MAX_VISIBLE).map((toast) => (
        <ToastCard key={toast.id} toast={toast} />
      ))}
    </div>
  );
}

const ICON = {
  success: "M5 12.5l4.5 4.5L19 7.5",
  info: "M12 11v6M12 7.5v.01",
  error: "M12 7v6M12 16.5v.01",
};

function ToastCard({ toast }: { toast: Toast }) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const left = useRef(DISMISS_MS);
  const paused = hovered || focused;

  useEffect(() => {
    left.current = DISMISS_MS;
  }, [toast]);

  // Hover and focus stop the clock; it goes on with the time that was left.
  useEffect(() => {
    if (paused || toast.tone === "error") return;
    const since = Date.now();
    const timer = setTimeout(() => dismissToast(toast.id), left.current);
    return () => {
      clearTimeout(timer);
      left.current = Math.max(0, left.current - (Date.now() - since));
    };
  }, [paused, toast]);

  return (
    <div
      className={[styles.toast, styles[toast.tone]].join(" ")}
      role={toast.tone === "error" ? "alert" : "status"}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation(); // the Quillbert panel closes on Escape too
        dismissToast(toast.id);
      }}
    >
      <svg className={styles.icon} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {toast.tone !== "success" && <circle cx="12" cy="12" r="9.5" strokeWidth="1.6" />}
        <path d={ICON[toast.tone]} />
      </svg>
      <div className={styles.text}>
        <p className={styles.title}>{toast.title}</p>
        {toast.detail && <p className={styles.detail}>{toast.detail}</p>}
      </div>
      {toast.action && (
        <button
          type="button"
          className={styles.action}
          onClick={() => {
            toast.action?.run();
            dismissToast(toast.id);
          }}
        >
          {toast.action.label}
        </button>
      )}
      <button type="button" className={styles.close} aria-label="Dismiss" onClick={() => dismissToast(toast.id)}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>
  );
}
