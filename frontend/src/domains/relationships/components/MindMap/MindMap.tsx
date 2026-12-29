import { useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useMemo, useState, useSyncExternalStore, type CSSProperties } from "react";
import { useSearchParams } from "react-router";
import { ApiError } from "../../../../lib/api";
import { useStorePlace } from "../../../../lib/place";
import { PlaceLink } from "../../../../lib/PlaceLink";
import { useScreenView } from "../../../../lib/screenView";
import { Combobox, PageTitle } from "../../../../ui/components";
import { RELATIONSHIP_TONE, RELATIONSHIPS } from "../../../cast";
import { QUEST_STATUSES, STATUS_LABEL, type QuestStatus } from "../../../quests";
import { graphKey, saveSpots, useGraph } from "../../api/graph";
import { useRecords } from "../../api/records";
import { editForm, hasTypedForm, newForm, setForm, useConnectionForms } from "../../model/form";
import { useConnectionInbox } from "../../model/fromChat";
import { connectionWords, linesOf, linksOf, nodeLine, type Graph, type GraphNode, type Line, type Spot } from "../../model/graph";
import { bringToMap, focusIn, focusOn, mapPlaceOf, MIND_MAP, mindMapPlace, toggleShown, useMindMap } from "../../model/mindMap";
import { between, kindLabel, placeOf, REF_TYPES, refKey, sameRef, type Ref, type RefType } from "../../model/types";
import { Connections } from "../Connections";
import styles from "./MindMap.module.css";
import { RecordIcon } from "./RecordIcon";

const Board = lazy(() => import("./Board"));

const CHIP: Record<RefType, string> = { character: "Characters", faction: "Factions", quest: "Quests", region: "Places" };
const EMPTY: Graph = { nodes: [], connections: [], links: [] };

const PHONE = "(max-width: 900px)";
const media = () => (typeof window.matchMedia === "function" ? window.matchMedia(PHONE) : null);
const onPhoneChange = (changed: () => void) => {
  const query = media();
  query?.addEventListener("change", changed);
  return () => query?.removeEventListener("change", changed);
};
const usePhone = () => useSyncExternalStore(onPhoneChange, () => media()?.matches ?? false);

type MindMapProps = { campaignId: string };

/** How everyone and everything in the campaign connects (#304, ADR-0050). Wide screens get the free
 *  board; a phone gets one record at a time with the list of its connections. */
