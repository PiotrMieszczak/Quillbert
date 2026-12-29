/** The Settings tabs, in order. Each id is also its address, /settings/:tab. */
export const SETTINGS_TABS = [
  { id: "profile", label: "Profile", lead: "Your display name, table and avatar." },
  { id: "security", label: "Sign-in and security", lead: "Your email, password and the ways you sign in." },
  { id: "assistant", label: "Assistant", lead: "The style guide Quillbert follows when it drafts for you." },
  { id: "connections", label: "Connections", lead: "Places your material lives that Quillbert can read from." },
  { id: "appearance", label: "Appearance", lead: "Theme and motion." },
  { id: "data", label: "Your data", lead: "Download everything you've saved, or delete your account." },
] as const;

export type SettingsTab = (typeof SETTINGS_TABS)[number]["id"];

const isTab = (id: string | undefined): id is SettingsTab => SETTINGS_TABS.some((tab) => tab.id === id);

/** The tab an address names, or null when it names none. */
export const settingsTab = (id: string | undefined): SettingsTab | null => (isTab(id) ? id : null);
