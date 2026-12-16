import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { SecuritySettings } from "../../domains/auth";
import { useCampaigns } from "../../domains/campaign";
import { ConnectionsSettings } from "../../domains/connections";
import { ProfileForm, StyleGuideForm } from "../../domains/profile";
import { PageTitle, ThemeToggle } from "../../ui/components";
import { AppearanceSettings } from "./AppearanceSettings";
import styles from "./Settings.module.css";
import { SETTINGS_TABS, tabFromHash, type SettingsTab } from "./tabs";

type SettingsProps = {
  /** Label of the back button: where Settings returns to. */
  backLabel: string;
  onBack: () => void;
};

/** The GM's own settings, one page with a tab per area. The active tab lives in the URL
 *  hash, so a link such as `#connections` lands on it. */
export function Settings({ backLabel, onBack }: SettingsProps) {
  const [tab, setTab] = useState<SettingsTab>(() => tabFromHash(window.location.hash) ?? "profile");
  const tabRefs = useRef<Partial<Record<SettingsTab, HTMLButtonElement | null>>>({});

  useEffect(() => {
    if (window.location.hash !== `#${tab}`) window.history.replaceState(null, "", `#${tab}`);
  }, [tab]);

  useEffect(() => {
    const onHash = () => {
      const next = tabFromHash(window.location.hash);
      if (next) setTab(next);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const select = (next: SettingsTab) => {
    setTab(next);
    tabRefs.current[next]?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = SETTINGS_TABS.findIndex((item) => item.id === tab);
    const last = SETTINGS_TABS.length - 1;
    const to = { ArrowRight: index === last ? 0 : index + 1, ArrowLeft: index === 0 ? last : index - 1, Home: 0, End: last }[
      event.key
    ];
    if (to === undefined) return;
    event.preventDefault();
    select(SETTINGS_TABS[to].id);
  };

  const current = SETTINGS_TABS.find((item) => item.id === tab) ?? SETTINGS_TABS[0];

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <button type="button" className={styles.back} onClick={onBack}>
          ← {backLabel}
        </button>
        <ThemeToggle />
      </header>
      <main className={[styles.main, tab === "connections" && styles.wide].filter(Boolean).join(" ")}>
        <PageTitle>Settings</PageTitle>
        <div role="tablist" aria-label="Settings sections" className={styles.tabs} onKeyDown={onKeyDown}>
          {SETTINGS_TABS.map((item) => (
            <button
              key={item.id}
              ref={(node) => {
                tabRefs.current[item.id] = node;
              }}
              type="button"
              role="tab"
              id={`settings-tab-${item.id}`}
              aria-selected={item.id === tab}
              aria-controls="settings-panel"
              tabIndex={item.id === tab ? 0 : -1}
              className={styles.tab}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <section
          role="tabpanel"
          id="settings-panel"
          aria-labelledby={`settings-tab-${current.id}`}
          tabIndex={0}
          className={styles.panel}
        >
          {tab === "profile" ? (
            <ProfileForm />
          ) : tab === "security" ? (
            <SecuritySettings />
          ) : tab === "assistant" ? (
            <StyleGuideForm />
          ) : tab === "appearance" ? (
            <AppearanceSettings />
          ) : tab === "connections" ? (
            <Connections />
          ) : (
            <p className={styles.lead}>{current.lead}</p>
          )}
        </section>
      </main>
    </div>
  );
}

/** Connections lists the GM's campaigns for its per-campaign switches. */
function Connections() {
  const campaigns = useCampaigns().data ?? [];
  return <ConnectionsSettings campaigns={campaigns.map(({ id, name }) => ({ id, name }))} />;
}
