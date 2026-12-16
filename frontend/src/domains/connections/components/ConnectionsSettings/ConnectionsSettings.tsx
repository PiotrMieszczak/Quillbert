import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { ApiError } from "../../../../lib/api";
import { Card, SectionTitle } from "../../../../ui/components";
import form from "../../../../ui/form/form.module.css";
import {
  MAX_DESCRIPTION,
  addConnection,
  connectionsKey,
  removeConnection,
  setDescription,
  setToken,
  setTools,
  switchConnection,
  testConnection,
  useCatalog,
  useConnections,
  type CatalogEntry,
  type Connection,
  type Tool,
} from "../../api/connections";
import styles from "./ConnectionsSettings.module.css";

type CampaignOption = { id: string; name: string };

const failure = (error: unknown) => (error instanceof ApiError ? error.message : "Check your connection and try again.");

const FILTERS = [
  { id: "all", label: "All" },
  { id: "notes", label: "Notes" },
  { id: "boards", label: "Boards" },
  { id: "rules", label: "Rules" },
];

/** Settings → Connections (#195, #161): the GM's sources and the catalog to add more. */
export function ConnectionsSettings({ campaigns }: { campaigns: CampaignOption[] }) {
  const connections = useConnections();
  const catalog = useCatalog();
  const [filter, setFilter] = useState("all");
  const [adding, setAdding] = useState<CatalogEntry | null>(null);
  const list = connections.data ?? [];
  const entries = (catalog.data ?? []).filter((entry) => filter === "all" || entry.category === filter || entry.id === "custom");
  const byId = new Map((catalog.data ?? []).map((entry) => [entry.id, entry]));

  return (
    <div className={styles.stack}>
      <div className={styles.intro}>
        <p className={form.hint}>
          Places your material lives. For each question Quillbert picks the switched-on sources likely to hold the answer, sends them the question and
          reads what comes back. It never writes, posts or sends anything else through them.
        </p>
        <span className={styles.count}>{list.length} connected</span>
      </div>

      {connections.isError && (
        <p role="alert" className={form.error}>
          Your connections couldn't load. {failure(connections.error)}
        </p>
      )}
      {list.length > 0 && (
        <Card className={styles.list}>
          {list.map((connection) => (
            <ConnectionRow key={connection.id} connection={connection} entry={connection.catalogId ? byId.get(connection.catalogId) : undefined} campaigns={campaigns} />
          ))}
        </Card>
      )}

      <div className={styles.addHead}>
        <SectionTitle>Add a source</SectionTitle>
        <div role="group" aria-label="Filter apps" className={styles.filters}>
          {FILTERS.map((item) => (
            <button key={item.id} type="button" aria-pressed={filter === item.id} className={styles.filter} onClick={() => setFilter(item.id)}>
              {item.label}
            </button>
          ))}
        </div>
      </div>
      <div className={styles.grid}>
        {entries.map((entry) => (
          <Card key={entry.id} className={styles.app}>
            <div className={styles.appHead}>
              <span className={styles.mark} aria-hidden>
                {entry.name.charAt(0)}
              </span>
              <div>
                <div className={styles.appName}>{entry.name}</div>
                <div className={styles.kind}>{KIND[entry.connect]}</div>
              </div>
            </div>
            <p className={styles.desc}>{entry.description}</p>
            <div className={styles.appFoot}>
              <span className={styles.kind}>{entry.connect === "server" ? "Address and token" : "Coming soon"}</span>
              <button
                type="button"
                className={form.secondary}
                disabled={entry.connect !== "server"}
                title={entry.connect !== "server" ? "Not available yet" : undefined}
                onClick={() => setAdding(entry)}
              >
                {entry.connect === "server" ? "Set up" : "Soon"}
              </button>
            </div>
          </Card>
        ))}
      </div>
      <p className={form.hint}>Mail, chat, calendars and code tools aren't offered: Quillbert only reads.</p>

      {adding && <ConnectSheet entry={adding} onClose={() => setAdding(null)} />}
    </div>
  );
}

