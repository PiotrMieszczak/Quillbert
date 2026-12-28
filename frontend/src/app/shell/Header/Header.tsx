import type { CSSProperties } from "react";
import { useCampaigns, type Campaign } from "../../../domains/campaign";
import { UserAvatar } from "../../../domains/profile";
import { ThemeToggle } from "../../../ui/components";
import styles from "./Header.module.css";

type HeaderProps = {
  campaign: Campaign;
  /** Label of the open view, shown as the breadcrumb. */
  viewLabel: string | undefined;
  email: string | undefined;
  onSwitchCampaign: () => void;
  onOpenSettings: () => void;
  onSignOut: () => void;
};

export function Header({ campaign, viewLabel, email, onSwitchCampaign, onOpenSettings, onSignOut }: HeaderProps) {
  // The open campaign was read when it was picked; the list has the count after a save.
  const count = useCampaigns().data?.find(({ id }) => id === campaign.id)?.sessionCount ?? campaign.sessionCount;
  const sessions = count > 0 ? `Session ${count}` : "No sessions yet";
  return (
    <header className={styles.header}>
      <div className={styles.lead}>
        <button type="button" className={styles.campaign} onClick={onSwitchCampaign} title="Switch campaign">
          <span className={styles.cover} style={{ "--tint": campaign.tint } as CSSProperties} aria-hidden />
          <span className={styles.text}>
            <span className={styles.name}>{campaign.name}</span>
            <span className={styles.meta}>
              {campaign.system} · {sessions}
            </span>
          </span>
          <svg className={styles.chevron} viewBox="0 0 24 24" aria-hidden>
            <path d="M8 9l4-4 4 4M8 15l4 4 4-4" />
          </svg>
        </button>
        {viewLabel && (
          <>
            <span className={styles.divider} aria-hidden />
            <nav aria-label="Breadcrumb" className={styles.crumb}>
              <span aria-current="page">{viewLabel}</span>
            </nav>
          </>
        )}
      </div>
      <div className={styles.actions}>
        <ThemeToggle />
        <button type="button" className={styles.signOut} onClick={onSignOut}>
          Sign out
        </button>
        <UserAvatar email={email} onClick={onOpenSettings} />
      </div>
    </header>
  );
}
