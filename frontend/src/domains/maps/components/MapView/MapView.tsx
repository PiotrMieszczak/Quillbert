import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type FormEvent, type KeyboardEvent, type PointerEvent } from "react";
import { KeepScale, TransformComponent, TransformWrapper } from "react-zoom-pan-pinch";
import { ApiError } from "../../../../lib/api";
import { Combobox } from "../../../../ui/components";
import {
  deleteMap,
  deleteMarker,
  mapsKey,
  renameMap,
  saveMarker,
  uploadMapImage,
  useMapImage,
  useMarkers,
  useTags,
} from "../../api/maps";
import { ICONS } from "../../model/icons";
import {
  MAP_IMAGE_MAX_BYTES,
  MAP_IMAGE_TYPES,
  aspectChanged,
  toFraction,
  withTag,
  type MapSummary,
  type Marker,
  type TargetType,
} from "../../model/types";
import styles from "./MapView.module.css";

/** A record a marker may link to. Maps are added here; characters and factions come from the screen. */
export type LinkOption = { type: TargetType; id: number; name: string };

type Props = {
  campaignId: string;
  map: MapSummary;
  links: LinkOption[];
  onOpenMap: (id: number) => void;
  onClose: () => void;
};

// Plain class the pan-zoom library matches to leave pins alone; CSS-module names are hashed.
const PIN = "mapPin";
const STEP = 0.01;
/** What a marker can link to, in the order the picker lists it. */
const LINK_GROUPS: { type: TargetType; group: string }[] = [
  { type: "character", group: "Characters" },
  { type: "faction", group: "Factions" },
  { type: "map", group: "Maps" },
];

const Icon = ({ name }: { name: string | null }) => (
  <svg viewBox="0 0 512 512" aria-hidden="true">
    <path fill="currentColor" d={ICONS[name ?? "pin"] ?? ICONS.pin} />
  </svg>
);

const message = (error: unknown) => (error instanceof ApiError ? error.message : "Check your connection and try again.");