export function MindMap({ campaignId }: MindMapProps) {
  const asked = focusIn(useSearchParams()[0].get("focus"));
  useStorePlace({
    here: mapPlaceOf(asked),
    arrive: () => {
      const { focus } = useMindMap.getState();
      if (!asked) focusOn(null);
      else if (!focus || !sameRef(focus, asked)) bringToMap(asked);
      return true;
    },
    now: mindMapPlace,
    // Looking from record to record is one visit to the map.
    replace: () => true,
  });
  const queryClient = useQueryClient();
  const phone = usePhone();
  const query = useGraph(campaignId);
  const graph = query.data ?? EMPTY;
  const { focus: focusRef, shown, status, at } = useMindMap();
  const drafts = useConnectionInbox((state) => state.drafts);
  const forms = useConnectionForms((state) => state.forms);
  const [search, setSearch] = useState("");
  const [found, setFound] = useState(0);
  // Choosing the first record of a new connection.
  const [starting, setStarting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // A record made from the chat while the map is open: the lists learn of it first.
  const records = useRecords(campaignId);
  const known = useMemo(() => new Set(graph.nodes.map(refKey)), [graph]);
  const missing = query.data !== undefined && records !== null && [...records.keys()].some((key) => !known.has(key));
  const { refetch } = query;
  useEffect(() => {
    if (missing) void refetch();
  }, [missing, refetch]);

  const visible = useMemo(
    () => graph.nodes.filter((node) => shown.includes(node.type) && (node.type !== "quest" || !status || node.status === status)),
    [graph, shown, status],
  );
  const visibleKeys = useMemo(() => new Set(visible.map(refKey)), [visible]);
  const focus = (focusRef && visible.find((node) => sameRef(node, focusRef))) || null;
  const focusKey = focus && refKey(focus);

  const lines = useMemo(() => {
    const unsaved: Line[] = Object.entries(drafts)
      .filter(([, draft]) => draft.campaignId === campaignId && !between(graph.connections, draft.from, draft.to))
      .map(([origin, { from, to, kind, label }]) => ({ id: `draft ${origin}`, source: from, target: to, kind, words: `${connectionWords(kind, label)} (draft)`, draft: true }));
    for (const node of graph.nodes) {
      const form = forms[refKey(node)];
      const other = form && form.connectionId === null && graph.nodes.find((each) => refKey(each) === form.other);
      if (other) unsaved.push({ id: `form ${refKey(node)}`, source: node, target: other, kind: form.kind, words: `${connectionWords(form.kind, form.label)} (not saved)`, draft: true });
    }
    return [...linesOf(graph), ...unsaved].filter(({ source, target }) => visibleKeys.has(refKey(source)) && visibleKeys.has(refKey(target)));
  }, [graph, drafts, forms, campaignId, visibleKeys]);

  const wanted = search.trim().toLowerCase();
  const matches = useMemo(() => (wanted ? visible.filter((node) => node.name.toLowerCase().includes(wanted)) : []), [visible, wanted]);
  const lit = useMemo(() => {
    if (wanted) return new Set(matches.map(refKey));
    if (!focusKey) return null;
    const near = new Set([focusKey]);
    for (const { source, target } of lines) {
      if (refKey(source) === focusKey) near.add(refKey(target));
      if (refKey(target) === focusKey) near.add(refKey(source));
    }
    return near;
  }, [wanted, matches, focusKey, lines]);
  const isLit = useMemo(
    () =>
      ({ source, target }: Line) =>
        wanted ? Boolean(lit?.has(refKey(source)) && lit.has(refKey(target))) : !focusKey || refKey(source) === focusKey || refKey(target) === focusKey,
    [wanted, lit, focusKey],
  );

  const everything = shown.length === REF_TYPES.length && !status;
  useScreenView({ page: MIND_MAP, recordId: focus?.id ?? null, recordType: focus?.type ?? null, filter: everything ? null : [...shown, status].filter(Boolean).join(",") });

  const pick = (ref: Ref | null) => {
    setNotice(null);
    setStarting(false);
    focusOn(ref);
  };
  const nameOf = (ref: Ref) => graph.nodes.find((node) => sameRef(node, ref))?.name ?? "that record";
  const draw = (from: Ref, to: Ref) => {
    pick(from);
    if (hasTypedForm(from)) return setNotice(`Save or cancel the connection you started on ${nameOf(from)} first.`);
    const saved = between(graph.connections, from, to);
    setForm(from, saved ? editForm(saved) : newForm(refKey(to)));
  };
  const openLine = ({ source, target, connection, draft }: Line) => {
    // Stay on the record in focus when the line is one of its own.
    const self = focus && sameRef(target, focus) ? target : source;
    pick(self);
    if (connection && !draft && !hasTypedForm(self)) setForm(self, editForm(connection));
  };
  const add = () => {
    setNotice(null);
    if (!focus) return setStarting(true);
    if (!hasTypedForm(focus)) setForm(focus, newForm());
  };
  const arrange = async (spots: Record<string, Spot>) => {
    setNotice(null);
    // A read under way would bring the old places back.
    await queryClient.cancelQueries({ queryKey: graphKey(campaignId) });
    queryClient.setQueryData<Graph>(graphKey(campaignId), (old) => old && { ...old, nodes: old.nodes.map((node) => ({ ...node, spot: spots[refKey(node)] ?? node.spot })) });
    try {
      await saveSpots(
        campaignId,
        graph.nodes.flatMap((node) => (spots[refKey(node)] ? [{ type: node.type, id: node.id, ...spots[refKey(node)] }] : [])),
      );
    } catch (failure) {
      setNotice(`Your arrangement was not saved. ${failure instanceof ApiError ? failure.message : "Check your connection and move a card to try again."}`);
    }
  };

  const details = focus && (
    <>
      <div className={styles.about}>
        <h2 className={styles.name}>{focus.name}</h2>
        <p className={styles.quietText}>{nodeLine(focus)}</p>
        <PlaceLink to={placeOf(focus)} className={styles.button}>
          Open page
        </PlaceLink>
      </div>
      <Connections key={focusKey} campaignId={campaignId} type={focus.type} id={focus.id} links={linksOf(graph, focus)} onPick={bringToMap} />
    </>
  );
  const chooseFirst = (
    <div className={styles.about}>
      <label htmlFor="mind-map-first" className={styles.name}>
        New connection
      </label>
      <p className={styles.quietText}>Pick the first record, then what it connects to.</p>
      <Combobox
        id="mind-map-first"
        value=""
        placeholder="Character, faction, quest or place"
        options={graph.nodes.map((node) => ({ value: refKey(node), label: node.name, group: CHIP[node.type] }))}
        onChange={(key) => {
          const first = graph.nodes.find((node) => refKey(node) === key);
          if (!first) return;
          setStarting(false);
          bringToMap(first);
          if (!hasTypedForm(first)) setForm(first, newForm());
        }}
      />
      <button type="button" className={styles.button} onClick={() => setStarting(false)}>
        Cancel
      </button>
    </div>
  );

  return (
    <div className={styles.view}>
      <header className={styles.top}>
        <PageTitle>Mind map</PageTitle>
        {/* On a phone the picked record needs the room. */}
        <div className={styles.filters} hidden={phone && focus !== null && !wanted} role="group" aria-label="Show on the map">
          {REF_TYPES.map((type) => (
            <button key={type} type="button" className={styles.chip} aria-pressed={shown.includes(type)} onClick={() => toggleShown(type)}>
              <RecordIcon type={type} size={15} />
              {CHIP[type]}
            </button>
          ))}
          {shown.includes("quest") && (
            <select className={styles.status} aria-label="Quests to show" value={status ?? ""} onChange={(event) => useMindMap.setState({ status: (event.target.value || null) as QuestStatus | null })}>
              <option value="">Quests of any status</option>
              {QUEST_STATUSES.map((each) => (
                <option key={each} value={each}>
                  {STATUS_LABEL[each]} quests
                </option>
              ))}
            </select>
          )}
        </div>
        <form
          className={styles.tools}
          onSubmit={(event) => {
            event.preventDefault();
            if (matches.length === 1) {
              pick(matches[0]);
              setSearch("");
            }
            if (matches.length) setFound(found + 1);
          }}
        >
          <input type="search" className={styles.search} aria-label="Search the map" placeholder="Search the map" value={search} onChange={(event) => setSearch(event.target.value)} />
          <button type="button" className={styles.gold} disabled={graph.nodes.length < 2} onClick={add}>
            Add connection
          </button>
        </form>
      </header>
      {notice && (
        <p className={styles.notice} role="alert">
          {notice}
        </p>
      )}
      {query.error && !query.data ? (
        <div className={styles.empty} role="alert">
          <p>The mind map could not be loaded. {query.error instanceof ApiError ? query.error.message : "Check your connection and try again."}</p>
          <button type="button" className={styles.button} onClick={() => void query.refetch()}>
            Try again
          </button>
        </div>
      ) : !query.data ? (
        <p className={styles.quietText}>Loading the map…</p>
      ) : graph.nodes.length === 0 ? (
        <div className={styles.empty}>
          <p>Nothing to map yet. Add characters, factions, quests or places, and they show up here ready to connect.</p>
          <PlaceLink to="npcs" className={styles.button}>
            Go to NPCs
          </PlaceLink>
        </div>
      ) : (
        <>
          {lines.length === 0 && everything && (
            <p className={styles.hint}>{phone ? "Nothing is connected yet. Pick a record and choose Add to make the first connection." : "Nothing is connected yet. Drag from the dot on one card to another card, or pick a card and choose Add."}</p>
          )}
          {phone ? (
            <div className={styles.phone}>
              {starting ? (
                chooseFirst
              ) : focus && !wanted ? (
                <>
                  <button type="button" className={styles.back} onClick={() => pick(null)}>
                    All records
                  </button>
                  {details}
                </>
              ) : (
                <RecordList nodes={wanted ? matches : visible} lines={lines} onPick={(node) => (setSearch(""), pick(node))} />
              )}
            </div>
          ) : (
            <div className={styles.work}>
              <div className={styles.canvas}>
                <Suspense fallback={<p className={styles.quietText}>Loading the map…</p>}>
                  <Board
                    nodes={graph.nodes}
                    shown={visibleKeys}
                    lines={lines}
                    focus={focusKey}
                    lit={lit}
                    isLit={isLit}
                    at={`${at}/${found}`}
                    onFocus={pick}
                    onDraw={draw}
                    onOpenLine={openLine}
                    onArrange={(spots) => void arrange(spots)}
                  />
                </Suspense>
                {wanted && matches.length === 0 && (
                  <p className={styles.nothing} role="status">
                    Nothing on the map matches “{search.trim()}”.
                  </p>
                )}
              </div>
              <aside className={styles.side} aria-label={focus ? `About ${focus.name}` : "About the map"}>
                {starting ? chooseFirst : (details ?? <Legend />)}
              </aside>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Legend() {
  return (
    <>
      <div className={styles.about}>
        <h2 className={styles.name}>Pick a card</h2>
        <p className={styles.quietText}>You see who and what it is connected to. Drag a card to move it, or drag from the dot on its edge to another card to connect the two.</p>
      </div>
      <ul className={styles.legend} aria-label="Kinds of connection">
        {RELATIONSHIPS.map((kind) => (
          <li key={kind} style={{ "--tone": RELATIONSHIP_TONE[kind] } as CSSProperties}>
            {kindLabel(kind)}
          </li>
        ))}
        <li className={styles.fieldKey}>Set on the quest or place itself</li>
        <li className={styles.draftKey}>Not saved yet</li>
      </ul>
    </>
  );
}

function RecordList({ nodes, lines, onPick }: { nodes: GraphNode[]; lines: Line[]; onPick: (node: GraphNode) => void }) {
  const count = (node: GraphNode) => lines.filter(({ source, target, draft }) => !draft && (sameRef(source, node) || sameRef(target, node))).length;
  if (nodes.length === 0) return <p className={styles.quietText}>Nothing matches.</p>;
  return (
    <ul className={styles.records}>
      {nodes.map((node) => {
        const links = count(node);
        return (
          <li key={refKey(node)}>
            <button type="button" onClick={() => onPick(node)}>
              <RecordIcon type={node.type} size={18} />
              <span>
                <span className={styles.recordName}>{node.name}</span> <span className={styles.quietText}>{nodeLine(node)}</span>
              </span>
              <span className={styles.count}>{links === 1 ? "1 connection" : `${links} connections`}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
