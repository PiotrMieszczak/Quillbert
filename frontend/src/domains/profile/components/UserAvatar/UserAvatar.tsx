import { Link, type LinkProps } from "react-router";
import { useAvatarImage, useProfile } from "../../api/profile";
import styles from "./UserAvatar.module.css";

type UserAvatarProps = {
  /** Shown before the profile loads, and as the initial's fallback. */
  email: string | undefined;
  /** What the Settings page needs to lead back here. */
  state?: LinkProps["state"];
};

/** The signed-in GM's avatar as a link to Settings: their picture, or their name's initial. */
export function UserAvatar({ email, state }: UserAvatarProps) {
  const profile = useProfile().data;
  const image = useAvatarImage(profile?.avatarUrl).data;
  const initial = (profile?.displayName || email || "?").trim().charAt(0).toUpperCase();
  return (
    <Link
      to="/settings/profile"
      state={state}
      className={styles.avatar}
      title="Settings"
      aria-label="Settings"
    >
      {image ? <img src={image} alt="" /> : <span aria-hidden>{initial}</span>}
    </Link>
  );
}
