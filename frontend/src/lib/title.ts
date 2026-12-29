import { useEffect } from "react";

/** Names the page in the browser's tab, history and bookmarks. */
export function useTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · Quillbert`;
  }, [title]);
}
