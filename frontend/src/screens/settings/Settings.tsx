import { useRef, type KeyboardEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { SecuritySettings } from "../../domains/auth";
import { useCampaigns } from "../../domains/campaign";
import { ConnectionsSettings } from "../../domains/connections";
import { ProfileForm, StyleGuideForm } from "../../domains/profile";
import { VersionLabel } from "../../domains/version";
import { PageTitle, ThemeToggle } from "../../ui/components";
import { AppearanceSettings } from "./AppearanceSettings";
import type { BackTo } from "../backTo";
import styles from "./Settings.module.css";
import { SETTINGS_TABS, type SettingsTab } from "./tabs";

type SettingsProps = {
  tab: SettingsTab;
  back: BackTo;
};

/** The GM's own settings, one page with a tab per area. Each tab has its own address, and
 *  changing tab replaces it, so Back leaves Settings in one step. */
export function Settings({ tab, back }: SettingsProps) {
  const navigate = useNavigate();
  const { state } = useLocation();
  const tabRefs = useRef<Partial<Record<SettingsTab, HTMLAnchorElement | null>>>({});

  const select = (next: SettingsTab) => {
    void navigate(`/settings/${next}`, { replace: true, state });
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
        <Link to={back.path} className={styles.back}>
          ← {back.label}
        </Link>
        <ThemeToggle />
      </header>
      <main className={[styles.main, tab === "connections" && styles.wide].filter(Boolean).join(" ")}>
        <PageTitle>Settings</PageTitle>
        <div role="tablist" aria-label="Settings sections" className={styles.tabs} onKeyDown={onKeyDown}>
          {SETTINGS_TABS.map((item) => (
            <Link
              key={item.id}
              ref={(node) => {
                tabRefs.current[item.id] = node;
              }}
              to={`/settings/${item.id}`}
              replace
              state={state}
              role="tab"
              id={`settings-tab-${item.id}`}
              aria-selected={item.id === tab}
              aria-controls="settings-panel"
              tabIndex={item.id === tab ? 0 : -1}
              className={styles.tab}
            >
              {item.label}
            </Link>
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
        <footer className={styles.version}>
          Quillbert <VersionLabel />
        </footer>
      </main>
    </div>
  );
}

/** Connections lists the GM's campaigns for its per-campaign switches. */
function Connections() {
  const campaigns = useCampaigns().data ?? [];
  return <ConnectionsSettings campaigns={campaigns.map(({ id, name }) => ({ id, name }))} />;
}
