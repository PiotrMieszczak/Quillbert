import { Link } from "react-router";
import { useTitle } from "../../lib/title";
import { PageTitle } from "../../ui/components";
import form from "../../ui/form/form.module.css";
import styles from "./Message.module.css";

type MessageProps = {
  title: string;
  text?: string;
  /** Still loading: no way out is offered yet. */
  busy?: boolean;
  onRetry?: () => void;
};

/** A full page with one thing to say: an address that leads nowhere, or a campaign on its way. */
export function Message({ title, text, busy, onRetry }: MessageProps) {
  useTitle(title);
  if (busy)
    return (
      <main className={styles.page} aria-busy>
        <p className={styles.wait} role="status">
          {title}
        </p>
      </main>
    );
  return (
    <main className={styles.page}>
      <img className={styles.mark} src="/quillbert-mark.svg" alt="" />
      <PageTitle>{title}</PageTitle>
      {text && <p className={styles.text}>{text}</p>}
      <div className={styles.actions}>
        {onRetry && (
          <button type="button" className={form.primary} onClick={onRetry}>
            Try again
          </button>
        )}
        <Link to="/campaigns" className={onRetry ? form.secondary : form.primary}>
          Go to your campaigns
        </Link>
      </div>
    </main>
  );
}
