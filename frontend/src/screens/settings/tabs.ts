/** The Settings tabs, in order. Each id is also the URL hash that opens it. */
export const SETTINGS_TABS = [
  { id: "profile", label: "Profile", lead: "Your display name, table and avatar." },
  { id: "security", label: "Sign-in and security", lead: "Your email, password and the ways you sign in." },
  { id: "assistant", label: "Assistant", lead: "The style guide Quillbert follows when it drafts for you." },
  { id: "connections", label: "Connections", lead: "Places your material lives that Quillbert can read from." },
  { id: "appearance", label: "Appearance", lead: "Theme and motion." },
  { id: "data", label: "Your data", lead: "Download everything you've saved, or delete your account." },
] as const;

export type SettingsTab = (typeof SETTINGS_TABS)[number]["id"];

/** The tab a URL hash names, or null when it names none. */
export function tabFromHash(hash: string): SettingsTab | null {
  const id = hash.replace(/^#/, "");
  return SETTINGS_TABS.find((tab) => tab.id === id)?.id ?? null;
}
