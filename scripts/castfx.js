// Cast icon + spell effects (visual only, own file, safe to delete).
//  - castIcon: when a character uses a spell / feature / item, its icon floats up above that token for everyone who can see the token.
//  - castFx:   JB2A effect (via Sequencer) for the spells of the party characters in the table below. Perry is skipped (her player makes his own).
// Nothing here changes HP, items or tokens: every client draws it locally from the same chat message, no socket, no GM involvement.
// Each player can switch both off in Configure Settings (client setting).
// Console: game.arkane.castFx.audit()  -> which JB2A file each spell found on this PC
//          game.arkane.castFx.test("Magic Missile")  -> play it from the selected token to the targeted token(s)
const MOD = "arkane-1920s";
const ICON_MS = 1800;        // how long the icon floats
const FX_DELAY_MS = 600;     // effect starts after the icon fades in (see WHO casts WHAT first)
const TEMPLATE_WAIT_MS = 4000;
const SKIP_ICON_TYPES = new Set(["weapon"]);   // guns/weapons already have their own bullet/swing effects and sounds

// ---- spell table: the spells the party characters have (scripts/spells.js), except Perry
// style: "ray" = flies from caster to each target · "target" = on each target · "self" = on the caster · "area" = on the template (falls back to target/caster)
// kw: keyword sets searched in the Sequencer database (first set with a match wins); no match -> magic circle of the spell's school on the caster
// "skip": already handled elsewhere (Fire Bolt projectile is played by items.js on the attack roll, with hit/miss)
const FX = {
  "fire bolt": { style: "skip" },
  "shocking grasp": { style: "target", kw: [["shocking_grasp"]], color: "blue" },
  "message": { style: "self" },
  "minor illusion": { style: "self" },
  "shield": { style: "self", kw: [["shield", "complete"], ["shield"]], color: "blue" },
  "sleep": { style: "area", kw: [["sleep"]] },
  "guidance": { style: "target", kw: [["guidance"]] },
  "druidcraft": { style: "self" },
  "healing word": { style: "target", kw: [["healing_generic"], ["cure_wounds"]], color: "green" },
  "disguise self": { style: "self", kw: [["disguise"]] },
  "hex": { style: "target", kw: [["hex"], ["curse"]], color: "purple" },
  "dancing lights": { style: "self", kw: [["dancing_light"]] },
  "hunters mark": { style: "target", kw: [["hunters_mark", "pulse"], ["hunters_mark"]], color: "green" },
  "cure wounds": { style: "target", kw: [["cure_wounds"], ["healing_generic"]], color: "blue" },
  "ensnaring strike": { style: "self", kw: [["ensnaring_strike"], ["entangle"]], color: "green" },
  "mending": { style: "self" },
  "grease": { style: "area", kw: [["grease"]] },
  "faerie fire": { style: "area", kw: [["faerie_fire"]], color: "green" },
  "detect magic": { style: "self", kw: [["detect_magic", "circle"], ["detect_magic"]], color: "blue" },
  "magic missile": { style: "ray", kw: [["magic_missile"]], color: "purple" },
  "mind sliver": { style: "target", kw: [["mind_sliver"]] },
  "arms of hadar": { style: "self", kw: [["arms_of_hadar"]] },
  "dissonant whispers": { style: "target", kw: [["dissonant_whispers"]], color: "purple" },
  "calm emotions": { style: "area", kw: [["calm_emotions"]] },
  "detect thoughts": { style: "self", kw: [["detect_thoughts"]] },
  "mirror image": { style: "self", kw: [["mirror_image"]] },
  "misty step": { style: "self", kw: [["misty_step"]], color: "blue" },
  "hold person": { style: "target", kw: [["hold_person"], ["markers", "chain"]] },
  "prestidigitation": { style: "self" },
  "hunger of hadar": { style: "area", kw: [["hunger_of_hadar"], ["darkness"]] },
  "sending": { style: "self" },
  "fireball": { style: "area", kw: [["fireball", "explosion"], ["fireball"]], color: "orange" },
  "counterspell": { style: "self", kw: [["counterspell"]] },
  "speak with animals": { style: "self" },
  "fog cloud": { style: "area", kw: [["fog_cloud"]], color: "white" },
  "alarm": { style: "self" },
  "rope trick": { style: "self" },
  "darkness": { style: "area", kw: [["darkness"]] },
  "pass without trace": { style: "self" },
  "spike growth": { style: "area", kw: [["spike_growth"]] },
};
const SCHOOL = { abj: "abjuration", con: "conjuration", div: "divination", enc: "enchantment", evo: "evocation", ill: "illusion", nec: "necromancy", trs: "transmutation" };

