import { Link } from "react-router";
import { VersionLabel } from "../../../domains/version";
import { NavIcon } from "../NavIcon";
import { NAV_ITEMS } from "../navItems";
import styles from "./NavRail.module.css";

type NavRailProps = {
  active: string;
  /** The address of a view in the open campaign. */
  pathOf: (id: string) => string;
};

export function NavRail({ active, pathOf }: NavRailProps) {
  return (
    <nav className={styles.rail} aria-label="Workspace">
      <div className={styles.brand}>
        <span className={styles.mark}>
          <img src="/quillbert-mark.svg" alt="" />
        </span>
        <span className={styles.brandName}>Quillbert</span>
      </div>
      {NAV_ITEMS.map((item) => {
        const isActive = item.id === active;
        return (
          <Link
            key={item.id}
            to={pathOf(item.id)}
            title={item.label}
            className={[styles.item, isActive && styles.active].filter(Boolean).join(" ")}
            aria-current={isActive ? "page" : undefined}
          >
            <span className={styles.glyph}>
              <NavIcon id={item.id} />
            </span>
            <span className={styles.label}>{item.label}</span>
          </Link>
        );
      })}
      <div className={styles.foot}>
        <VersionLabel detailClassName={styles.detail} />
      </div>
    </nav>
  );
}
