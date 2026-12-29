import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "./api";

declare const __APP_VERSION__: string;

/** The version this page was built from; Vite fills it in from package.json. */
export const APP_VERSION = __APP_VERSION__;

/** Whether `a` is a later release than `b`. Anything that is not x.y.z is never newer. */
export function isNewer(a: string, b: string): boolean {
  const [left, right] = [a, b].map((version) => /^(\d+)\.(\d+)\.(\d+)$/.exec(version)?.slice(1).map(Number));
  if (!left || !right) return false;
  const at = left.findIndex((part, index) => part !== right[index]);
  return at >= 0 && left[at] > right[at];
}

/** The server's version when this tab runs an older page, else undefined. Asked on load and when
 *  the tab is shown again; a failed check says nothing. */
export function useNewerVersion(): string | undefined {
  const { data } = useQuery({
    queryKey: ["version"],
    queryFn: async () => (await apiFetch<{ version: string }>("/version")).data.version,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  return data && isNewer(data, APP_VERSION) ? data : undefined;
}