const KIND = { signin: "Sign in", server: "Your server", builtin: "Built in" } as const;

/** Read-only tools the GM may tick: the server must say read-only, and a catalog app
 *  must list the tool in its allowlist. */
function tickable(tool: Tool, entry: CatalogEntry | undefined) {
  if (tool.readOnly !== true) return false;
  return !entry?.allowedTools || entry.allowedTools.includes(tool.name);
}

/** What the last Test in this visit found; nothing is stored between visits. */
type Status = "untested" | "testing" | "connected" | "unreached";

const STATUS: Record<Status, { icon: string; word: string; tone?: string }> = {
  untested: { icon: "○", word: "Not tested" },
  testing: { icon: "…", word: "Connecting" },
  connected: { icon: "✓", word: "Connected", tone: "ok" },
  unreached: { icon: "!", word: "Not reached", tone: "bad" },
};

function StatusLabel({ status }: { status: Status }) {
  const { icon, word, tone } = STATUS[status];
  return (
    <span className={[styles.status, tone && styles[tone]].filter(Boolean).join(" ")}>
      <span aria-hidden>{icon}</span> {word}
    </span>
  );
}

function ConnectionRow({ connection, entry, campaigns }: { connection: Connection; entry: CatalogEntry | undefined; campaigns: CampaignOption[] }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [tools, setToolList] = useState<Tool[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("untested");
  const [confirming, setConfirming] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey: connectionsKey });

  const act = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      await refresh();
    } catch (caught) {
      setError(failure(caught));
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    setStatus("testing");
    setBusy(true);
    setError(null);
    try {
      setToolList(await testConnection(connection.id));
      setStatus("connected");
    } catch (caught) {
      setStatus("unreached");
      setError(failure(caught));
    } finally {
      setBusy(false);
    }
  };
  const tick = (name: string, on: boolean) =>
    act(() => setTools(connection.id, on ? [...connection.tools, name] : connection.tools.filter((tool) => tool !== name)));

  const switchedOn = connection.campaignIds.length;
  return (
    <div className={styles.row}>
      <button type="button" className={styles.rowHead} aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className={styles.mark} aria-hidden>
          {connection.name.charAt(0)}
        </span>
        <span className={styles.rowName}>
          <span className={styles.appName}>{connection.name}</span>
          <span className={styles.kind}>
            {entry ? `${entry.name} · ` : ""}
            {hostOf(connection.url)} · {connection.tools.length} {connection.tools.length === 1 ? "tool" : "tools"} ticked
          </span>
        </span>
        <StatusLabel status={status} />
        <span className={styles.kind}>
          On in {switchedOn} of {campaigns.length} campaigns
        </span>
      </button>
      {open && (
        <div className={styles.rowBody}>
          <div className={styles.col}>
            <div className={styles.colTitle}>Tools Quillbert may use</div>
            {tools === null ? (
              <p className={form.hint}>Test the connection to see its tools. Ticked: {connection.tools.join(", ") || "none"}.</p>
            ) : (
              tools.map((tool) => {
                const allowed = tickable(tool, entry);
                return (
                  <label key={tool.name} className={[styles.tool, !allowed && styles.toolOff].filter(Boolean).join(" ")}>
                    <input
                      type="checkbox"
                      checked={connection.tools.includes(tool.name)}
                      disabled={!allowed || busy}
                      onChange={(event) => void tick(tool.name, event.target.checked)}
                    />
                    <span>
                      <span className={styles.mono}>{tool.name}</span>
                      {!allowed && <span className={styles.why}>{tool.readOnly === true ? "Not allowed for this app." : "May write, so Quillbert can't use it."}</span>}
                    </span>
                  </label>
                );
              })
            )}
          </div>
          <div className={styles.col}>
            <div className={styles.colTitle}>Switched on for</div>
            {campaigns.length === 0 && <p className={form.hint}>No campaigns yet.</p>}
            {campaigns.map((campaign) => {
              const on = connection.campaignIds.includes(campaign.id);
              return (
                <div key={campaign.id} className={styles.switchRow}>
                  {campaign.name}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={on}
                    aria-label={campaign.name}
                    className={styles.switch}
                    disabled={busy}
                    onClick={() => void act(() => switchConnection(connection.id, campaign.id, !on))}
                  >
                    <span className={styles.knob} />
                  </button>
                </div>
              );
            })}
          </div>
          <DescriptionField
            key={connection.description ?? ""}
            saved={connection.description}
            busy={busy}
            onSave={(text) => void act(() => setDescription(connection.id, text))}
          />
          <div className={[form.row, styles.full].join(" ")}>
            <button type="button" className={form.ghost} disabled={busy} onClick={() => void test()}>
              {tools === null ? "Test" : "Test again"}
            </button>
            <button type="button" className={form.ghost} disabled={busy} onClick={() => setReplacing(!replacing)} aria-expanded={replacing}>
              {connection.hasToken ? "Replace token" : "Add token"}
            </button>
            {confirming ? (
              <span role="group" aria-label={`Remove ${connection.name}?`} className={[form.row, styles.push].join(" ")}>
                <span className={form.hint}>Remove {connection.name}?</span>
                <button type="button" className={form.danger} disabled={busy} onClick={() => void act(() => removeConnection(connection.id))}>
                  Remove
                </button>
                <button type="button" className={form.ghost} disabled={busy} onClick={() => setConfirming(false)}>
                  Keep
                </button>
              </span>
            ) : (
              <button type="button" className={[form.danger, styles.push].join(" ")} disabled={busy} onClick={() => setConfirming(true)}>
                Remove
              </button>
            )}
          </div>
          {replacing && (
            <TokenField
              hasToken={connection.hasToken}
              busy={busy}
              onSave={(token) =>
                void act(async () => {
                  await setToken(connection.id, token);
                  setReplacing(false);
                  setStatus("untested");
                })
              }
            />
          )}
          {error && (
            <p role="alert" className={form.error}>
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** A new token for a saved connection. The saved one is never shown: only replaced or removed. */
function TokenField({ hasToken, busy, onSave }: { hasToken: boolean; busy: boolean; onSave: (token: string | null) => void }) {
  const [token, setTokenText] = useState("");
  return (
    <div className={[styles.full, form.field].join(" ")}>
      <label className={form.field}>
        <span className={form.label}>New token</span>
        <input className={form.input} type="password" autoComplete="off" value={token} onChange={(e) => setTokenText(e.target.value)} />
      </label>
      <div className={form.row}>
        <span className={form.hint}>Stored encrypted. Quillbert never shows it again.</span>
        {hasToken && (
          <button type="button" className={[form.ghost, styles.push].join(" ")} disabled={busy} onClick={() => onSave(null)}>
            Remove token
          </button>
        )}
        <button type="button" className={[form.secondary, hasToken ? "" : styles.push].join(" ")} disabled={busy || !token.trim()} onClick={() => onSave(token.trim())}>
          Save token
        </button>
      </div>
    </div>
  );
}

const DESCRIPTION_HINT = "Quillbert reads this to decide when to ask this source.";

/** The GM's one line on what a source holds: the assistant's only clue besides the name. */
function DescriptionField({ saved, busy, onSave }: { saved: string | null; busy: boolean; onSave: (text: string | null) => void }) {
  const [text, setText] = useState(saved ?? "");
  const changed = text.trim() !== (saved ?? "");
  return (
    <div className={[styles.full, form.field].join(" ")}>
      <label className={form.field}>
        <span className={form.label}>What's in it</span>
        <input
          className={form.input}
          maxLength={MAX_DESCRIPTION}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Session notes, NPCs and places for Ashfall"
        />
      </label>
      <div className={form.row}>
        <span className={form.hint}>{DESCRIPTION_HINT}</span>
        {changed && (
          <button type="button" className={[form.secondary, styles.push].join(" ")} disabled={busy} onClick={() => onSave(text.trim() || null)}>
            Save
          </button>
        )}
      </div>
    </div>
  );
}

function hostOf(url: string) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** Adding a server app: address, token and consent, then Test, which pre-ticks the
 *  app's allowlisted read tools. */
function ConnectSheet({ entry, onClose }: { entry: CatalogEntry; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(entry.id === "custom" ? "" : entry.name);
  const [url, setUrl] = useState("");
  const [token, setToken] = useState("");
  const [description, setDescriptionText] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!consent) return;
    setBusy(true);
    setError(null);
    try {
      const created = await addConnection({
        name: name.trim(),
        url: url.trim(),
        token: token.trim() || null,
        consent,
        catalogId: entry.id === "custom" ? null : entry.id,
        description: description.trim() || null,
      });
      let ticked = 0;
      try {
        const tools = await testConnection(created.id);
        const picks = tools.filter((tool) => entry.allowedTools?.includes(tool.name) && tool.readOnly === true).map((tool) => tool.name);
        if (picks.length) await setTools(created.id, picks);
        ticked = picks.length;
      } catch (caught) {
        setError(`Saved, but the server didn't answer: ${failure(caught)} Test it again from the list.`);
      }
      void queryClient.invalidateQueries({ queryKey: connectionsKey });
      setDone(`Connected. ${ticked ? `${ticked} read tools ticked.` : "Tick the tools to use from the list."}`);
    } catch (caught) {
      setError(failure(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className={styles.scrim} onClick={onClose} aria-hidden />
      <div role="dialog" aria-modal="true" aria-label={`Connect ${entry.name}`} className={styles.sheet}>
        <div className={styles.sheetHead}>
          <SectionTitle>Connect {entry.name}</SectionTitle>
          <button type="button" className={form.ghost} onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <p className={form.hint}>{entry.setupHelp}</p>
        <form className={styles.sheetForm} onSubmit={submit}>
          <label className={form.field}>
            <span className={form.label}>Name</span>
            <input className={form.input} required value={name} onChange={(e) => setName(e.target.value)} placeholder="Ashfall vault" />
          </label>
          <label className={form.field}>
            <span className={form.label}>Server address</span>
            <input className={form.input} type="url" required value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://notes.example.com/mcp" />
          </label>
          <label className={form.field}>
            <span className={form.label}>
              Token <span className={form.optional}>(optional)</span>
            </span>
            <input className={form.input} type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} />
          </label>
          <label className={form.field}>
            <span className={form.label}>
              What's in it <span className={form.optional}>(optional)</span>
            </span>
            <input
              className={form.input}
              maxLength={MAX_DESCRIPTION}
              value={description}
              onChange={(e) => setDescriptionText(e.target.value)}
              placeholder="Session notes, NPCs and places for Ashfall"
            />
            <span className={form.hint}>{DESCRIPTION_HINT}</span>
          </label>
          <div className={styles.leaves}>
            <div className={styles.colTitle}>What leaves Quillbert</div>
            <p>
              <strong>Goes:</strong> your question, or a short search written from it, when Quillbert picks this source for a campaign it's switched on for.
            </p>
            <p>
              <strong>Stays:</strong> your notes, documents and chat history.
            </p>
          </div>
          <label className={styles.consent}>
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />I understand my questions are sent to this server.
          </label>
          {error && (
            <p role="alert" className={form.error}>
              {error}
            </p>
          )}
          {done && (
            <p role="status" className={form.ok}>
              {done}
            </p>
          )}
          <div className={form.row}>
            {done ? (
              <button type="button" className={form.primary} onClick={onClose}>
                Done
              </button>
            ) : (
              <button type="submit" className={form.primary} disabled={!consent || busy || !name.trim() || !url.trim()}>
                {busy ? "Connecting…" : "Test and connect"}
              </button>
            )}
          </div>
        </form>
      </div>
    </>
  );
}