const keyOf = (name) => String(name ?? "").toLowerCase().replace(/['’‘`]/g, "").replace(/\s*\(.*\)\s*/g, "").trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const on = (k) => { try { return game.settings.get(MOD, k) !== false; } catch { return true; } };
const hasSeq = () => !!game.modules.get("sequencer")?.active && typeof Sequence === "function" && !!globalThis.Sequencer?.Database;
const isPerry = (actor) => !!actor && (actor.getFlag?.(MOD, "pc") === "perry" || /^perry/i.test(actor.name ?? ""));

// ---- find a JB2A entry on this PC (cached). Exact names are not guessed: the database is searched by keywords.
const found = new Map();
function dbNames() {
  const D = Sequencer.Database;
  const list = D.publicFlattenedSimpleEntries ?? D.publicFlattenedEntries ?? D.flattenedEntries ?? [];
  return (Array.isArray(list) ? list : [...list]).map(String).filter((n) => n.startsWith("jb2a."));
}
function search(parts, color) {
  const hits = dbNames().filter((n) => parts.every((p) => n.includes(p)));
  if (!hits.length) return null;
  const score = (n) => (color && n.includes(color) ? 0 : 1000) + n.length;   // wanted colour first, then the shortest (a parent name lets Sequencer pick the range by distance)
  return hits.sort((a, b) => score(a) - score(b))[0];
}
function fileFor(entry, school) {
  const k = JSON.stringify([entry.kw, entry.color, school]);
  if (found.has(k)) return found.get(k);
  let r = null;
  for (const parts of entry.kw ?? []) { r = search(parts, entry.color); if (r) { r = { file: r, style: entry.style }; break; } }
  if (!r && SCHOOL[school]) { const c = search(["magic_signs", "circle", SCHOOL[school]], null); if (c) r = { file: c, style: "self", circle: true }; }
  found.set(k, r);
  return r;
}

// ---- tokens
function tokenOfActor(uuid) {
  if (!uuid || !canvas?.tokens) return null;
  try { const a = fromUuidSync(uuid); const t = a?.token?.object; if (t) return t; } catch { /* ignore */ }
  return canvas.tokens.placeables.find((t) => t.actor?.uuid === uuid) ?? null;
}
function targetsOf(msg) {
  const list = msg.flags?.dnd5e?.targets ?? [];
  let toks = list.map((t) => tokenOfActor(t.uuid)).filter(Boolean);
  if (!toks.length && msg.author?.id === game.user.id) toks = [...game.user.targets];
  return [...new Set(toks)].slice(0, 6);
}
const visible = (t) => !!t && t.visible !== false && !t.document?.hidden;

// ---- castIcon: the item's icon floats up above the token (PIXI, local)
async function showIcon(token, img) {
  if (!img || !visible(token) || !canvas?.app) return;
  const layer = canvas.interface ?? canvas.tokens;
  const loadTex = foundry.canvas?.loadTexture ?? globalThis.loadTexture;
  let tex; try { tex = await loadTex(img); } catch { return; }
  if (!tex) return;
  const grid = canvas.grid?.size ?? 100, size = grid * 0.55;
  const box = new PIXI.Container(); box.eventMode = "none"; box.zIndex = 1000;
  const ring = new PIXI.Graphics();
  ring.lineStyle(3, 0x9a6b2c, 1); ring.beginFill(0x15110c, 0.85); ring.drawCircle(0, 0, size * 0.62); ring.endFill();
  const sp = new PIXI.Sprite(tex); sp.anchor.set(0.5); sp.width = sp.height = size;
  const mask = new PIXI.Graphics(); mask.beginFill(0xffffff); mask.drawCircle(0, 0, size * 0.5); mask.endFill();
  sp.mask = mask;
  box.addChild(ring, sp, mask);
  const cx = token.center.x, top = token.y;
  box.position.set(cx, top);
  layer.addChild(box);
  const t0 = performance.now();
  const tick = () => {
    const c = Math.min(1, (performance.now() - t0) / ICON_MS);
    box.alpha = c < 0.15 ? c / 0.15 : c < 0.6 ? 1 : 1 - (c - 0.6) / 0.4;
    box.scale.set(c < 0.2 ? 0.6 + 0.4 * (c / 0.2) : 1);
    box.position.set(cx, top - (1 - Math.pow(1 - c, 3)) * grid * 0.5);
    if (c >= 1) { canvas.app.ticker.remove(tick); box.destroy({ children: true }); }
  };
  canvas.app.ticker.add(tick);
}

// ---- castFx: play one resolved effect, locally on this client
function play(res, caster, targets, area) {
  const seq = new Sequence();
  const fx = () => seq.effect().file(res.file).locally();
  if (res.style === "ray" && targets.length) {
    targets.forEach((t, i) => fx().atLocation(caster).stretchTo(t).delay(i * 150));
  } else if (res.style === "target" && targets.length) {
    for (const t of targets) fx().atLocation(t).scaleToObject(1.6);
  } else if (res.style === "area" && area) {
    fx().atLocation(area.center).size({ width: area.size, height: area.size });
  } else if (res.style === "area" && targets.length) {
    for (const t of targets) fx().atLocation(t).scaleToObject(1.6);
  } else {
    fx().atLocation(caster).scaleToObject(res.circle ? 2.2 : 2);
  }
  return seq.play();
}

// area spells: wait for the template the caster places, then play on it
const pending = [];
function areaOf(doc) {
  const o = doc.object, b = o?.bounds;
  if (b && b.width > 0) return { center: { x: b.x + b.width / 2, y: b.y + b.height / 2 }, size: Math.max(b.width, b.height) };
  const px = (canvas.grid?.size ?? 100) / (canvas.scene?.grid?.distance ?? 5);
  return { center: { x: doc.x, y: doc.y }, size: (doc.distance ?? 10) * px * 2 };
}
function onTemplate(doc) {
  const now = Date.now();
  const i = pending.findIndex((p) => p.user === doc.author?.id && now - p.t < TEMPLATE_WAIT_MS + 15000);
  if (i < 0) return;
  const p = pending.splice(i, 1)[0];
  clearTimeout(p.timer);
  setTimeout(() => { try { play(p.res, p.caster, p.targets, areaOf(doc)); } catch (e) { console.warn(MOD, "castFx area", e); } }, 150);
}

async function onMessage(msg) {
  const f = msg.flags?.dnd5e;
  if (!f || !msg.visible) return;
  if ((f.messageType ?? "usage") !== "usage" || msg.rolls?.length) return;   // only the "used this" card, never the roll cards
  let item = null;
  try { item = msg.getAssociatedItem?.(); } catch { /* ignore */ }
  if (!item && f.item?.uuid) try { item = fromUuidSync(f.item.uuid); } catch { /* ignore */ }
  if (!item) return;
  const actor = item.actor ?? msg.getAssociatedActor?.();
  if (actor?.type !== "character") return;
  const caster = canvas.tokens?.get(msg.speaker?.token) ?? actor.getActiveTokens?.()[0];
  if (!visible(caster)) return;

  if (on("castIcon") && !SKIP_ICON_TYPES.has(item.type)) showIcon(caster, item.img).catch((e) => console.warn(MOD, "castIcon", e));

  if (!on("castFx") || item.type !== "spell" || isPerry(actor) || !hasSeq()) return;
  const entry = FX[keyOf(item.name)];
  if (!entry || entry.style === "skip") return;
  const res = fileFor(entry, item.system?.school);
  if (!res) return;
  const targets = targetsOf(msg).filter(visible);
  await sleep(FX_DELAY_MS);
  if (res.style === "area") {
    const p = { user: msg.author?.id, t: Date.now(), res, caster, targets };
    p.timer = setTimeout(() => { const j = pending.indexOf(p); if (j >= 0) { pending.splice(j, 1); try { play(p.res, caster, targets, null); } catch (e) { console.warn(MOD, "castFx", e); } } }, TEMPLATE_WAIT_MS);
    pending.push(p);
    return;
  }
  try { await play(res, caster, targets, null); } catch (e) { console.warn(MOD, "castFx", e); }
}

// ---- console helpers
export function audit() {
  if (!hasSeq()) { ui.notifications.warn("ยังไม่ได้เปิด Sequencer / JB2A"); return []; }
  found.clear();
  const rows = Object.entries(FX).map(([name, e]) => {
    if (e.style === "skip") return { name, file: "(items.js เล่นตอนทอยโจมตี)", ok: true };
    const r = fileFor(e, null);
    return { name, file: r?.file ?? "ไม่เจอ: จะใช้วงเวทตามสำนักเวท", ok: !!r };
  });
  console.table(rows);
  ChatMessage.create({ whisper: [game.user.id], content: `<div class="rw-card"><b>เอฟเฟกต์สกิล (JB2A) ที่เจอในเครื่อง</b><ul>${rows.map((r) => `<li>${r.ok ? "✓" : "✗"} ${r.name}: <small>${r.file}</small></li>`).join("")}</ul></div>` });
  return rows;
}
export async function test(name) {
  const caster = canvas.tokens.controlled[0];
  if (!caster) return ui.notifications.warn("เลือก token ก่อน (และกด T ที่เป้าถ้าเป็นสกิลใส่เป้า)");
  const entry = FX[keyOf(name)];
  if (!entry) return ui.notifications.warn(`ไม่มี "${name}" ในตารางเอฟเฟกต์`);
  showIcon(caster, caster.actor?.items?.getName?.(name)?.img ?? "icons/svg/aura.svg");
  if (entry.style === "skip" || !hasSeq()) return;
  const res = fileFor(entry, caster.actor?.items?.getName?.(name)?.system?.school);
  if (!res) return ui.notifications.warn("ไม่เจอไฟล์ JB2A ของสกิลนี้");
  await sleep(FX_DELAY_MS);
  const targets = [...game.user.targets];
  return play(res, caster, targets, null);
}

export function registerCastFx() {
  game.settings.register(MOD, "castIcon", { name: "ไอคอนลอยเหนือหัวตอนใช้สกิล", hint: "ตอนตัวละครใช้สกิล ความสามารถ หรือไอเท็ม ไอคอนของมันจะลอยขึ้นเหนือหัว 2 วินาที ให้ทุกคนเห็นว่าใครทำอะไร (ปืน/อาวุธไม่แสดง เพราะมีเอฟเฟกต์ของตัวเองแล้ว) ตั้งแยกแต่ละเครื่องได้", scope: "client", config: true, type: Boolean, default: true });
  game.settings.register(MOD, "castFx", { name: "เอฟเฟกต์ตอนร่ายเวท (JB2A)", hint: "เล่นเอฟเฟกต์ JB2A ตอนตัวละครในปาร์ตี้ร่ายเวท (ต้องเปิด Sequencer + JB2A) เป็นภาพบนจออย่างเดียว ไม่เปลี่ยนค่าใดๆ ตั้งแยกแต่ละเครื่องได้", scope: "client", config: true, type: Boolean, default: true });
  Hooks.on("createChatMessage", (msg) => { onMessage(msg).catch((e) => console.warn(MOD, "castfx", e)); });
  Hooks.on("createMeasuredTemplate", (doc) => { try { onTemplate(doc); } catch (e) { console.warn(MOD, "castfx template", e); } });
  game.arkane ??= {};
  game.arkane.castFx = { audit, test, table: FX };
}
