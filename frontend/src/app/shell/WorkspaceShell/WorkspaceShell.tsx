import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { AssistantPanel, type Message, type RunTool } from "../../../domains/assistant";
import type { Campaign } from "../../../domains/campaign";
import { ToastStack } from "../../../ui/components";
import { Header } from "../Header";
import { NavRail } from "../NavRail";
import { NAV_ITEMS } from "../navItems";
import { PanelResizer } from "../PanelResizer";
import { TabBar } from "../TabBar";
import { useLayoutMode, usePanelWidth, useShellStore } from "../store";
import styles from "./WorkspaceShell.module.css";

type WorkspaceShellProps = {
  campaign: Campaign;
  activeView: string;
  email: string | undefined;
  /** The address of a view in the open campaign. */
  pathOf: (id: string) => string;
  onSignOut: () => void;
  onAddDocuments: () => void;
  /** Runs a UI tool Quillbert called (ADR-0037). */
  onTool: RunTool;
  /** Asked before a new conversation replaces the open one; false keeps it. */
  onLeaveChat?: () => boolean;
  /** A talk's Keep in notes (ADR-0051); false when the NPC page could not take it. */
  onKeepInNotes?: (characterId: number, text: string) => boolean;
  /** Shown under a reply; `leave` closes the panel on a phone before the reply opens a page, `ask`
   *  sends a message to Quillbert. */
  replyExtra?: (message: Message, leave: () => void, ask?: (content: string) => void) => ReactNode;
  /** What stands beside a stored reply's Copy: saving it as a note, or that note (#91). */
  replyNote?: (message: Message, question: string, leave: () => void) => ReactNode;
  children: ReactNode;
};

export function WorkspaceShell({
  campaign,
  activeView,
  email,
  pathOf,
  onSignOut,
  onAddDocuments,
  onTool,
  onLeaveChat,
  onKeepInNotes,
  replyExtra,
  replyNote,
  children,
}: WorkspaceShellProps) {
  useLayoutMode();
  const mob = useShellStore((state) => state.mob);
  const panelOpen = useShellStore((state) => state.panelOpen);
  const openPanel = useShellStore((state) => state.openPanel);
  const closePanel = useShellStore((state) => state.closePanel);
  const setPanelSize = useShellStore((state) => state.setPanelSize);
  const { width, wide, canWiden } = usePanelWidth();
  const [resizing, setResizing] = useState(false);

  useEffect(() => {
    if (!panelOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closePanel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [panelOpen, closePanel]);

  return (
    <div
      className={[styles.shell, panelOpen && styles.panelOpen, resizing && styles.resizing].filter(Boolean).join(" ")}
      style={mob ? undefined : ({ "--panel-width": `${width}px` } as CSSProperties)}
    >
      <Header
        campaign={campaign}
        viewLabel={NAV_ITEMS.find((item) => item.id === activeView)?.label}
        email={email}
        onSignOut={onSignOut}
      />
      <NavRail active={activeView} pathOf={pathOf} />
      <main className={styles.main}>{children}</main>
      <ToastStack className={styles.toasts} />
      {mob && panelOpen && (
        <button
          type="button"
          className={styles.backdrop}
          aria-label="Close assistant"
          onClick={closePanel}
        />
      )}
      <aside className={styles.panelSlot}>
        {!mob && panelOpen && <PanelResizer onDragging={setResizing} />}
        {!mob && !panelOpen && (
          <div className={styles.rail}>
            <button type="button" className={styles.railSpark} onClick={openPanel} title="Open Quillbert (⌘K)" aria-label="Open Quillbert">
              ✦
            </button>
            <kbd className={styles.railKbd} aria-hidden>
              ⌘K
            </kbd>
            <button type="button" className={styles.railLabel} onClick={openPanel} tabIndex={-1}>
              <span>Ask Quillbert</span>
            </button>
          </div>
        )}
        <div className={styles.panelBody} aria-hidden={!panelOpen} inert={!panelOpen || undefined}>
          <AssistantPanel
            key={campaign.id}
            campaign={campaign}
            open={panelOpen}
            onOpen={openPanel}
            onClose={closePanel}
            wide={wide}
            onToggleWide={mob || !canWiden ? undefined : () => setPanelSize(wide ? "normal" : "wide")}
            // On a phone the sheet covers the library, so step aside to show the source.
            onLeave={() => {
              if (mob) closePanel();
            }}
            onAddDocuments={() => {
              if (mob) closePanel();
              onAddDocuments();
            }}
            replyExtra={
              replyExtra &&
              ((message, ask) =>
                replyExtra(
                  message,
                  () => {
                    // On a phone the sheet covers the page the reply opens.
                    if (mob) closePanel();
                  },
                  ask,
                ))
            }
            replyNote={
              replyNote &&
              ((message, question) =>
                replyNote(message, question, () => {
                  if (mob) closePanel();
                }))
            }
            onTool={onTool}
            onLeaveChat={onLeaveChat}
            onKeepInNotes={
              onKeepInNotes &&
              ((characterId, text) => {
                if (!onKeepInNotes(characterId, text)) return false;
                // On a phone the sheet covers the page the note opens on.
                if (mob) closePanel();
                return true;
              })
            }
          />
        </div>
      </aside>
      <TabBar active={activeView} pathOf={pathOf} />
      {mob && !panelOpen && (
        <button type="button" className={styles.fab} onClick={openPanel} aria-label="Open Quillbert">
          ✦
        </button>
      )}
    </div>
  );
}
