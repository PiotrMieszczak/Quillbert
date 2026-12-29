import {
  BaseEdge,
  ConnectionLineType,
  ConnectionMode,
  Controls,
  EdgeLabelRenderer,
  Handle,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/base.css";
import { memo, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { RELATIONSHIP_TONE } from "../../../cast";
import { nodeLine, type GraphNode, type Line, type Spot } from "../../model/graph";
import { CARD, placeCards } from "../../model/layout";
import { refKey, type Ref } from "../../model/types";
import styles from "./MindMap.module.css";
import { RecordIcon } from "./RecordIcon";

type BoardProps = {
  /** Every record, so a filtered one keeps its place; `shown` holds the keys drawn now. */
  nodes: GraphNode[];
  shown: Set<string>;
  /** The lines between records that are drawn. */
  lines: Line[];
  focus: string | null;
  /** The cards that stand out; null when all do. */
  lit: Set<string> | null;
  isLit: (line: Line) => boolean;
  /** Changes when the lit cards should move into view. */
  at: string;
  onFocus: (ref: Ref | null) => void;
  onDraw: (from: Ref, to: Ref) => void;
  onOpenLine: (line: Line) => void;
  /** Every card's place, once the GM has moved one. */
  onArrange: (spots: Record<string, Spot>) => void;
};

type CardNode = Node<{ record: GraphNode; dim: boolean }, "card">;
type LineEdge = Edge<{ line: Line; dim: boolean; loud: boolean }, "line">;

const CARD_HANDLE = "card";
const HANDLES: CardNode["handles"] = [
  // The whole card takes a line; the dot on its edge starts one.
  { id: CARD_HANDLE, type: "source", position: Position.Left, x: 0, y: 0, width: CARD.width, height: CARD.height },
  { id: "draw", type: "source", position: Position.Right, x: CARD.width - 9, y: CARD.height / 2 - 9, width: 18, height: 18 },
];

const Card = memo(function Card({ data: { record, dim }, selected }: NodeProps<CardNode>) {
  const { type, name, isPlayer, relationship } = record;
  return (
    <div
      className={[styles.card, styles[type], isPlayer && styles.player, selected && styles.selected, dim && styles.dim].filter(Boolean).join(" ")}
      style={{ "--tone": relationship ? RELATIONSHIP_TONE[relationship] : undefined } as CSSProperties}
      title={name}
    >
      <span className={styles.face} aria-hidden>
        {type === "character" ? [...name][0]?.toUpperCase() : <RecordIcon type={type} />}
      </span>
      <span className={styles.cardName}>{name}</span>
      <Handle id={CARD_HANDLE} type="source" position={Position.Left} isConnectableStart={false} className={styles.drop} />
      <Handle id="draw" type="source" position={Position.Right} className={styles.draw} />
    </div>
  );
});

/** Straight, from the middle of one card to the middle of the other, under both. */
const Join = memo(function Join({ id, sourceX, sourceY, targetX, targetY, data }: EdgeProps<LineEdge>) {
  if (!data) return null;
  const { line, dim, loud } = data;
  const [fromX, toX] = [sourceX + CARD.width / 2, targetX + CARD.width / 2];
  const tone = { "--tone": line.kind ? RELATIONSHIP_TONE[line.kind] : undefined } as CSSProperties;
  const state = [!line.kind && styles.field, line.draft && styles.draft, dim && styles.dim, loud && styles.loud].filter(Boolean).join(" ");
  return (
    <>
      <BaseEdge id={id} path={`M${fromX},${sourceY}L${toX},${targetY}`} interactionWidth={18} className={`${styles.line} ${state}`} style={tone} />
      <EdgeLabelRenderer>
        <span className={`${styles.words} ${state}`} style={{ ...tone, transform: `translate(-50%, -50%) translate(${(fromX + toX) / 2}px, ${(sourceY + targetY) / 2}px)` }}>
          {line.words}
        </span>
      </EdgeLabelRenderer>
    </>
  );
});

const nodeTypes = { card: Card };
const edgeTypes = { line: Join };
const NEVER = null;
const reduced = () => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The free board (ADR-0049): cards the GM puts where they like, and lines between them. Its own
 *  file, so React Flow and d3-force load only when the map opens on a screen wide enough. */
export default function Board(props: BoardProps) {
  return (
    <ReactFlowProvider>
      <Flow {...props} />
    </ReactFlowProvider>
  );
}

function Flow({ nodes, shown, lines, focus, lit, isLit, at, onFocus, onDraw, onOpenLine, onArrange }: BoardProps) {
  const flow = useReactFlow<CardNode, LineEdge>();
  const place = (known: Record<string, Spot>) =>
    placeCards(
      nodes.map((node) => ({ key: refKey(node), spot: known[refKey(node)] ?? node.spot })),
      lines.map(({ source, target }) => ({ source: refKey(source), target: refKey(target) })),
    );
  // Where every card is now. A record that arrives while the map is open is placed among the
  // others, which stay where they are.
  const [spots, setSpots] = useState(() => place({}));
  if (nodes.some((node) => !spots[refKey(node)])) setSpots(place(spots));

  const [drawing, setDrawing] = useState(false);
  const [close, setClose] = useState(false);

  const cards = useMemo(
    () =>
      nodes.filter((node) => shown.has(refKey(node))).map((record): CardNode => {
        const id = refKey(record);
        return {
          id,
          type: "card",
          position: { x: 0, y: 0 },
          width: CARD.width,
          height: CARD.height,
          // Known from the start, so React Flow can move the view without waiting to measure.
          measured: CARD,
          handles: HANDLES,
          selected: id === focus,
          data: { record, dim: lit !== null && !lit.has(id) },
          ariaLabel: `${record.name}, ${nodeLine(record)}`,
          ariaRole: "button",
        };
      }),
    [nodes, shown, focus, lit],
  );
  // A card keeps its object while nothing about it changes, so moving one redraws only that one.
  const [drawn, setDrawn] = useState<{ cards: CardNode[]; spots: Record<string, Spot>; placed: CardNode[] }>({ cards: [], spots: {}, placed: [] });
  let { placed } = drawn;
  if (drawn.cards !== cards || drawn.spots !== spots) {
    placed = cards.map((card, index) => {
      const before = drawn.cards === cards ? drawn.placed[index] : undefined;
      const position = spots[card.id] ?? card.position;
      return before && before.position === position ? before : { ...card, position };
    });
    setDrawn({ cards, spots, placed });
  }

  const edges = useMemo(
    () =>
      lines.map((line): LineEdge => {
        const on = isLit(line);
        return {
          id: line.id,
          type: "line",
          source: refKey(line.source),
          target: refKey(line.target),
          sourceHandle: CARD_HANDLE,
          targetHandle: CARD_HANDLE,
          focusable: false,
          data: { line, dim: !on, loud: line.draft === true || (lit !== null && on) },
        };
      }),
    [lines, isLit, lit],
  );

  const view = useMemo(() => ({ nodes: lit ? [...lit].map((id) => ({ id })) : undefined, padding: "7%" as const, maxZoom: 1.1 }), [lit]);
  const seen = useRef(at);
  useEffect(() => {
    if (seen.current === at) return;
    seen.current = at;
    void flow.fitView({ ...view, duration: reduced() ? 0 : 350 });
  }, [at, view, flow]);

  // Saved once the card is let go, or after the last press of an arrow key.
  const latest = useRef({ spots, onArrange });
  useEffect(() => {
    latest.current = { spots, onArrange };
  });
  const timer = useRef<number | null>(null);
  const save = () => {
    if (timer.current === null) return;
    window.clearTimeout(timer.current);
    timer.current = null;
    latest.current.onArrange(latest.current.spots);
  };
  useEffect(() => save, []);

  return (
    <ReactFlow
      className={[styles.flow, drawing && styles.drawing, close && styles.close].filter(Boolean).join(" ")}
      nodes={placed}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      onNodesChange={(changes) => {
        const moved: Record<string, Spot> = {};
        let next: string | null | undefined;
        for (const change of changes) {
          if (change.type === "position" && change.position) moved[change.id] = change.position;
          if (change.type === "position" && !change.dragging) {
            if (timer.current !== null) window.clearTimeout(timer.current);
            timer.current = window.setTimeout(save, 400);
          }
          if (change.type === "select" && (change.selected || (next === undefined && change.id === focus))) next = change.selected ? change.id : null;
        }
        if (Object.keys(moved).length) setSpots((before) => ({ ...before, ...moved }));
        if (next !== undefined) onFocus(nodes.find((node) => refKey(node) === next) ?? null);
      }}
      onPaneClick={() => onFocus(null)}
      onEdgeClick={(_, edge) => edge.data && onOpenLine(edge.data.line)}
      onConnectStart={() => setDrawing(true)}
      onConnectEnd={() => setDrawing(false)}
      onConnect={({ source, target }) => {
        const [from, to] = [source, target].map((id) => nodes.find((node) => refKey(node) === id));
        if (from && to && from !== to) onDraw(from, to);
      }}
      onViewportChange={({ zoom }) => setClose(zoom >= 0.55)}
      connectionMode={ConnectionMode.Loose}
      connectionLineType={ConnectionLineType.Straight}
      connectionLineStyle={{ stroke: "var(--accent)", strokeWidth: 2, strokeDasharray: "7 6" }}
      fitView
      fitViewOptions={view}
      minZoom={0.15}
      maxZoom={1.75}
      selectNodesOnDrag={false}
      elevateNodesOnSelect={false}
      deleteKeyCode={NEVER}
      selectionKeyCode={NEVER}
      multiSelectionKeyCode={NEVER}
      ariaLabelConfig={{ "node.a11yDescription.default": "Press Enter to see its connections, and the arrow keys to move the card once it is picked." }}
    >
      <Controls showInteractive={false} fitViewOptions={{ padding: "5%", maxZoom: 1.1 }} />
    </ReactFlow>
  );
}
