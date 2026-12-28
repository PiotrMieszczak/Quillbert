import { create } from "zustand";

export type Toast = {
  /** Showing a toast with an id already on screen replaces it and restarts its timer. */
  id: string;
  /** `error` stays until dismissed and is announced at once; the others leave by themselves. */
  tone: "success" | "info" | "error";
  title: string;
  detail?: string;
  action?: { label: string; run: () => void };
};

export const useToastStore = create<{ toasts: Toast[] }>(() => ({ toasts: [] }));

export function showToast(toast: Toast) {
  useToastStore.setState(({ toasts }) => ({
    toasts: toasts.some((shown) => shown.id === toast.id) ? toasts.map((shown) => (shown.id === toast.id ? toast : shown)) : [...toasts, toast],
  }));
}

export function dismissToast(id: string) {
  useToastStore.setState(({ toasts }) => ({ toasts: toasts.filter((toast) => toast.id !== id) }));
}

export const clearToasts = () => useToastStore.setState({ toasts: [] });