export function MapView({ campaignId, map, links, onOpenMap, onClose }: Props) {
  const queryClient = useQueryClient();
  const markers = useMarkers(campaignId, map.id);
  const known = useTags(campaignId);
  const image = useMapImage(map.imageUrl);
  const [selected, setSelected] = useState<number | null>(null);
  const [placing, setPlacing] = useState(false);
  const [filter, setFilter] = useState<Set<string>>(new Set());
  // The pin being dragged, drawn here until the server has its new place.
  const [drag, setDrag] = useState<{ id: number; x: number; y: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const press = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const justDragged = useRef(false);
  // Where arrow keys have moved a pin to, ahead of the server. One save runs at a time and
  // the next sends wherever the keys got to meanwhile, so a held key never moves from a stale place.
  const nudge = useRef<{ id: number; x: number; y: number; saving: boolean } | null>(null);

  // `deleted` names a map just deleted: its markers must not refetch, they would 404.
  // Otherwise everything does: the map list's own key has no third part, so it must not be compared.
  const run = async <T,>(action: () => Promise<T>, deleted?: number) => {
    try {
      setError(null);
      const result = await action();
      await queryClient.invalidateQueries({ queryKey: mapsKey(campaignId), predicate: (query) => deleted === undefined || query.queryKey[2] !== deleted });
      // Marker text is a campaign document (ADR-0034); the library list changes with it.
      void queryClient.invalidateQueries({ queryKey: ["documents", campaignId] });
      return result;
    } catch (failure) {
      setError(message(failure));
      return undefined;
    }
  };

  const fractionAt = (clientX: number, clientY: number) =>
    toFraction(clientX, clientY, imageRef.current!.getBoundingClientRect());

  const place = async (clientX: number, clientY: number) => {
    setPlacing(false);
    const created = await run(() => saveMarker(campaignId, map.id, null, { ...fractionAt(clientX, clientY), title: "New marker" }));
    if (created) setSelected(created.id);
  };

  const placeAtCentre = (event: KeyboardEvent) => {
    if (!placing || event.key !== "Enter" || event.target !== event.currentTarget) return;
    const box = viewRef.current!.getBoundingClientRect();
    void place(box.left + box.width / 2, box.top + box.height / 2);
  };

  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (!MAP_IMAGE_TYPES.includes(file.type)) return setError("A map image must be a PNG, JPEG or WebP.");
    if (file.size > MAP_IMAGE_MAX_BYTES) return setError("A map image can be at most 25 MB.");
    const old = imageRef.current;
    if (old?.naturalWidth) {
      const next = await createImageBitmap(file);
      const changed = aspectChanged({ width: old.naturalWidth, height: old.naturalHeight }, next);
      next.close();
      const warning = "This image has a different shape. Markers keep their relative place and may no longer sit on their features. Replace it anyway?";
      if (changed && !window.confirm(warning)) return;
    }
    await run(() => uploadMapImage(campaignId, map.id, file));
  };

  const remove = async () => {
    if (!window.confirm(`Delete the map "${map.name}" and its markers?`)) return;
    if ((await run(() => deleteMap(campaignId, map.id), map.id)) !== undefined) onClose();
  };

  const mapTags = [...new Set((markers.data ?? []).flatMap((marker) => marker.tags))].sort();
  // Only tags still on this map filter: a tag removed from its last marker must not hide everything.
  const active = mapTags.filter((tag) => filter.has(tag));
  const shown = (markers.data ?? []).filter((marker) => active.length === 0 || marker.tags.some((tag) => active.includes(tag)));
  const current = markers.data?.find((marker) => marker.id === selected) ?? null;

  const saveNudge = async (held: NonNullable<typeof nudge.current>): Promise<void> => {
    held.saving = true;
    const sent = { x: held.x, y: held.y };
    const saved = await run(() => saveMarker(campaignId, map.id, held.id, sent));
    // Another pin's keys took over; its own save loop owns the overlay now.
    if (nudge.current !== held) return;
    if (saved !== undefined && (held.x !== sent.x || held.y !== sent.y)) return saveNudge(held);
    nudge.current = null;
    setDrag(null);
  };

  const pinHandlers = (marker: Marker) => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      event.currentTarget.setPointerCapture(event.pointerId);
      press.current = { id: marker.id, x: event.clientX, y: event.clientY, moved: false };
    },
    onPointerMove: (event: PointerEvent<HTMLButtonElement>) => {
      const held = press.current;
      if (!held || held.id !== marker.id) return;
      // A few pixels of slack, so a click with a shaky hand is still a click.
      if (!held.moved && Math.hypot(event.clientX - held.x, event.clientY - held.y) < 4) return;
      held.moved = true;
      setDrag({ id: marker.id, ...fractionAt(event.clientX, event.clientY) });
    },
    onPointerUp: () => {
      const held = press.current;
      press.current = null;
      if (!held?.moved || !drag) return;
      justDragged.current = true;
      void run(() => saveMarker(campaignId, map.id, marker.id, { x: drag.x, y: drag.y })).finally(() => setDrag(null));
    },
    onClick: (event: { stopPropagation: () => void }) => {
      event.stopPropagation();
      if (justDragged.current) {
        justDragged.current = false;
        return;
      }
      setSelected(marker.id);
    },
    onKeyDown: (event: KeyboardEvent) => {
      const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
      if (!move) return;
      event.preventDefault();
      event.stopPropagation();
      const by = STEP * (event.shiftKey ? 5 : 1);
      const clamp = (value: number) => Math.min(1, Math.max(0, value));
      const held = nudge.current?.id === marker.id ? nudge.current : { id: marker.id, x: marker.x, y: marker.y, saving: false };
      held.x = clamp(held.x + move[0] * by);
      held.y = clamp(held.y + move[1] * by);
      nudge.current = held;
      setDrag({ id: held.id, x: held.x, y: held.y });
      if (!held.saving) void saveNudge(held);
    },
  });

  return (
    <div className={styles.view}>
      <header className={styles.header}>
        <button type="button" className={styles.ghost} onClick={onClose}>
          All maps
        </button>
        <input
          key={map.name}
          className={styles.name}
          aria-label="Map name"
          defaultValue={map.name}
          onBlur={(event) => {
            const name = event.target.value.trim();
            if (name && name !== map.name) void run(() => renameMap(campaignId, map.id, name));
          }}
        />
        <label className={styles.ghost}>
          {map.imageUrl ? "Replace image" : "Upload image"}
          <input
            type="file"
            className={styles.file}
            accept={MAP_IMAGE_TYPES.join(",")}
            onChange={(event) => {
              void upload(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </label>
        <button type="button" className={styles.primary} aria-pressed={placing} disabled={!image.data} onClick={() => setPlacing(!placing)}>
          {placing ? "Click the map…" : "Add marker"}
        </button>
        <button type="button" className={styles.danger} onClick={() => void remove()}>
          Delete map
        </button>
      </header>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}

      <div className={styles.layout}>
        <div
          ref={viewRef}
          className={styles.viewport}
          data-placing={placing || undefined}
          tabIndex={placing ? 0 : undefined}
          aria-label={placing ? "Map. Press Enter to place the marker at the centre of the view." : undefined}
          onKeyDown={placeAtCentre}
        >
          {image.data ? (
            <TransformWrapper
              minScale={0.2}
              maxScale={12}
              centerOnInit
              limitToBounds={false}
              doubleClick={{ disabled: true }}
              panning={{ disabled: placing, excluded: [PIN] }}
              keyboard={{ disabled: false, excluded: [PIN] }}
            >
              {({ zoomIn, zoomOut, resetTransform }) => (
                <>
                  <div className={styles.zoom}>
                    <button type="button" aria-label="Zoom in" onClick={() => zoomIn()}>
                      +
                    </button>
                    <button type="button" aria-label="Zoom out" onClick={() => zoomOut()}>
                      −
                    </button>
                    <button type="button" aria-label="Reset zoom" onClick={() => resetTransform()}>
                      ⟲
                    </button>
                  </div>
                  <TransformComponent wrapperClass={styles.wrapper}>
                    <div className={styles.sheet} onClick={(event) => placing && void place(event.clientX, event.clientY)}>
                      <img ref={imageRef} src={image.data} alt={`Map of ${map.name}`} draggable={false} />
                      {shown.map((marker) => {
                        const at = drag?.id === marker.id ? drag : marker;
                        return (
                          // Computed position and colour: the inline styles ADR-0004 allows.
                          <div key={marker.id} className={styles.anchor} style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%` }}>
                            <KeepScale>
                              <button
                                type="button"
                                className={`${styles.pin} ${PIN}`}
                                style={marker.color ? { background: marker.color } : undefined}
                                aria-label={`Marker: ${marker.title}`}
                                aria-current={marker.id === selected || undefined}
                                title={marker.title}
                                {...pinHandlers(marker)}
                              >
                                <Icon name={marker.icon} />
                              </button>
                            </KeepScale>
                          </div>
                        );
                      })}
                    </div>
                  </TransformComponent>
                </>
              )}
            </TransformWrapper>
          ) : (
            <p className={styles.empty}>
              {map.imageUrl ? (image.isError ? "The map image could not be loaded." : "Loading the map…") : "Upload an image to start placing markers."}
            </p>
          )}
        </div>

        <aside className={styles.side}>
          {current ? (
            <MarkerEditor
              key={current.id}
              marker={current}
              known={known.data ?? []}
              links={links}
              onOpenMap={onOpenMap}
              onClose={() => setSelected(null)}
              onSave={(fields) => run(() => saveMarker(campaignId, map.id, current.id, fields))}
              onDelete={() => run(() => deleteMarker(campaignId, map.id, current.id))}
            />
          ) : (
            <TagFilter
              tags={mapTags}
              active={active}
              onToggle={(tag) => {
                const next = new Set(active);
                if (!next.delete(tag)) next.add(tag);
                setFilter(next);
              }}
            />
          )}
        </aside>
      </div>
    </div>
  );
}

type EditorProps = {
  marker: Marker;
  /** Tags already used in the campaign, offered while typing. */
  known: string[];
  links: LinkOption[];
  onOpenMap: (id: number) => void;
  onClose: () => void;
  onSave: (fields: Partial<Omit<Marker, "id">>) => Promise<unknown>;
  onDelete: () => Promise<unknown>;
};

function MarkerEditor({ marker, known, links, onOpenMap, onClose, onSave, onDelete }: EditorProps) {
  const [draft, setDraft] = useState(marker);
  const [tag, setTag] = useState("");
  const set = (fields: Partial<Marker>) => setDraft({ ...draft, ...fields });
  const link = draft.targetType ? `${draft.targetType}:${draft.targetId}` : "";
  const addTag = () => {
    set({ tags: withTag(draft.tags, tag) });
    setTag("");
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    // The position is the pin's to change, not the form's: a drag during editing must not be undone.
    const { id: _id, x: _x, y: _y, ...fields } = draft;
    // A tag still in the box counts: nobody expects Save to drop what they typed.
    const tags = withTag(draft.tags, tag);
    addTag();
    void onSave({ ...fields, tags, title: draft.title.trim(), description: draft.description?.trim() || null, notes: draft.notes?.trim() || null });
  };

  return (
    <form className={styles.panel} onSubmit={submit}>
      <h2 className={styles.title}>Marker</h2>
      <label className={styles.field}>
        Title
        <input required maxLength={120} value={draft.title} onChange={(event) => set({ title: event.target.value })} />
      </label>
      <label className={styles.field}>
        Description
        <textarea rows={4} maxLength={2000} value={draft.description ?? ""} onChange={(event) => set({ description: event.target.value })} />
        <small>Quillbert can cite this.</small>
      </label>
      <label className={styles.field}>
        <span>
          GM notes <em className={styles.private}>Private</em>
        </span>
        <textarea rows={3} maxLength={20000} value={draft.notes ?? ""} onChange={(event) => set({ notes: event.target.value })} />
      </label>
      <div className={styles.field}>
        <label htmlFor="marker-tag">Tags</label>
        {draft.tags.length > 0 && (
          <ul className={styles.tags}>
            {draft.tags.map((name) => (
              <li key={name}>
                {name}
                <button
                  type="button"
                  className={styles.link}
                  aria-label={`Remove tag ${name}`}
                  onClick={() => set({ tags: draft.tags.filter((other) => other !== name) })}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
        <span className={styles.addTag}>
          <input
            id="marker-tag"
            list="marker-tags"
            maxLength={40}
            placeholder="Pick or type a new tag"
            value={tag}
            onChange={(event) => setTag(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" && event.key !== ",") return;
              event.preventDefault();
              addTag();
            }}
          />
          <button type="button" className={styles.ghost} onClick={addTag}>
            Add
          </button>
        </span>
        <datalist id="marker-tags">
          {known
            .filter((name) => !draft.tags.includes(name))
            .map((name) => (
              <option key={name} value={name} />
            ))}
        </datalist>
        <small>Quillbert can read these.</small>
      </div>
      <div className={styles.field}>
        <span id="marker-icon">Icon</span>
        <div className={styles.icons} role="group" aria-labelledby="marker-icon">
          {Object.keys(ICONS).map((key) => (
            <button
              key={key}
              type="button"
              aria-label={key}
              title={key}
              aria-pressed={(draft.icon ?? "pin") === key}
              onClick={() => set({ icon: key })}
            >
              <Icon name={key} />
            </button>
          ))}
        </div>
        <small>Icons by Lorc and Delapouite, game-icons.net, CC BY 3.0.</small>
      </div>
      <label className={styles.field}>
        Colour
        <span className={styles.colour}>
          <input type="color" value={draft.color ?? "#888888"} onChange={(event) => set({ color: event.target.value })} />
          <button type="button" className={styles.link} disabled={draft.color === null} onClick={() => set({ color: null })}>
            Default
          </button>
        </span>
      </label>
      <div className={styles.field}>
        <label htmlFor="marker-link">Links to</label>
        <Combobox
          id="marker-link"
          value={link}
          emptyLabel="Nothing"
          options={LINK_GROUPS.flatMap(({ type, group }) => links.filter((option) => option.type === type).map(({ id, name }) => ({ value: `${type}:${id}`, label: name, group })))}
          onChange={(picked) => {
            const [type, id] = picked.split(":");
            set(type ? { targetType: type as TargetType, targetId: Number(id) } : { targetType: null, targetId: null });
          }}
        />
      </div>
      {marker.targetType === "map" && marker.targetId !== null && (
        <button type="button" className={styles.ghost} onClick={() => onOpenMap(marker.targetId!)}>
          Open linked map
        </button>
      )}
      <div className={styles.actions}>
        <button type="submit" className={styles.primary}>
          Save
        </button>
        <button type="button" className={styles.ghost} onClick={onClose}>
          Close
        </button>
        <button type="button" className={styles.danger} onClick={() => void onDelete()}>
          Delete
        </button>
      </div>
    </form>
  );
}

type FilterProps = { tags: string[]; active: string[]; onToggle: (tag: string) => void };

function TagFilter({ tags, active, onToggle }: FilterProps) {
  return (
    <div className={styles.panel}>
      <h2 className={styles.title}>Tags</h2>
      <p className={styles.hint}>
        {tags.length === 0
          ? "Select a marker to edit it. Tag markers to filter them here."
          : "Pick tags to show only their markers. Select a marker to edit it."}
      </p>
      <div className={styles.tags} role="group" aria-label="Filter markers by tag">
        {tags.map((tag) => (
          <button key={tag} type="button" aria-pressed={active.includes(tag)} onClick={() => onToggle(tag)}>
            {tag}
          </button>
        ))}
      </div>
    </div>
  );
}
