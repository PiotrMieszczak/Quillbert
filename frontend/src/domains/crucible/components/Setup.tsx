import { useState } from "react";
import { usePortrait } from "../../cast";
import { fetchSheet, useCast } from "../api/crucible";
import { DIFFICULTIES, DIFFICULTY_LABEL, fightSize, oddValues, sizeText, xpText, type SrdDifficulty } from "../model/difficulty";
import { fromCharacter, missing } from "../model/prefill";
import { edit, rereadSheets, setPostureByHand, useCrucible } from "../model/store";
import {
  POSTURES,
  POSTURE_HINT,
  POSTURE_LABEL,
  STATS,
  UNTRAINED,
  blankFighter,
  headcount,
  missingStats,
  validDamage,
  type Attack,
  type Combatant,
  type Side,
  type TravellerStats,
  type Weapon,
} from "../model/types";
import styles from "./Crucible.module.css";

const initials = (c: Combatant) => {
  const letters = c.name
    .split(/\s+/)
    .map((word) => word[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return c.count > 1 ? `${letters[0] ?? "?"}×${c.count}` : letters || "?";
};

const signed = (n: number) => (n < 0 ? `−${-n}` : `+${n}`);

const travellerSummary = ({ weapons, protection, ...stats }: TravellerStats) => {
  const weapon = weapons[0];
  return [
    ...STATS.map(([key, label]) => (stats[key] === null ? `${label} missing` : `${label} ${stats[key]}`)),
    protection ? `Protection ${protection}` : null,
    weapon ? `${weapon.name || "Weapon"} ${signed(weapon.skill)}, ${weapon.damage || "damage missing"}` : "bare hands, 1D",
  ].filter(Boolean).join(" · ");
};

const summary = (c: Combatant) => {
  if (c.traveller) return travellerSummary(c.traveller);
  const attack = c.attacks[0];
  const attackText = attack ? `${attack.name} ${attack.toHit >= 0 ? "+" : ""}${attack.toHit}, ${attack.damage}` : c.spells.length ? c.spells.slice(0, 2).join(", ") : "attack missing";
  return [c.isPc && c.level ? `Level ${c.level}` : null, c.cr ? `CR ${c.cr}` : null, c.ac === null ? "AC missing" : `AC ${c.ac}`, c.hp === null ? "HP missing" : `${c.hp} HP`, attackText].filter(Boolean).join(" · ");
};

/** What the row's gold tag asks for: the first thing that keeps this fighter out of the fight. */
const lacks = (c: Combatant) => missingStats(c)[0] ?? missing(c);

const TAG: Record<Combatant["source"], [string, string]> = {
  sheet: ["Player", styles.tag],
  npc: ["Cast NPC", styles.tag],
  idea: ["Idea", styles.tagIdea],
  manual: ["Typed", styles.tag],
};

/** One encounter's two sides and the party's posture (docs/design/overview.md → Crucible). */
export function Setup({ campaignId }: { campaignId: string }) {
  const draft = useCrucible((state) => state.draft)!;
  const rules = useCrucible((state) => state.rules);
  const srd = useCrucible((state) => state.srd);
  const fromChat = useCrucible((state) => state.fromChat);
  const [open, setOpen] = useState<string | null>(null);
  const cast = useCast(campaignId).data;
  const change = (key: string, next: Partial<Combatant>) =>
    edit((d) => ({ ...d, combatants: d.combatants.map((c) => (c.key === key ? { ...c, ...next } : c)) }));
  const remove = (key: string) => {
    edit((d) => ({ ...d, combatants: d.combatants.filter((c) => c.key !== key) }));
    setOpen(null);
  };
  const add = (fighter: Combatant) => {
    edit((d) => ({ ...d, combatants: [...d.combatants, fighter] }));
    setOpen(fighter.key);
  };

  return (
    <>
      {fromChat && (
        <p className={styles.banner} role="status">
          Quillbert filled this from the chat. Nothing is saved until you press <strong>Save encounter</strong>.
        </p>
      )}
      <label className={styles.field}>
        <span className={styles.label}>Encounter name</span>
        <input className={styles.input} value={draft.name} maxLength={200} onChange={(e) => edit((d) => ({ ...d, name: e.target.value }))} />
      </label>
      {draft.combatants.some((c) => c.characterId !== null) && <ReadSheets />}
      <Size srd={srd} combatants={draft.combatants} />
      <div className={styles.sides}>
        {(["party", "foes"] as Side[]).map((side) => (
          <section key={side} className={styles.card} aria-label={side === "party" ? "Party" : "Foes"}>
            <div className={styles.cardHead}>
              <h2 className={styles.cardTitle}>{side === "party" ? "Party" : "Foes"}</h2>
              <span className={styles.meta}>{headcount(draft.combatants, side)} {side === "party" ? "characters" : "creatures"}</span>
            </div>
            {draft.combatants
              .filter((c) => c.side === side)
              .map((c) =>
                open === c.key ? (
                  <Editor key={c.key} fighter={c} onChange={(next) => change(c.key, next)} onRemove={() => remove(c.key)} onClose={() => setOpen(null)} />
                ) : (
                  <button key={c.key} type="button" className={styles.row} onClick={() => setOpen(c.key)} aria-label={`Edit ${c.name}`}>
                    <Token fighter={c} portraitUrl={cast?.find((member) => Number(member.id) === c.characterId)?.portraitUrl ?? null} />
                    <span className={styles.rowText}>
                      <span className={styles.rowName}>{c.count > 1 ? `${c.name} ×${c.count}` : c.name}</span>
                      <span className={c.traveller ? `${styles.rowMeta} ${styles.rowMetaFull}` : styles.rowMeta}>{summary(c)}</span>
                    </span>
                    {lacks(c) ? (
                      <span className={styles.tagWarn}>Fill {lacks(c)}</span>
                    ) : srd && oddValues(c, srd).length ? (
                      <span className={styles.tagWarn}>Check {oddValues(c, srd).map((odd) => odd.what).join(", ")}</span>
                    ) : c.traveller?.weapons.length === 0 ? (
                      <span className={styles.tagWarn}>No weapon</span>
                    ) : (
                      <span className={TAG[c.source][1]}>{TAG[c.source][0]}</span>
                    )}
                  </button>
                ),
              )}
            <AddFighters campaignId={campaignId} side={side} onAdd={add} />
            {side === "party" && rules !== "traveller" && (
              <div className={styles.field} style={{ marginTop: 12 }}>
                <span className={styles.label}>How the party plays</span>
                <div className={styles.segment} role="radiogroup" aria-label="Party posture">
                  {POSTURES.map((p) => (
                    <button key={p} type="button" role="radio" aria-checked={draft.posture === p} className={draft.posture === p ? styles.segOn : styles.seg} onClick={() => setPostureByHand(p)}>
                      {POSTURE_LABEL[p]}
                    </button>
                  ))}
                </div>
                <span className={styles.meta}>{POSTURE_HINT[draft.posture]}</span>
              </div>
            )}
          </section>
        ))}
      </div>
    </>
  );
}

/** How big the fight is by the SRD, and what keeps it from being sized. The GM's own rule, when
 *  Quillbert sized by one, is named above it. */
function Size({ srd, combatants }: { srd: SrdDifficulty | null; combatants: Combatant[] }) {
  const sizedBy = useCrucible((state) => state.sizedBy);
  const size = srd && combatants.length > 0 ? fightSize(combatants, srd) : null;
  if (!size && !sizedBy) return null;
  const notes = size
    ? [
        size.noLevel.length > 0 && `Give ${size.noLevel.join(", ")} a level to see the budget.`,
        size.noCr.length > 0 && `Give ${size.noCr.join(", ")} a CR to count ${size.noCr.length === 1 ? "it" : "them"}.`,
        size.aboveParty.length > 0 && `${size.aboveParty.join(", ")}: CR above the party’s level.`,
        size.crowded && "More than two foes for each character. The SRD advises fragile ones here.",
      ].filter((note): note is string => !!note)
    : [];
  const top = size?.budget ? Math.max(size.budget[2], size.xp) : 0;
  return (
    <section className={styles.size} aria-label="Fight size">
      {sizedBy && <p className={styles.sizeRule}>Quillbert sized this by your rule: {sizedBy}{size && " The SRD’s own count is below."}</p>}
      {size && (
        <div className={styles.sizeHead}>
          <strong className={size.level === "over" ? styles.sizeOver : styles.sizeText} role="status">{sizeText(size) || "Not sized yet"}</strong>
          <span className={styles.meta}>How big it is, not who wins. {srd!.credit}.</span>
        </div>
      )}
      {size?.budget && (
        <>
          <div className={styles.track} aria-hidden="true">
            <span className={size.level === "over" ? styles.fillOver : styles.fill} style={{ width: `${(100 * size.xp) / top}%` }} />
            {size.budget.map((xp, at) => <i key={at} style={{ left: `${(100 * xp) / top}%` }} />)}
          </div>
          <dl className={styles.bands}>
            {DIFFICULTIES.map((d, at) => (
              <div key={d} className={size.level === d ? styles.bandOn : undefined}>
                <dt>{DIFFICULTY_LABEL[d]}</dt>
                <dd>up to {xpText(size.budget![at])} XP</dd>
              </div>
            ))}
          </dl>
        </>
      )}
      {notes.length > 0 && <ul className={styles.sizeNotes}>{notes.map((note) => <li key={note}>{note}</li>)}</ul>}
    </section>
  );
}

/** Takes the characters' values from their sheets again, for a sheet that changed since or was read wrong. */
function ReadSheets() {
  const [state, setState] = useState<{ busy: boolean; said: string | null }>({ busy: false, said: null });
  const read = async () => {
    setState({ busy: true, said: null });
    const { read, failed } = await rereadSheets();
    const done = read ? `Read ${read === 1 ? "1 sheet" : `${read} sheets`}.` : "Nothing was changed.";
    setState({ busy: false, said: failed.length ? `${done} Couldn’t read ${failed.join(", ")}.` : done });
  };
  return (
    <div className={styles.actions}>
      <button type="button" className={styles.button} disabled={state.busy} onClick={() => void read()}>
        {state.busy ? "Reading…" : "Read the sheets again"}
      </button>
      <span className={styles.meta} role="status">
        {state.said ?? "Replaces what is here with each character’s own sheet."}
      </span>
    </div>
  );
}

/** The fighter's portrait in its side's ring, or its initials. A group keeps its ×n beside it. */
function Token({ fighter, portraitUrl }: { fighter: Combatant; portraitUrl: string | null }) {
  const portrait = usePortrait(portraitUrl).data;
  return (
    <span className={fighter.side === "party" ? styles.ring : `${styles.ring} ${styles.ringFoes}`} aria-hidden="true">
      {portrait ? <img src={portrait} alt="" /> : initials(fighter)}
    </span>
  );
}

function AddFighters({ campaignId, side, onAdd }: { campaignId: string; side: Side; onAdd: (fighter: Combatant) => void }) {
  const cast = useCast(campaignId);
  const draft = useCrucible((state) => state.draft)!;
  const rules = useCrucible((state) => state.rules);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const taken = draft.combatants.map((c) => c.key);
  const inside = new Set(draft.combatants.map((c) => c.characterId));
  const choices = (cast.data ?? []).filter((c) => c.isPlayer === (side === "party") && !inside.has(Number(c.id)));
  const pick = async (id: string) => {
    setError(null);
    try {
      onAdd(fromCharacter(await fetchSheet(campaignId, id), side, taken, rules));
      setPicking(false);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Couldn’t load that character.");
    }
  };
  return (
    <>
      <div className={styles.actions} style={{ marginTop: 10 }}>
        <button type="button" className={styles.button} onClick={() => setPicking(!picking)} aria-expanded={picking}>
          {side === "party" ? "Add from Players" : "Add from NPCs"}
        </button>
        <button type="button" className={styles.button} onClick={() => onAdd(blankFighter(side, side === "party" ? "New character" : "New foe", taken, rules))}>
          Quick stat line
        </button>
      </div>
      {picking && (
        <div className={styles.chips} role="list">
          {cast.isPending ? (
            <span className={styles.meta}>Loading…</span>
          ) : choices.length ? (
            choices.map((c) => (
              <button key={c.id} type="button" role="listitem" className={styles.button} onClick={() => void pick(c.id)}>
                {c.name}
              </button>
            ))
          ) : (
            <span className={styles.meta}>{side === "party" ? "Every player character is already here." : "No other NPCs in this campaign."}</span>
          )}
        </div>
      )}
      {error && <p className={styles.error}>{error}</p>}
    </>
  );
}

const number = (text: string, fallback: number) => {
  const n = Number.parseInt(text, 10);
  return Number.isFinite(n) ? n : fallback;
};

function Editor({ fighter, onChange, onRemove, onClose }: { fighter: Combatant; onChange: (next: Partial<Combatant>) => void; onRemove: () => void; onClose: () => void }) {
  return (
    <div className={styles.editor}>
      <div className={styles.editorHead}>
        <input className={styles.input} aria-label="Name" value={fighter.name} maxLength={120} onChange={(e) => onChange({ name: e.target.value })} style={{ fontWeight: 600 }} />
        {fighter.source === "idea" && <span className={styles.tagIdea}>Idea: not from your notes</span>}
      </div>
      {fighter.traveller ? <TravellerFields fighter={fighter} stats={fighter.traveller} onChange={onChange} /> : <DndFields fighter={fighter} onChange={onChange} />}
      <div className={styles.actions}>
        <button type="button" className={styles.button} onClick={onClose}>
          Done
        </button>
        <button type="button" className={styles.danger} onClick={onRemove}>
          Remove {fighter.side === "party" ? "from the party" : "foe"}
        </button>
      </div>
    </div>
  );
}

type Change = (next: Partial<Combatant>) => void;

function DndFields({ fighter, onChange }: { fighter: Combatant; onChange: Change }) {
  const setAttack = (at: number, next: Partial<Attack>) => onChange({ attacks: fighter.attacks.map((a, n) => (n === at ? { ...a, ...next } : a)) });
  const caster = fighter.spells.length > 0;
  const srd = useCrucible((state) => state.srd);
  const odd = srd ? oddValues(fighter, srd) : [];
  const badDamage = fighter.attacks.some((a) => a.damage !== "" && !validDamage(a.damage));
  return (
    <>
      <div className={styles.fields}>
        <Num label="AC" value={fighter.ac} min={0} max={40} onChange={(ac) => onChange({ ac })} />
        <Num label="HP" value={fighter.hp} min={1} max={2000} onChange={(hp) => onChange({ hp })} />
        {fighter.side === "foes" ? (
          <>
            <Num label="How many" value={fighter.count} min={1} max={20} onChange={(count) => onChange({ count })} />
            {srd && (
              <label className={styles.field}>
                <span className={styles.label}>CR</span>
                <select className={styles.input} value={fighter.cr ?? ""} onChange={(e) => onChange({ cr: e.target.value || null })}>
                  <option value="">Not set</option>
                  {srd.creatures.map(({ cr }) => (
                    <option key={cr} value={cr}>{cr}</option>
                  ))}
                </select>
              </label>
            )}
          </>
        ) : (
          <Num label="Level" value={fighter.level} min={1} max={20} onChange={(level) => onChange({ level })} />
        )}
        <Num label="Initiative" value={fighter.initiative} min={-5} max={20} onChange={(initiative) => onChange({ initiative })} />
        <Num label="Attacks a turn" value={fighter.multiattack} min={1} max={6} onChange={(multiattack) => onChange({ multiattack, multiattackFrom: "" })} />
        {fighter.multiattackFrom && <span className={`${styles.meta} ${styles.beside}`}>Worked out from {fighter.multiattackFrom}.</span>}
      </div>
      {fighter.attacks.map((attack, at) => (
        <div key={at} className={`${styles.fields} ${styles.weapon}`} role="group" aria-label={attack.name || `Attack ${at + 1}`}>
          <label className={`${styles.field} ${styles.fieldWide}`}>
            <span className={styles.label}>Attack</span>
            <input className={styles.input} value={attack.name} maxLength={120} placeholder="Scimitar" onChange={(e) => setAttack(at, { name: e.target.value })} />
          </label>
          <Num label="To hit" value={attack.toHit} min={-5} max={30} onChange={(toHit) => setAttack(at, { toHit })} />
          <label className={styles.field}>
            <span className={styles.label}>Damage</span>
            <input className={styles.input} value={attack.damage} maxLength={40} placeholder="1d6+2" aria-invalid={!validDamage(attack.damage)} onChange={(e) => setAttack(at, { damage: e.target.value })} />
          </label>
          <div className={`${styles.actions} ${styles.weaponEnd}`}>
            <button type="button" className={styles.link} aria-label={`Remove ${attack.name || "attack"}`} onClick={() => onChange({ attacks: fighter.attacks.filter((_, n) => n !== at) })}>
              Remove attack
            </button>
          </div>
        </div>
      ))}
      {fighter.attacks.length < 6 && (
        <div className={styles.actions}>
          <button type="button" className={styles.button} onClick={() => onChange({ attacks: [...fighter.attacks, { name: "", toHit: 0, damage: "" }] })}>
            Add attack
          </button>
        </div>
      )}
      <div className={`${styles.fields} ${styles.weapon}`}>
        <SpellList spells={fighter.spells} onChange={(spells) => onChange({ spells })} />
        {caster && (
          <>
            {fighter.side === "foes" && <Num label="Caster level" value={fighter.level} min={1} max={20} onChange={(level) => onChange({ level })} />}
            <Num label="Spell attack" value={fighter.spellAttack} min={-5} max={30} onChange={(spellAttack) => onChange({ spellAttack })} />
            <Num label="Save DC" value={fighter.spellDc} min={0} max={40} onChange={(spellDc) => onChange({ spellDc })} />
            <Num label="Spell mod" value={fighter.spellMod} min={-5} max={15} onChange={(spellMod) => onChange({ spellMod })} />
            {SLOT_LEVELS.map((level) => (
              <Num
                key={level}
                label={`Level ${level} slots`}
                value={fighter.slots[String(level)] ?? 0}
                min={0}
                max={9}
                onChange={(n) => onChange({ slots: { ...fighter.slots, [String(level)]: n } })}
              />
            ))}
          </>
        )}
      </div>
      {odd.map(({ what, value, range }) => (
        <p key={what} className={styles.odd}>
          {what === "damage" ? `About ${value} damage a turn` : `${what} ${value}`} is far from SRD creatures of about CR {fighter.cr} ({range[0]} to {range[1]}).
        </p>
      ))}
      {badDamage && <p className={styles.error}>Damage is dice such as 1d6+2, or a number.</p>}
    </>
  );
}

const SLOT_LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

const split = (text: string) =>
  text
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 30);

/** The box keeps what is typed, spaces and commas included, while the fighter gets the names in it. */
function SpellList({ spells, onChange }: { spells: string[]; onChange: (spells: string[]) => void }) {
  const [typed, setTyped] = useState(spells.join(", "));
  // Changed from outside the box, e.g. by reading the sheet again.
  const value = split(typed).join("\n") === spells.join("\n") ? typed : spells.join(", ");
  return (
    <label className={styles.field} style={{ gridColumn: "1 / -1" }}>
      <span className={styles.label}>Spells, comma separated (English or Polish names)</span>
      <input
        className={styles.input}
        value={value}
        placeholder="Fire Bolt, Fireball"
        onChange={(e) => {
          setTyped(e.target.value);
          onChange(split(e.target.value));
        }}
      />
    </label>
  );
}

/** A Traveller fighter: characteristics take the place of AC and HP, and each weapon carries the
 *  wielder's skill with it. */
function TravellerFields({ fighter, stats, onChange }: { fighter: Combatant; stats: TravellerStats; onChange: Change }) {
  const setStats = (next: Partial<TravellerStats>) => onChange({ traveller: { ...stats, ...next } });
  const setWeapon = (at: number, next: Partial<Weapon>) => setStats({ weapons: stats.weapons.map((w, n) => (n === at ? { ...w, ...next } : w)) });
  const badDamage = stats.weapons.some((w) => w.damage !== "" && !validDamage(w.damage, "traveller"));
  return (
    <>
      <div className={styles.fields}>
        {STATS.map(([key, label]) => (
          <Num key={key} label={label} value={stats[key]} min={key === "endurance" ? 0 : 1} max={50} onChange={(n) => setStats({ [key]: n })} />
        ))}
        <Num label="Protection" value={stats.protection} min={0} max={50} onChange={(protection) => setStats({ protection })} />
        <Num label="Unarmed skill" value={stats.unarmed} min={UNTRAINED} max={10} onChange={(unarmed) => setStats({ unarmed })} />
        {fighter.side === "foes" && <Num label="How many" value={fighter.count} min={1} max={20} onChange={(count) => onChange({ count })} />}
      </div>
      {stats.weapons.map((weapon, at) => (
        <div key={at} className={`${styles.fields} ${styles.weapon}`} role="group" aria-label={weapon.name || `Weapon ${at + 1}`}>
          <label className={`${styles.field} ${styles.fieldWide}`}>
            <span className={styles.label}>Weapon</span>
            <input className={styles.input} value={weapon.name} maxLength={120} placeholder={weapon.melee ? "Blade" : "Autopistol"} onChange={(e) => setWeapon(at, { name: e.target.value })} />
          </label>
          <label className={styles.field}>
            <span className={styles.label}>Damage</span>
            <input
              className={styles.input}
              value={weapon.damage}
              maxLength={40}
              placeholder={weapon.melee ? "2D" : "3D-3"}
              aria-invalid={!validDamage(weapon.damage, "traveller")}
              onChange={(e) => setWeapon(at, { damage: e.target.value })}
            />
          </label>
          <Num label="Skill" value={weapon.skill} min={UNTRAINED} max={10} onChange={(skill) => setWeapon(at, { skill })} />
          <div className={`${styles.actions} ${styles.weaponEnd}`}>
            <div className={styles.segment} role="radiogroup" aria-label="How it is used">
              {[false, true].map((melee) => (
                <button key={String(melee)} type="button" role="radio" aria-checked={weapon.melee === melee} className={weapon.melee === melee ? styles.segOn : styles.seg} onClick={() => setWeapon(at, { melee })}>
                  {melee ? "Melee" : "Ranged"}
                </button>
              ))}
            </div>
            <button type="button" className={styles.link} aria-label={`Remove ${weapon.name || "weapon"}`} onClick={() => setStats({ weapons: stats.weapons.filter((_, n) => n !== at) })}>
              Remove weapon
            </button>
          </div>
        </div>
      ))}
      {badDamage && <p className={styles.error}>Damage is Traveller dice such as 3D-3 or 2D, or a number.</p>}
      <span className={styles.meta}>{stats.weapons.length ? "A skill of −3 is untrained." : "With no weapon, this fighter uses bare hands for 1D."}</span>
      {stats.weapons.length < 6 && (
        <div className={styles.actions}>
          <button type="button" className={styles.button} onClick={() => setStats({ weapons: [...stats.weapons, { name: "", skill: 0, melee: false, damage: "" }] })}>
            Add weapon
          </button>
        </div>
      )}
    </>
  );
}

function Num({ label, value, min, max, onChange }: { label: string; value: number | null; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <label className={styles.field}>
      <span className={styles.label}>{label}</span>
      <input
        className={styles.input}
        type="number"
        inputMode="numeric"
        value={value ?? ""}
        placeholder="—"
        aria-invalid={value === null}
        min={min}
        max={max}
        onChange={(e) => onChange(Math.max(min, Math.min(max, number(e.target.value, value ?? min))))}
      />
    </label>
  );
}
