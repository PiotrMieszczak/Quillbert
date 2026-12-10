import type { Campaign } from "../../../domains/campaign";
import { ThemeToggle } from "../../../ui/components";
import styles from "./Header.module.css";

type HeaderProps = {
  campaign: Campaign;
  email: string | undefined;
  onSwitchCampaign: () => void;
  onOpenSettings: () => void;
  onSignOut: () => void;
};

export function Header({ campaign, email, onSwitchCampaign, onOpenSettings, onSignOut }: HeaderProps) {
  return (
    <header className={styles.header}>
      <button type="button" className={styles.campaign} onClick={onSwitchCampaign} title="Switch campaign">
        <span className={styles.name}>{campaign.name}</span>
        <span className={styles.system}>{campaign.system}</span>
      </button>
      <div className={styles.actions}>
        <ThemeToggle />
        <button type="button" className={styles.signOut} onClick={onSignOut}>
          Sign out
        </button>
        <button type="button" className={styles.avatar} onClick={onOpenSettings} title="Settings" aria-label="Settings">
          {(email ?? "?").slice(0, 1).toUpperCase()}
        </button>
      </div>
    </header>
  );
}
