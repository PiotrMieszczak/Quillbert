import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "../../../lib/api";
import { APP_VERSION, isNewer } from "../version";

/** The server's version when this tab runs an older page, else undefined. Asked on load and when
 *  the tab is shown again; a failed check says nothing. */
export function useNewerVersion(): string | undefined {
  const { data } = useQuery({
    queryKey: ["version"],
    queryFn: async () => (await apiFetch<{ version: string }>("/version")).data.version,
    retry: false,
  });
  return data && isNewer(data, APP_VERSION) ? data : undefined;
}
