import { useAvatarImage, useProfile } from "../../api/profile";
import styles from "./UserAvatar.module.css";

type UserAvatarProps = {
  /** Shown before the profile loads, and as the initial's fallback. */
  email: string | undefined;
  onClick: () => void;
  className?: string;
};

/** The signed-in GM's avatar as a button: their picture, or their name's initial. */
export function UserAvatar({ email, onClick, className }: UserAvatarProps) {
  const profile = useProfile().data;
  const image = useAvatarImage(profile?.avatarUrl).data;
  const initial = (profile?.displayName || email || "?").trim().charAt(0).toUpperCase();
  return (
    <button
      type="button"
      className={[styles.avatar, className].filter(Boolean).join(" ")}
      onClick={onClick}
      title="Settings"
      aria-label="Settings"
    >
      {image ? <img src={image} alt="" /> : <span aria-hidden>{initial}</span>}
    </button>
  );
}
