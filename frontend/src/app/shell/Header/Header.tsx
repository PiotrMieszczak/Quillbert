import type { CSSProperties } from "react";
import { Link, useLocation } from "react-router";
import type { Campaign } from "../../../domains/campaign";
import { UserAvatar } from "../../../domains/profile";
import { ThemeToggle } from "../../../ui/components";
import styles from "./Header.module.css";

type HeaderProps = {
  campaign: Campaign;
  /** Label of the open view, shown as the breadcrumb. */
  viewLabel: string | undefined;
  email: string | undefined;
  onSignOut: () => void;
};

export function Header({ campaign, viewLabel, email, onSignOut }: HeaderProps) {
  const { pathname } = useLocation();
  const sessions = campaign.sessionCount > 0 ? `Session ${campaign.sessionCount}` : "No sessions yet";
  return (
    <header className={styles.header}>
      <div className={styles.lead}>
        <Link to="/campaigns" className={styles.campaign} title="Switch campaign">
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
        </Link>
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
        <UserAvatar email={email} state={{ back: { path: pathname, label: campaign.name } }} />
      </div>
    </header>
  );
}
