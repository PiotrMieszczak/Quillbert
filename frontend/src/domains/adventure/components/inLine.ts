import { useSyncExternalStore } from "react";

const PHONE = "(max-width: 900px)";
const phone = () => typeof window.matchMedia === "function" && window.matchMedia(PHONE).matches;
const watchPhone = (tell: () => void) => {
  if (typeof window.matchMedia !== "function") return () => {};
  const media = window.matchMedia(PHONE);
  media.addEventListener("change", tell);
  return () => media.removeEventListener("change", tell);
};

/** On a phone the open scene sits inside the line instead of below it. */
export const useInLine = () => useSyncExternalStore(watchPhone, phone);
