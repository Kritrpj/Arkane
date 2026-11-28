// Arena: battlefield rules of our own (ideas taken from the opal pack, rewritten in plain JS, simple D&D-style numbers, DM in control).
//  1) Push with collisions  - a pushed creature that hits a wall / prop / person takes 1d4 bludgeoning (the person or prop it hits too)
//  2) Ground height + falls  - Regions named "สูง 10" / "สูง -20" (or the scene flag "heights" the Workshop sets) give the floor height;
//                              pushed off an edge = 1d6 bludgeoning per full 10 ft dropped + Prone (5e falling); a step up of more than 5 ft = a wall
//  3) Props                  - actors in the "Arkane: ของในฉาก (Prop)" folder: the DM drags them from the Actors tab onto the map;
//                              they block, give cover (cover.js), can be hit, and light ones slide 1 square when something is pushed into them
//  4) Surface zones          - Regions "Zone: น้ำมัน / น้ำแข็ง / โคลน / ไฟ / น้ำ" (macro "Zone: วางพื้นผิว"), expire after N rounds;
//                              at the start of a creature's turn in a zone the DM gets a card: อนุมัติ / ปฏิเสธ / ปล่อย Auto (or Auto / Off in settings);
//                              at the end of each round the zones act on each other (fire spreads to oil, water/fire/ice) - DM approves first
//                              Fire damage (Fire Bolt etc.) on a creature standing in oil, or a Fire spell area over oil, lights that oil - DM approves first
//                              a thrown oil lantern spills a 5 ft oil zone that is already burning
//  5) Action used this turn  - flag "act" on the combatant (vehicle ram), shown on Argon's Action pip, cleared when the turn comes round
// Everything that changes tokens/HP runs on the GM client. Requests from players are checked (they must own the acting token).
const MOD = "arkane-1920s";
const SOCK = `module.${MOD}`;
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const say = (content, speaker) => ChatMessage.create({ speaker: speaker ? ChatMessage.getSpeaker({ token: speaker }) : undefined, content: `<div class="rw-card">${content}</div>` });
const gmWhisper = (content) => ChatMessage.create({ whisper: ChatMessage.getWhisperRecipients("GM").map((u) => u.id), content: `<div class="rw-card">${content}</div>` });
// a card that waits for the DM: pop a notice, play a ping and open the chat tab so it is not missed
function pingGM(text) {
  try { ui.notifications.warn(`รอ DM: ${text} (กดในแชท)`); } catch { /* ignore */ }
  try { foundry.audio.AudioHelper.play({ src: "sounds/notify.wav", volume: 0.8, autoplay: true, loop: false }, false); } catch { /* ignore */ }
  try { ui.sidebar?.changeTab?.("chat", "primary"); } catch { try { ui.sidebar?.activateTab?.("chat"); } catch { /* ignore */ } }
}
const roll = async (f, data) => (await new Roll(f, data).evaluate());
const saveMod = (actor, ab) => { const a = actor?.system?.abilities?.[ab]; if (!a) return 0; const v = typeof a.save === "object" ? a.save?.value : a.save; return Number(v ?? a.mod ?? 0) || 0; };
const isGMClient = () => !!game.users.activeGM?.isSelf;

// ---------------------------------------------------------------- numbers (house rules, change here)
export const RULES = {
  bumpDice: "1d4",          // hit a wall / prop / person while being pushed
  fallPer10: "1d6",         // falling: per full 10 ft (5e)
  stepUpFt: 5,              // a ledge higher than this blocks like a wall
  zoneDC: 10,               // DEX save in oil / ice / fire zones
  fireDice: "1d4", burningOilDice: "2d4",
};

// ---------------------------------------------------------------- props (existing lodge art only)
const ART = `modules/${MOD}/assets/lodge`;
export const PROPS = [
  { key: "crate", name: "ลังไม้", img: `${ART}/lodge-parts-crate.webp`, w: 1, h: 1, size: "med", ac: 15, hp: 10, cover: "half", movable: true },
  { key: "kitchen-table", name: "โต๊ะครัว", img: `${ART}/lodge-kitchen-table.webp`, w: 2, h: 2, size: "lg", ac: 15, hp: 18, cover: "half", movable: true },
  { key: "dining-table", name: "โต๊ะอาหารยาว", img: `${ART}/lodge-dining-table.webp`, w: 5, h: 2, size: "huge", ac: 15, hp: 27, cover: "half", movable: false },
  { key: "sideboard", name: "ตู้ไม้เตี้ย", img: `${ART}/lodge-sideboard.webp`, w: 3, h: 1, size: "lg", ac: 15, hp: 18, cover: "three", movable: false },
  { key: "bookshelf", name: "ชั้นหนังสือ", img: `${ART}/lodge-bookshelf.webp`, w: 4, h: 1, size: "lg", ac: 15, hp: 18, cover: "three", movable: false },
  { key: "glass-shelf", name: "ชั้นแก้ว", img: `${ART}/lodge-glass-shelf.webp`, w: 4, h: 1, size: "lg", ac: 13, hp: 8, cover: "three", movable: false },
];
const PROP_FOLDER = "Arkane: ของในฉาก (Prop)";
export const propOf = (tokDoc) => tokDoc?.actor?.getFlag?.(MOD, "prop") ?? null;

export async function ensureProps() {
  if (!game.user.isGM) return 0;
  let folder = game.folders.find((f) => f.type === "Actor" && f.name === PROP_FOLDER);
  if (!folder) folder = await Folder.create({ name: PROP_FOLDER, type: "Actor", color: "#6b4f2a" });
  let made = 0;
  for (const p of PROPS) {
    if (game.actors.find((a) => a.getFlag(MOD, "prop")?.key === p.key)) continue;
    await Actor.create({
      name: p.name, type: "npc", img: p.img, folder: folder.id,
      system: { attributes: { ac: { calc: "flat", flat: p.ac }, hp: { value: p.hp, max: p.hp }, movement: { walk: 0 } }, traits: { size: p.size }, details: { cr: 0, biography: { value: `<p>ของในฉาก: กำบัง${p.cover === "three" ? "สามในสี่" : "ครึ่งตัว"} · ${p.movable ? "ถูกชนแล้วเลื่อนได้ 1 ช่อง" : "หนัก ไม่เลื่อน"} · AC ${p.ac} HP ${p.hp}</p>` } } },
      prototypeToken: { name: p.name, width: p.w, height: p.h, texture: { src: p.img, fit: "contain" }, disposition: 0, displayName: 0, displayBars: 0, actorLink: false, lockRotation: false, sight: { enabled: false } },
      flags: { [MOD]: { prop: { key: p.key, cover: p.cover, movable: p.movable } } },
    });
    made++;
  }
  return made;
}

// ---------------------------------------------------------------- geometry (scene-based: works even if the GM is looking at another scene)
const gsz = (scene) => scene.grid?.size || 100;
const rectOf = (doc) => { const s = gsz(doc.parent); return { x: doc.x, y: doc.y, w: (doc.width ?? 1) * s, h: (doc.height ?? 1) * s }; };
const centerOf = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
const overlap = (a, b, inset = 4) => a.x + inset < b.x + b.w && b.x + inset < a.x + a.w && a.y + inset < b.y + b.h && b.y + inset < a.y + a.h;
function segX(p1, p2, p3, p4) {   // do segments p1p2 and p3p4 cross
  const d = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const d1 = d(p3, p4, p1), d2 = d(p3, p4, p2), d3 = d(p1, p2, p3), d4 = d(p1, p2, p4);
  return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
}
export function wallBetween(scene, a, b) {
  for (const w of scene.walls ?? []) {
    if (!w.move) continue;                                   // no movement restriction
    if (w.door > 0 && w.ds === 1) continue;                  // open door
    const [x1, y1, x2, y2] = w.c;
    if (segX(a, b, { x: x1, y: y1 }, { x: x2, y: y2 })) return true;
  }
  return false;
}
function inShape(sh, p) {
  switch (sh.type) {
    case "rectangle": { const r = (sh.rotation ?? 0) * Math.PI / 180, cx = sh.x + sh.width / 2, cy = sh.y + sh.height / 2;
      const dx = p.x - cx, dy = p.y - cy, lx = dx * Math.cos(-r) - dy * Math.sin(-r), ly = dx * Math.sin(-r) + dy * Math.cos(-r);
      return Math.abs(lx) <= sh.width / 2 && Math.abs(ly) <= sh.height / 2; }
    case "circle": return Math.hypot(p.x - sh.x, p.y - sh.y) <= sh.radius;
    case "ellipse": return ((p.x - sh.x) / (sh.radiusX || 1)) ** 2 + ((p.y - sh.y) / (sh.radiusY || 1)) ** 2 <= 1;
    case "polygon": { const pts = sh.points ?? []; let ins = false;
      for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
        const xi = pts[i], yi = pts[i + 1], xj = pts[j], yj = pts[j + 1];
        if ((yi > p.y) !== (yj > p.y) && p.x < (xj - xi) * (p.y - yi) / ((yj - yi) || 1e-9) + xi) ins = !ins;
      } return ins; }
  }
  return false;
}
const inRegion = (reg, p) => { const sh = reg.shapes ?? []; return sh.some((s) => !s.hole && inShape(s, p)) && !sh.some((s) => s.hole && inShape(s, p)); };

// ---------------------------------------------------------------- ground height (ft)
const HEIGHT_RX = /^(?:สูง|ความสูง|พื้น)\s*(-?\d+)/;
export function heightAt(scene, p) {
  const s = gsz(scene);
  let h = Number(scene.getFlag?.(MOD, "heights")?.[`${Math.floor(p.x / s)},${Math.floor(p.y / s)}`] ?? 0) || 0;
  for (const reg of scene.regions ?? []) { const m = HEIGHT_RX.exec(reg.name ?? ""); if (m && inRegion(reg, p)) h = Number(m[1]); }
  return h;
}

// ---------------------------------------------------------------- push (GM side)
async function hurt(doc, amount, type = "bludgeoning") {
  if (!doc?.actor || !(amount > 0)) return;
  try { await doc.actor.applyDamage([{ value: amount, type }]); } catch { try { await doc.actor.applyDamage(amount); } catch (e) { console.warn(MOD, "arena damage", e); } }
}
export function float(doc, text, kind = "warn") {
  if (!doc) return;
  game.socket.emit(SOCK, { t: "text", scene: doc.parent?.id, token: doc.id, text, kind });
  try {
    if (canvas.scene?.id !== doc.parent?.id) return;
    const tk = doc.object; if (!tk) return;
    const fill = { warn: "#FFB347", bad: "#FF4B4B", miss: "#C8C8C8", hit: "#FF2A2A", good: "#7CFF9A" }[kind] ?? "#FFFFFF";
    canvas.interface.createScrollingText(tk.center, text, { anchor: CONST.TEXT_ANCHOR_POINTS.TOP, direction: CONST.TEXT_ANCHOR_POINTS.TOP, distance: tk.h * 1.2, duration: 2600, fontSize: 34, fill, stroke: 0x000000, strokeThickness: 5, jitter: 0 });
  } catch { /* ignore */ }
}
// who is standing where the pushed token would land
function occupantAt(scene, doc, rect, skip = []) {
  return scene.tokens.find((t) => t.id !== doc.id && !skip.includes(t.id) && !t.hidden && t.actor && !t.getFlag?.(MOD, "ride") && overlap(rectOf(t), rect));
}
// push `doc` `steps` squares in direction dir {dx,dy} (each -1/0/1). Returns lines for the chat card.
export async function gmPush(scene, doc, dir, steps, { prone = false } = {}) {
  const s = gsz(scene), lines = [];
  let r = rectOf(doc), moved = 0, fell = 0;
  const startH = heightAt(scene, centerOf(r));
  let curH = startH;
  for (let i = 0; i < steps; i++) {
    const nr = { ...r, x: r.x + dir.dx * s, y: r.y + dir.dy * s }, c0 = centerOf(r), c1 = centerOf(nr);
    const nh = heightAt(scene, c1);
    if (wallBetween(scene, c0, c1) || nh - curH > RULES.stepUpFt || nr.x < 0 || nr.y < 0) {
      const d = await roll(RULES.bumpDice); await hurt(doc, d.total);
      lines.push(`กระแทก${nh - curH > RULES.stepUpFt ? "ขอบที่สูงกว่า" : "กำแพง"} เจ็บ <b>${d.total}</b> (${RULES.bumpDice})`);
      float(doc, `ชนกำแพง -${d.total}`, "bad");
      break;
    }
    const occ = occupantAt(scene, doc, nr);
    if (occ) {
      const d = await roll(RULES.bumpDice), d2 = await roll(RULES.bumpDice);
      await hurt(doc, d.total); await hurt(occ, d2.total);
      const pr = propOf(occ);
      lines.push(`ชน${pr ? "" : " "}<b>${esc(occ.name)}</b> · ${esc(doc.name)} เจ็บ <b>${d.total}</b> · ${esc(occ.name)} ${pr ? "เสียหาย" : "เจ็บ"} <b>${d2.total}</b>`);
      float(doc, `ชน -${d.total}`, "bad"); float(occ, `-${d2.total}`, "bad");
      if (pr?.movable) {   // a light prop slides one square if there is room behind it
        const orr = rectOf(occ), onr = { ...orr, x: orr.x + dir.dx * s, y: orr.y + dir.dy * s };
        if (!wallBetween(scene, centerOf(orr), centerOf(onr)) && !occupantAt(scene, occ, onr, [doc.id]) && heightAt(scene, centerOf(onr)) - heightAt(scene, centerOf(orr)) <= RULES.stepUpFt) {
          await occ.update({ x: onr.x, y: onr.y }, { arkaneInternal: true, animate: true });
          lines.push(`${esc(occ.name)} ไถลไป 1 ช่อง`);
        }
      }
      break;
    }
    r = nr; moved++;
    if (curH - nh >= 10) { fell = curH - nh; curH = nh; break; }
    curH = nh;
  }
  if (moved) await doc.update({ x: r.x, y: r.y }, { arkaneInternal: true, animate: true });
  if (moved) lines.unshift(`${esc(doc.name)} ถูกดันไป <b>${moved * (scene.grid?.distance ?? 5)} ฟุต</b>`);
  if (fell) {
    const n = Math.floor(fell / 10), d = await roll(`${n}${RULES.fallPer10.slice(1)}`);
    await hurt(doc, d.total); prone = true;
    lines.push(`ตกลงไป <b>${fell} ฟุต</b> เจ็บ <b>${d.total}</b> (${n}${RULES.fallPer10.slice(1)}) แล้วล้ม`);
    float(doc, `ตก ${fell} ฟุต -${d.total}`, "bad");
  }
  if (prone && doc.actor && !propOf(doc)) { try { await doc.actor.toggleStatusEffect?.("prone", { active: true }); } catch { /* ignore */ } float(doc, "ล้ม!", "warn"); if (!fell) lines.push(`${esc(doc.name)} ล้มลง (Prone)`); }
  return lines;
}
// direction of a push: straight away from the pusher (free movement), or the nearest of 8 grid directions on a square grid
export const dirFrom = (fromRect, toRect, scene) => {
  const a = centerOf(fromRect), b = centerOf(toRect), len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const ux = (b.x - a.x) / len, uy = (b.y - a.y) / len;
  if (!scene || scene.grid?.type === CONST.GRID_TYPES.GRIDLESS) return { dx: ux, dy: uy };
  return { dx: Math.round(ux), dy: Math.round(uy) };
};
export { rectOf };

// player side: ask the GM to push (Shove). The GM checks the request before doing it.
export function requestPush(d) {
  const msg = { t: "a-push", user: game.user.id, ...d };
  if (isGMClient()) return gmHandle(msg);
  if (!game.users.activeGM) return ui.notifications.warn("ไม่มี GM ออนไลน์ ระบบผลักให้ไม่ได้");
  game.socket.emit(SOCK, msg);
}
async function gmHandle(d) {
  if (d.t === "a-ignite") return gmIgnite(d);
  if (d.t !== "a-push") return;
  const scene = game.scenes.get(d.scene), doc = scene?.tokens.get(d.token), by = scene?.tokens.get(d.by), u = game.users.get(d.user);
  if (!doc || !by || !u) return;
  if (!u.isGM && !by.actor?.testUserPermission(u, "OWNER")) return;          // only the owner of the shover
  const A = rectOf(by), B = rectOf(doc), s = gsz(scene);
  const gap = Math.max(A.x - (B.x + B.w), B.x - (A.x + A.w), A.y - (B.y + B.h), B.y - (A.y + A.h), 0);
  if (gap > (scene.grid?.type === CONST.GRID_TYPES.GRIDLESS ? s / 2 : 1)) return;   // must be adjacent (free movement: within half a square)
  const lines = await gmPush(scene, doc, dirFrom(A, B, scene), 1);
  await say(`<b>${esc(by.name)}</b> ผลัก <b>${esc(doc.name)}</b><br>${lines.join("<br>") || "ไม่เลื่อน"}`, by);
  void s;
}

// ---------------------------------------------------------------- surface zones
export const ZONES = {
  oil: { label: "น้ำมัน", color: "#2b2b2b", rx: /น้ำมัน|oil/i },
  ice: { label: "น้ำแข็ง", color: "#bfe6f5", rx: /น้ำแข็ง|ice/i },
  mud: { label: "โคลน", color: "#5a4632", rx: /โคลน|mud/i },
  fire: { label: "ไฟ", color: "#e8590c", rx: /ไฟ|fire/i },
  water: { label: "น้ำ", color: "#3b7dd8", rx: /น้ำ|water/i },   // checked last: "น้ำมัน" / "น้ำแข็ง" contain "น้ำ"
};
const ZONE_NAME = /^(?:zone|โซน)\s*[:：]?\s*/i;
function zoneKind(reg) {
  const f = reg.getFlag?.(MOD, "zone")?.kind; if (f && ZONES[f]) return f;
  const n = reg.name ?? ""; if (!ZONE_NAME.test(n)) return null;
  const rest = n.replace(ZONE_NAME, "");
  return Object.keys(ZONES).find((k) => ZONES[k].rx.test(rest)) ?? null;
}
export function zonesAt(scene, doc) {
  const r = rectOf(doc), s = gsz(scene), pts = [];
  for (let x = r.x + s / 2; x < r.x + r.w; x += s) for (let y = r.y + s / 2; y < r.y + r.h; y += s) pts.push({ x, y });
  const kinds = new Set();
  for (const reg of scene.regions ?? []) { const k = zoneKind(reg); if (k && pts.some((p) => inRegion(reg, p))) kinds.add(k); }
  return kinds;
}
// what a zone does to a creature that starts its turn in it
function proposal(kinds, doc) {
  const out = { save: null, notes: [] };
  const fire = kinds.has("fire") && !kinds.has("water");
  if (kinds.has("fire") && kinds.has("water")) out.notes.push("น้ำดับไฟ ไฟไม่มีผล");
  const slip = (kinds.has("oil") || kinds.has("ice")) && !(doc.actor?.statuses?.has?.("prone"));
  if (fire || slip) out.save = { dc: RULES.zoneDC, prone: slip, dice: fire ? (kinds.has("oil") ? RULES.burningOilDice : RULES.fireDice) : null,
    why: [fire && (kinds.has("oil") ? "น้ำมันติดไฟ" : "ไฟ"), slip && (kinds.has("ice") ? "พื้นน้ำแข็งลื่น" : "พื้นน้ำมันลื่น")].filter(Boolean).join(" + ") };
  if (kinds.has("mud") || kinds.has("ice")) out.notes.push("พื้นยากลำบาก (Difficult Terrain) เดินเสียระยะ 2 เท่า");
  if (kinds.has("water")) out.notes.push("ตัวเปียกน้ำ (สถานะ \"เปียกน้ำ\" · น้ำล้างน้ำมันออก)");
  if (kinds.has("oil") && !kinds.has("water")) out.notes.push("ตัวเปียกน้ำมัน (สถานะ \"เปียกน้ำมัน\")");
  return out;
}
const describe = (p) => {
  const s = p.save ? `เซฟ DEX DC ${p.save.dc} (${p.save.why}) · พลาด = ${[p.save.dice && `${p.save.dice} Fire`, p.save.prone && "ล้ม (Prone)"].filter(Boolean).join(" + ")}` : "";
  return [s, ...p.notes].filter(Boolean).join("<br>");
};
function fireOnly(p) {   // entering fire on a turn: only the burn, no slipping
  const s = p.save; p.notes = [];
  p.save = s?.dice ? { ...s, prone: false, why: s.why.split(" + ")[0] } : null;
  return p;
}
async function resolveZone(scene, doc, { enter = false } = {}) {
  let p = proposal(zonesAt(scene, doc), doc); if (enter) p = fireOnly(p);
  if (enter && !p.save) return;
  if (!p.save) return say(`<b>${esc(doc.name)}</b> เริ่มเทิร์นในโซน: ${p.notes.join(" · ")}`, doc);
  const sv = await roll("1d20 + @m", { m: saveMod(doc.actor, "dex") }), ok = sv.total >= p.save.dc;
  const lines = [`เซฟ DEX <b>${sv.total}</b> (DC ${p.save.dc}) → ${ok ? "ผ่าน" : "พลาด"}`];
  if (!ok) {
    if (p.save.dice) { const d = await roll(p.save.dice); await hurt(doc, d.total, "fire"); lines.push(`ไฟลวก <b>${d.total}</b> Fire`); float(doc, `-${d.total} ไฟ`, "bad"); }
    if (p.save.prone) { try { await doc.actor.toggleStatusEffect?.("prone", { active: true }); } catch { /* ignore */ } lines.push("ลื่นล้ม (Prone)"); float(doc, "ลื่นล้ม!", "warn"); }
  } else float(doc, "เซฟผ่าน", "good");
  return say(`<div class="rw-title">${esc(doc.name)} · ${esc(p.save.why)}</div>${lines.join("<br>")}${p.notes.length ? `<br><small>${p.notes.join(" · ")}</small>` : ""}`, doc);
}
// a zone with a duration ends when its combat round is reached OR when that much game time has passed (1 round = 6 s),
// so zones placed or left outside combat also run out (game time moves with combat rounds, rests and the GM's time controls)
async function expireZones(scene, round = null) {
  const now = game.time.worldTime;
  const old = scene.regions.filter((r) => {
    const z = r.getFlag(MOD, "zone"); if (!z) return false;
    return (z.until != null && round != null && round >= z.until) || (z.untilTime != null && now >= z.untilTime);
  }).map((r) => r.id);
  if (old.length) await scene.deleteEmbeddedDocuments("Region", old);
  return old.length;
}
async function zoneTurnStart(combat) {
  const scene = combat.scene ?? game.scenes.get(combat.sceneId) ?? canvas.scene; if (!scene) return;
  await expireZones(scene, combat.round);
  const mode = game.settings.get(MOD, "zoneMode");
  const doc = combat.combatant?.token; if (!doc?.actor || propOf(doc)) return;
  await soak(doc);
  if (mode === "off") return;
  const kinds = zonesAt(scene, doc); if (!kinds.size) return;
  const p = proposal(kinds, doc); if (!p.save && !p.notes.length) return;
  if (p.save?.dice) burnedNow(doc);
  if (mode === "auto" || !p.save) return resolveZone(scene, doc);
  pingGM(`${doc.name} เริ่มเทิร์นในโซน`);
  return gmWhisper(`<div class="rw-title">โซน: ${esc(doc.name)} เริ่มเทิร์นใน${[...kinds].map((k) => ZONES[k].label).join(" + ")}</div>${describe(p)}
    <div style="display:flex;gap:6px;margin-top:6px"><button type="button" class="arkane-zone" data-op="ok" data-scene="${scene.id}" data-token="${doc.id}">อนุมัติ (ทอยเซฟ)</button>
    <button type="button" class="arkane-zone" data-op="no" data-scene="${scene.id}" data-token="${doc.id}">ปฏิเสธ</button>
    <button type="button" class="arkane-zone" data-op="auto" data-scene="${scene.id}" data-token="${doc.id}">ปล่อย Auto</button></div>`);
}
// ---------------------------------------------------------------- entering fire (house rule 2026-11-28, like 2024 area spells):
// a creature that moves into fire, or stands where fire starts, burns at once - at most once per turn (the turn-start burn counts too)
const burned = new Map();
const turnKey = () => { const c = game.combat; return c?.started ? `${c.id}.${c.round}.${c.turn}` : `t${Math.floor(game.time.worldTime / 6)}`; };
function burnedNow(doc) { const k = turnKey(); if (burned.get(doc.id) === k) return false; burned.set(doc.id, k); return true; }
async function enterFire(doc) {
  const scene = doc?.parent; if (!scene || !doc.actor || doc.hidden || propOf(doc)) return;
  const mode = game.settings.get(MOD, "zoneMode"); if (mode === "off") return;
  const p = fireOnly(proposal(zonesAt(scene, doc), doc)); if (!p.save) return;
  if (!burnedNow(doc)) return;
  if (mode === "auto") return resolveZone(scene, doc, { enter: true });
  pingGM(`${doc.name} โดนไฟ`);
  return gmWhisper(`<div class="rw-title">โซน: ${esc(doc.name)} อยู่ในไฟ (เดินเข้า / ไฟเพิ่งลุก)</div>${describe(p)}
    <div style="display:flex;gap:6px;margin-top:6px"><button type="button" class="arkane-zone" data-op="ok" data-enter="1" data-scene="${scene.id}" data-token="${doc.id}">อนุมัติ (ทอยเซฟ)</button>
    <button type="button" class="arkane-zone" data-op="no" data-scene="${scene.id}" data-token="${doc.id}">ปฏิเสธ</button>
    <button type="button" class="arkane-zone" data-op="auto" data-enter="1" data-scene="${scene.id}" data-token="${doc.id}">ปล่อย Auto</button></div>`);
}
const enterScene = (scene) => { for (const t of scene?.tokens ?? []) enterFire(t).catch((e) => console.warn(MOD, "enter fire", e)); };

// ---------------------------------------------------------------- end of round: what the zones do to each other (Issue #1)
// Rules (house, chosen by the DM 2026-11-28): water puts out fire · fire melts ice into water · fire spreads into oil it touches
// (the whole oil patch catches fire next round) · burning oil burns 3 rounds, then the fire and the oil are gone ·
// water only freezes when the DM presses "แช่แข็ง". Nothing changes until the DM approves (or the setting is Auto).
const OIL_BURN_ROUNDS = 3;
const blobsOf = (reg) => (reg.shapes ?? []).filter((sh) => !sh.hole).map((sh) => {
  if (sh.type === "circle") return { c: true, x: sh.x, y: sh.y, r: sh.radius };
  if (sh.type === "ellipse") return { c: true, x: sh.x, y: sh.y, r: Math.max(sh.radiusX || 0, sh.radiusY || 0) };
  if (sh.type === "rectangle") { const rad = (sh.rotation ?? 0) * Math.PI / 180, w = sh.width, h = sh.height, cx = sh.x + w / 2, cy = sh.y + h / 2;
    const hw = (Math.abs(Math.cos(rad)) * w + Math.abs(Math.sin(rad)) * h) / 2, hh = (Math.abs(Math.sin(rad)) * w + Math.abs(Math.cos(rad)) * h) / 2;
    return { x0: cx - hw, y0: cy - hh, x1: cx + hw, y1: cy + hh }; }
  const pts = sh.points ?? []; const xs = pts.filter((_, i) => i % 2 === 0), ys = pts.filter((_, i) => i % 2 === 1);
  return xs.length ? { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) } : null;
}).filter(Boolean);
const boxGap = (b, x, y) => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.y0 - y, 0, y - b.y1));
function blobsTouch(a, b, tol) {
  if (a.c && b.c) return Math.hypot(a.x - b.x, a.y - b.y) <= a.r + b.r + tol;
  if (a.c) return boxGap(b, a.x, a.y) <= a.r + tol;
  if (b.c) return boxGap(a, b.x, b.y) <= b.r + tol;
  return Math.max(a.x0 - b.x1, b.x0 - a.x1, 0) <= tol && Math.max(a.y0 - b.y1, b.y0 - a.y1, 0) <= tol;
}
const zonesTouch = (scene, ra, rb, tol) => { const A = blobsOf(ra), B = blobsOf(rb); return A.some((a) => B.some((b) => blobsTouch(a, b, tol))); };
const zoneLabel = (reg) => `${reg.name ?? "Zone"}`;
// work out this round's changes (nothing is applied here)
export function planTick(scene) {
  const tol = gsz(scene) / 2, ops = [], gone = new Set();
  const zs = (scene.regions ?? []).map((r) => ({ r, k: zoneKind(r), f: r.getFlag?.(MOD, "zone") ?? {} })).filter((z) => z.k);
  const of = (k) => zs.filter((z) => z.k === k && !gone.has(z.r.id));
  // 1) water puts out fire
  for (const f of of("fire")) if (of("water").some((w) => zonesTouch(scene, f.r, w.r, 0))) { ops.push({ op: "delete", id: f.r.id, why: `น้ำดับ ${zoneLabel(f.r)}` }); gone.add(f.r.id); }
  const litThisRound = of("fire");   // fires still burning this round (a patch that burns out now can still spread before it dies)
  // 2) fire melts ice into water
  for (const i of of("ice")) if (of("fire").some((f) => zonesTouch(scene, i.r, f.r, 0))) ops.push({ op: "kind", id: i.r.id, kind: "water", why: `ไฟละลาย ${zoneLabel(i.r)} กลายเป็นน้ำ` });
  // 3) burning oil counts down; when it is done the fire and the oil go
  const burning = new Set();
  for (const f of of("fire").filter((z) => z.f.oil)) {
    const oil = scene.regions.get(f.f.oil), left = Number(f.f.left ?? OIL_BURN_ROUNDS) - 1;
    if (!oil || left <= 0) { ops.push({ op: "delete", id: f.r.id, auto: true, why: "น้ำมันไหม้หมด ไฟดับ" }); gone.add(f.r.id); if (oil) { ops.push({ op: "delete", id: oil.id, auto: true, why: `${zoneLabel(oil)} ไหม้หมดแล้ว` }); gone.add(oil.id); } }
    else { ops.push({ op: "burn", id: f.r.id, left, auto: true, why: `น้ำมันยังลุกไหม้ (เหลือ ${left} รอบ)` }); burning.add(f.f.oil); }
  }
  // 4) fire spreads into oil it touches (the whole patch)
  for (const o of of("oil")) {
    if (burning.has(o.r.id) || zs.some((z) => z.f.oil === o.r.id)) continue;
    const src = litThisRound.find((f) => zonesTouch(scene, o.r, f.r, tol));
    if (src) ops.push({ op: "ignite", oil: o.r.id, why: `ไฟจาก ${zoneLabel(src.r)} ลามไป ${zoneLabel(o.r)} (ลุกทั้งแอ่ง ไหม้ ${OIL_BURN_ROUNDS} รอบ)` });
  }
  return ops;
}
async function setKind(scene, id, kind) {
  const reg = scene.regions.get(id); if (!reg) return;
  const z = ZONES[kind];
  await reg.update({ name: `Zone: ${z.label}`, color: z.color, [`flags.${MOD}.zone.kind`]: kind });
}
export async function applyTick(scene, ops, round = null) {
  const del = [];
  for (const o of ops) {
    try {
      if (o.op === "delete") del.push(o.id);
      else if (o.op === "kind") await setKind(scene, o.id, o.kind);
      else if (o.op === "burn") await scene.regions.get(o.id)?.setFlag(MOD, "zone", { ...(scene.regions.get(o.id)?.getFlag(MOD, "zone") ?? {}), left: o.left });
      else if (o.op === "ignite") {
        const oil = scene.regions.get(o.oil); if (!oil || scene.regions.some((r) => r.getFlag(MOD, "zone")?.oil === oil.id)) continue;   // gone, or already burning
        await scene.createEmbeddedDocuments("Region", [{ name: "Zone: ไฟ (น้ำมันติดไฟ)", color: ZONES.fire.color, visibility: CONST.REGION_VISIBILITY?.ALWAYS ?? 2,
          shapes: oil.toObject().shapes, flags: { [MOD]: { zone: { kind: "fire", made: round, until: null, untilTime: null, oil: oil.id, left: OIL_BURN_ROUNDS } } } }]);
      }
    } catch (e) { console.warn(MOD, "zone tick", o, e); }
  }
  const ids = [...new Set(del)].filter((id) => scene.regions.get(id));
  if (ids.length) await scene.deleteEmbeddedDocuments("Region", ids);
}
const freezeButtons = (scene) => {
  const ws = (scene.regions ?? []).filter((r) => zoneKind(r) === "water");
  return ws.length ? `<div style="margin-top:6px"><small>แช่แข็งน้ำ (DM สั่งเท่านั้น):</small> ${ws.map((w) => `<button type="button" class="arkane-freeze" data-scene="${scene.id}" data-region="${w.id}">❄ ${esc(w.name)}</button>`).join(" ")}</div>` : "";
};
async function zoneTick(combat) {
  const scene = combat.scene ?? game.scenes.get(combat.sceneId) ?? canvas.scene; if (!scene) return;
  const mode = game.settings.get(MOD, "zoneMode"); if (mode === "off") return;
  const all = planTick(scene); if (!all.length) return;
  // the burn-out countdown is only a timer: it always runs (house rule 2026-11-28); spreading / dousing / melting wait for the DM
  const timer = mode === "auto" ? all : all.filter((o) => o.auto), ops = mode === "auto" ? [] : all.filter((o) => !o.auto);
  if (timer.length) await applyTick(scene, timer, combat.round);
  const li = (l) => `<ul>${l.map((o) => `<li>${esc(o.why)}</li>`).join("")}</ul>`;
  if (!ops.length) return gmWhisper(`<div class="rw-title">จบรอบ ${combat.round - 1}: โซนเปลี่ยน${mode === "auto" ? " (Auto)" : ""}</div>${li(timer)}${freezeButtons(scene)}`);
  pingGM(`จบรอบ ${combat.round - 1} โซนจะเปลี่ยน`);
  return ChatMessage.create({ whisper: ChatMessage.getWhisperRecipients("GM").map((u) => u.id), flags: { [MOD]: { zoneTick: { scene: scene.id, round: combat.round, ops } } },
    content: `<div class="rw-card">${timer.length ? `<div class="rw-title">จบรอบ ${combat.round - 1}: นับถอยหลังแล้ว</div>${li(timer)}` : ""}<div class="rw-title">จบรอบ ${combat.round - 1}: โซนจะเปลี่ยนแบบนี้</div>${li(ops)}
    <div style="display:flex;gap:6px;margin-top:6px"><button type="button" class="arkane-tick" data-op="ok">อนุมัติ</button><button type="button" class="arkane-tick" data-op="no">ปฏิเสธ</button><button type="button" class="arkane-tick" data-op="auto">ปล่อย Auto</button></div>${freezeButtons(scene)}</div>` });
}
// ---------------------------------------------------------------- fire damage on a creature standing in oil lights the oil (house rule, 2026-11-28)
// Any damage roll of type Fire (Fire Bolt, incendiary rounds, ...) aimed at a target who stands in an unlit oil zone:
// the whole oil patch catches fire and burns 3 rounds, same as when fire spreads into it. The DM approves first (or Auto / Off).
function oilUnder(scene, doc) {
  const r = rectOf(doc), s = gsz(scene), pts = [];
  for (let x = r.x + s / 2; x < r.x + r.w; x += s) for (let y = r.y + s / 2; y < r.y + r.h; y += s) pts.push({ x, y });
  const lit = new Set(scene.regions.map((g) => g.getFlag?.(MOD, "zone")?.oil).filter(Boolean));
  return scene.regions.filter((g) => zoneKind(g) === "oil" && !lit.has(g.id) && pts.some((p) => inRegion(g, p)));
}
export function requestIgnite(d) {
  const msg = { t: "a-ignite", user: game.user.id, ...d };
  if (isGMClient()) return gmIgnite(msg);
  if (game.users.activeGM) game.socket.emit(SOCK, msg);
}
async function gmIgnite(d) {
  const scene = game.scenes.get(d.scene), u = game.users.get(d.user), by = scene?.tokens.get(d.by);
  if (!scene || !u) return;
  if (!u.isGM && !by?.actor?.testUserPermission(u, "OWNER")) return;          // only the owner of the attacker
  if (game.settings.get(MOD, "zoneMode") === "off") return;
  const ops = [], hit = [];
  for (const id of d.tokens ?? []) {
    const doc = scene.tokens.get(id); if (!doc) continue;
    for (const oil of oilUnder(scene, doc)) if (!ops.some((o) => o.oil === oil.id)) {
      ops.push({ op: "ignite", oil: oil.id, why: `${d.src ?? "ไฟ"} โดน ${doc.name} ที่ยืนใน${zoneLabel(oil)} → น้ำมันลุกทั้งแอ่ง ไหม้ ${OIL_BURN_ROUNDS} รอบ` });
      hit.push(doc);
    }
  }
  if (!ops.length) return;
  return proposeIgnite(scene, ops, hit);
}
const FIRE_NAME = /fire|flame|burn|inferno|scorch|ไฟ|เพลิง|เผา/i;
const partsFire = (act) => [...(act?.damage?.parts ?? [])].some((p) => [...(p?.types ?? [])].includes("fire"));
function fireOrigin(o) {   // an activity or item (or its uuid) that deals Fire damage
  if (typeof o === "string") { try { o = fromUuidSync(o); } catch { o = null; } }
  if (!o) return false;
  if (o.documentName === "Item") return [...(o.system?.activities ?? [])].some(partsFire) || [...(o.system?.damage?.base?.types ?? [])].includes("fire");
  return partsFire(o) || fireOrigin(o.item);
}
// GM client: a damage roll whose type is Fire, aimed at a creature in oil
function onDamageMessage(msg) {
  if (!isGMClient()) return;
  const f = msg.flags?.dnd5e ?? {};
  const isDamage = msg.type === "damage" || f.roll?.type === "damage" || (msg.rolls ?? []).some((r) => r?.constructor?.name === "DamageRoll");
  if (!isDamage) return;
  const types = (msg.rolls ?? []).flatMap((r) => [r?.options?.type, ...(r?.options?.types ?? [])]).filter(Boolean);
  let act = null; try { act = msg.getAssociatedActivity?.() ?? null; } catch { /* ignore */ }
  let item = act?.item ?? null; if (!item) { try { item = msg.getAssociatedItem?.() ?? null; } catch { /* ignore */ } }
  const fire = types.includes("fire") || (!types.length && (fireOrigin(act) || fireOrigin(item)));
  if (!fire) return;
  const scene = game.scenes.get(msg.speaker?.scene) ?? canvas.scene; if (!scene) return;
  // targets: dnd5e 6 keeps them on the message; else whatever the roller has targeted
  const uu = [...(msg.system?.targets ?? []), ...(f.targets ?? [])].map((t) => t?.token ?? t?.uuid ?? t?.actor).filter(Boolean);
  let docs = uu.map((u) => { try { const d = fromUuidSync(u); return d?.documentName === "Token" ? d : d?.getActiveTokens?.()[0]?.document; } catch { return null; } }).filter((d) => d?.parent === scene);
  if (!docs.length) docs = [...(msg.author?.targets ?? [])].map((t) => t.document).filter((d) => d?.parent === scene);
  console.info(MOD, "fire damage", item?.name, "targets:", docs.map((d) => d.name), "oil:", docs.map((d) => oilUnder(scene, d).length));
  if (!docs.length) return;
  gmIgnite({ t: "a-ignite", user: game.users.activeGM?.id, scene: scene.id, tokens: docs.map((d) => d.id), src: item?.name ?? "ไฟ" }).catch((e) => console.warn(MOD, "ignite", e));
}
// ---------------------------------------------------------------- a Fire area (spell template) over oil lights the oil (house rule ก)
function areaTest(doc) {
  if (doc.documentName === "Region") return (p) => inRegion(doc, p);
  const shape = doc.object?.shape; if (!shape?.contains) return null;
  return (p) => shape.contains(p.x - doc.x, p.y - doc.y);
}
function oilInArea(scene, doc) {
  const test = areaTest(doc); if (!test) return [];
  const step = gsz(scene) / 4, lit = new Set(scene.regions.map((g) => g.getFlag?.(MOD, "zone")?.oil).filter(Boolean));
  return scene.regions.filter((g) => {
    if (g.id === doc.id || zoneKind(g) !== "oil" || lit.has(g.id)) return false;
    return blobsOf(g).some((b) => {
      const bx = b.c ? { x0: b.x - b.r, y0: b.y - b.r, x1: b.x + b.r, y1: b.y + b.r } : b;
      for (let x = bx.x0; x <= bx.x1; x += step) for (let y = bx.y0; y <= bx.y1; y += step) { const p = { x, y }; if (inRegion(g, p) && test(p)) return true; }
      return false;
    });
  });
}
async function onAreaPlaced(doc) {
  if (!isGMClient() || doc.getFlag?.(MOD, "zone") || doc.getFlag?.(MOD, "oil")) return;   // our own zones / old lantern circles
  const origin = doc.flags?.dnd5e?.origin ?? doc.flags?.dnd5e?.item; if (!origin) return;
  let o = null; try { o = fromUuidSync(origin); } catch { /* ignore */ }
  const item = o?.documentName === "Item" ? o : o?.item;
  if (!fireOrigin(o)) return;
  const scene = doc.parent; if (!scene || game.settings.get(MOD, "zoneMode") === "off") return;
  await new Promise((r) => setTimeout(r, 400));   // let the template draw so its shape exists
  const oils = oilInArea(scene, doc); if (!oils.length) return;
  const ops = oils.map((g) => ({ op: "ignite", oil: g.id, why: `${item?.name ?? "เวทไฟ"} ลงบน${zoneLabel(g)} → น้ำมันลุกทั้งแอ่ง ไหม้ ${OIL_BURN_ROUNDS} รอบ` }));
  return proposeIgnite(scene, ops, []);
}
async function proposeIgnite(scene, ops, hit) {
  const round = game.combat?.started ? game.combat.round : null;
  const list = `<ul>${ops.map((o) => `<li>${esc(o.why)}</li>`).join("")}</ul>`;
  if (game.settings.get(MOD, "zoneMode") === "auto") {
    await applyTick(scene, ops, round);
    for (const doc of hit) float(doc, "น้ำมันติดไฟ!", "bad");
    return gmWhisper(`<div class="rw-title">น้ำมันติดไฟ (Auto)</div>${list}`);
  }
  pingGM("ไฟโดนน้ำมัน จะให้ติดไฟไหม");
  return ChatMessage.create({ whisper: ChatMessage.getWhisperRecipients("GM").map((u) => u.id), flags: { [MOD]: { zoneTick: { scene: scene.id, round, ops } } },
    content: `<div class="rw-card"><div class="rw-title">ไฟโดนน้ำมัน: จะให้ติดไฟไหม</div>${list}
    <div style="display:flex;gap:6px;margin-top:6px"><button type="button" class="arkane-tick" data-op="ok">อนุมัติ (ติดไฟ)</button><button type="button" class="arkane-tick" data-op="no">ปฏิเสธ</button><button type="button" class="arkane-tick" data-op="auto">ปล่อย Auto</button></div></div>` });
}
// ---------------------------------------------------------------- thrown oil lantern: spills an oil zone that is already burning (house rule ค)
export async function spillOil(scene, pt, radiusFt = 5, { lit = true } = {}) {
  const px = gsz(scene) / (scene.grid?.distance || 5), round = game.combat?.started ? game.combat.round : null;
  const vis = CONST.REGION_VISIBILITY?.ALWAYS ?? 2, shapes = [{ type: "circle", x: pt.x, y: pt.y, radius: radiusFt * px }];
  const [oil] = await scene.createEmbeddedDocuments("Region", [{ name: "Zone: น้ำมัน (ตะเกียงแตก)", color: ZONES.oil.color, visibility: vis, shapes,
    flags: { [MOD]: { zone: { kind: "oil", made: round, until: null, untilTime: null } } } }]);
  if (lit && oil) await scene.createEmbeddedDocuments("Region", [{ name: "Zone: ไฟ (น้ำมันติดไฟ)", color: ZONES.fire.color, visibility: vis, shapes,
    flags: { [MOD]: { zone: { kind: "fire", made: round, until: null, untilTime: null, oil: oil.id, left: OIL_BURN_ROUNDS } } } }]);
  return oil;
}

export async function freezeWater() {   // DM: pick water zones in this scene to freeze
  if (!game.user.isGM) return ui.notifications.warn("เฉพาะ GM");
  const ws = canvas.scene.regions.filter((r) => zoneKind(r) === "water");
  if (!ws.length) return ui.notifications.info("ฉากนี้ไม่มีโซนน้ำ");
  for (const w of ws) await setKind(canvas.scene, w.id, "ice");
  ui.notifications.info(`แช่แข็งโซนน้ำ ${ws.length} โซน`);
}
// ---------------------------------------------------------------- wet / oil-soaked (status shown on the token; no extra rules yet)
// stand in oil -> "เปียกน้ำมัน" (stays until washed in water or the DM removes it) · stand in water -> "เปียกน้ำ" (washes oil off;
// dries 1 minute = 60 s of game time after leaving the water)
const WET_SECONDS = 60, OIL_SECONDS = 60;   // 1 minute (10 rounds) after leaving the water / oil
export const SOAK = [
  { id: "oiled", name: "เปียกน้ำมัน", img: `modules/${MOD}/hud/status-oiled.svg`, description: "ตัวเปียกน้ำมันจากการยืนในโซนน้ำมัน · แห้งเองหลังออกจากน้ำมัน 1 นาที (10 รอบ) · ลงน้ำล้างออกทันที" },
  { id: "wet", name: "เปียกน้ำ", img: `modules/${MOD}/hud/status-wet.svg`, description: "ตัวเปียกน้ำจากการยืนในโซนน้ำ · แห้งเองหลังออกจากน้ำ 1 นาที (10 รอบ)" },
];
async function soak(doc) {
  const a = doc?.actor; if (!a || propOf(doc) || !doc.parent) return;
  const k = zonesAt(doc.parent, doc), has = (id) => !!a.statuses?.has?.(id);
  try {
    if (k.has("water")) {
      if (has("oiled")) { await a.toggleStatusEffect("oiled", { active: false }); float(doc, "น้ำล้างน้ำมันออก", "good"); }
      if (!has("wet")) { await a.toggleStatusEffect("wet", { active: true }); float(doc, "เปียกน้ำ!", "warn"); }
      await a.setFlag(MOD, "wetUntil", game.time.worldTime + WET_SECONDS);
    } else if (k.has("oil")) {
      if (!has("oiled")) { await a.toggleStatusEffect("oiled", { active: true }); float(doc, "เปียกน้ำมัน!", "warn"); }
      await a.setFlag(MOD, "oilUntil", game.time.worldTime + OIL_SECONDS);
    }
  } catch (e) { console.warn(MOD, "soak", e); }
}
const soakScene = (scene) => { for (const t of scene?.tokens ?? []) if (t.actor && !t.hidden) soak(t); };
async function dryOff() {
  const now = game.time.worldTime;
  for (const sc of game.scenes) for (const t of sc.tokens) {
    const a = t.actor; if (!a) continue;
    for (const [id, kind, key, sec, text] of [["wet", "water", "wetUntil", WET_SECONDS, "ตัวแห้งแล้ว"], ["oiled", "oil", "oilUntil", OIL_SECONDS, "น้ำมันแห้งแล้ว"]]) {
      if (!a.statuses?.has?.(id)) continue;
      const until = Number(a.getFlag(MOD, key) ?? 0);
      if (zonesAt(sc, t).has(kind) || !until) { await a.setFlag(MOD, key, now + sec).catch(() => {}); continue; }   // still in it / no timer yet
      if (now >= until) { await a.toggleStatusEffect(id, { active: false }).catch(() => {}); float(t, text, "good"); }
    }
  }
}
const AUTO_NOTE = "<p><i>เปลี่ยนเป็น Auto แล้ว: ตั้งค่า \"ผลของโซนพื้นผิว\" = อัตโนมัติ (เปลี่ยนกลับได้ใน Configure Settings)</i></p>";
// live preview: a circle of the real size follows the mouse · wheel = size (5 ft steps) · click = place · Shift+click = place and keep going · Esc / right click = stop
function previewZone(kind, startFt, onPlace) {
  return new Promise((resolve) => {
    const z = ZONES[kind], col = Number.parseInt(z.color.slice(1), 16), dist = canvas.scene.grid.distance || 5, px = canvas.grid.size / dist;
    let ft = startFt, pos = canvas.mousePosition ? { ...canvas.mousePosition } : { x: 0, y: 0 };
    const layer = canvas.interface ?? canvas.tokens, box = new PIXI.Container(); box.eventMode = "none"; box.zIndex = 2000;
    const g = new PIXI.Graphics();
    const style = new PIXI.TextStyle({ fontFamily: "Signika, sans-serif", fontSize: 26, fill: "#ffffff", stroke: "#000000", strokeThickness: 5, align: "center" });
    const txt = new PIXI.Text("", style); txt.anchor.set(0.5, 1);
    const tip = new PIXI.Text("ล้อเมาส์ = ปรับขนาด · คลิก = วาง · Shift+คลิก = วางต่อ · Esc/คลิกขวา = เลิก", { ...style, fontSize: 18, strokeThickness: 4 }); tip.anchor.set(0.5, 0);
    box.addChild(g, txt, tip); layer.addChild(box);
    const draw = () => {
      const r = ft * px; g.clear();
      g.lineStyle(4, col, 0.95); g.beginFill(col, 0.28); g.drawCircle(pos.x, pos.y, r); g.endFill();
      g.lineStyle(2, 0xffffff, 0.8); g.moveTo(pos.x, pos.y); g.lineTo(pos.x + r, pos.y);   // radius line
      g.lineStyle(0); g.beginFill(0xffffff, 1); g.drawCircle(pos.x, pos.y, 4); g.endFill();
      txt.text = `${z.label} · รัศมี ${ft} ฟุต (กว้าง ${ft * 2} ฟุต)`; txt.position.set(pos.x, pos.y - r - 6);
      tip.position.set(pos.x, pos.y + r + 6);
    };
    const placed = [];
    let over = false;
    const finish = () => {
      if (over) return; over = true;
      canvas.stage.off("pointermove", onMove); canvas.stage.off("pointerdown", onDown);
      window.removeEventListener("keydown", onKey, true); window.removeEventListener("wheel", onWheel, { capture: true });
      window.removeEventListener("contextmenu", onCtx, true);
      box.destroy({ children: true }); resolve(placed);
    };
    const onMove = (ev) => { try { pos = ev.getLocalPosition(canvas.stage); } catch { pos = canvas.mousePosition; } draw(); };
    const onDown = (ev) => {
      if (ev.button === 2) return finish();
      if (ev.button !== 0) return;
      try { pos = ev.getLocalPosition(canvas.stage); } catch { /* keep */ }
      const pt = { x: pos.x, y: pos.y, ft }; placed.push(pt); onPlace?.(pt);
      if (!(ev.shiftKey || ev.data?.originalEvent?.shiftKey)) finish(); else draw();
    };
    const onKey = (ev) => { if (ev.key === "Escape") { ev.stopPropagation(); finish(); } };
    const onCtx = (ev) => { ev.preventDefault(); ev.stopPropagation(); finish(); };
    const onWheel = (ev) => { ev.preventDefault(); ev.stopPropagation(); ft = Math.max(5, Math.min(60, ft + (ev.deltaY < 0 ? 5 : -5))); draw(); };
    canvas.stage.on("pointermove", onMove); canvas.stage.on("pointerdown", onDown);
    window.addEventListener("keydown", onKey, true); window.addEventListener("wheel", onWheel, { capture: true, passive: false });
    window.addEventListener("contextmenu", onCtx, true);
    draw();
  });
}
async function createZone(kind, pt, ft, dur) {
  const z = ZONES[kind], px = canvas.grid.size / (canvas.scene.grid.distance || 5), round = game.combat?.started ? game.combat.round : null;
  const untilTime = dur ? game.time.worldTime + dur * (CONFIG.time?.roundTime || 6) : null;
  await canvas.scene.createEmbeddedDocuments("Region", [{ name: `Zone: ${z.label}`, color: z.color, visibility: CONST.REGION_VISIBILITY?.ALWAYS ?? 2,
    shapes: [{ type: "circle", x: pt.x, y: pt.y, radius: ft * px }],
    flags: { [MOD]: { zone: { kind, made: round, until: dur && round != null ? round + dur : null, untilTime } } } }]);
}
export async function placeZone(kindIn = null) {
  if (!game.user.isGM) return ui.notifications.warn("เฉพาะ GM");
  let kind = kindIn, ft = 10, dur = 0;
  if (!kind) {
    const btn = (k) => ({ action: k, label: ZONES[k].label, callback: (ev, b) => ({ kind: k, ...new foundry.applications.ux.FormDataExtended(b.form).object }) });
    const res = await foundry.applications.api.DialogV2.wait({ window: { title: "วางโซนพื้นผิว" },
      content: `<p>กดชนิดโซนที่จะวาง แล้ววงตัวอย่างขนาดจริงจะตามเมาส์ · ล้อเมาส์ปรับขนาด (ทีละ 5 ฟุต) · คลิกวาง · Shift+คลิกวางหลายวง</p>
        <label>เริ่มที่รัศมี <select name="r">${[5, 10, 15, 20, 30].map((n) => `<option value="${n}" ${n === 10 ? "selected" : ""}>${n} ฟุต</option>`).join("")}</select></label>
        <label>อยู่กี่รอบ <input name="dur" type="number" min="0" value="0"> <small>(1 รอบ = 6 วินาทีในเกม · 0 = อยู่ถาวรจนกว่า DM ลบ)</small></label>`,
      buttons: [...Object.keys(ZONES).map(btn), { action: "x", label: "ยกเลิก" }], rejectClose: false }).catch(() => null);
    if (!res || typeof res !== "object") return;
    kind = res.kind; ft = Number(res.r) || 10; dur = Number(res.dur) || 0;
  }
  const pending = [];
  const placed = await previewZone(kind, ft, (pt) => pending.push(createZone(kind, pt, pt.ft, dur)));
  await Promise.all(pending);
  const n = placed.length;
  if (n) ui.notifications.info(`วางโซน${ZONES[kind].label} ${n} วง${dur ? ` อยู่ ${dur} รอบ` : " (อยู่ถาวรจนกว่า DM ลบ)"}`);
}
export async function clearZones() {
  if (!game.user.isGM) return ui.notifications.warn("เฉพาะ GM");
  const ids = canvas.scene.regions.filter((r) => zoneKind(r)).map((r) => r.id);
  if (ids.length) await canvas.scene.deleteEmbeddedDocuments("Region", ids);
  ui.notifications.info(`ลบโซนพื้นผิว ${ids.length} โซน`);
}

// ---------------------------------------------------------------- action used this turn (vehicle ram)
export const actionUsed = (cbt) => !!cbt?.getFlag(MOD, "act");
function syncArgonAction(c) {
  try {
    if (!ui.ARGON?.enabled || ui.ARGON._actor?.id !== c.actorId) return;
    const panel = ui.ARGON.components?.main?.find((p) => p.label === "DND5E.Action"); if (!panel) return;
    if (c.getFlag(MOD, "act")) { panel.isActionUsed = true; panel.updateActionUse?.(); }
  } catch (e) { console.warn(MOD, "argon action sync", e); }
}

// ---------------------------------------------------------------- register
export function registerArena() {
  game.settings.register(MOD, "zoneMode", { name: "ผลของโซนพื้นผิว (น้ำมัน น้ำแข็ง ไฟ ...)", hint: "ถาม DM = ขึ้นการ์ดให้ DM กดอนุมัติ/ปฏิเสธตอนเริ่มเทิร์นของคนที่ยืนในโซน · อัตโนมัติ = ทอยเซฟให้เลย · ปิด = ไม่ทำอะไร",
    scope: "world", config: true, restricted: true, type: String, default: "ask", choices: { ask: "ถาม DM ก่อน", auto: "อัตโนมัติ", off: "ปิด" } });
  game.settings.register(MOD, "propsVer", { scope: "world", config: false, type: Number, default: 0 });
  Hooks.on("updateCombat", (combat, ch) => {
    if (!isGMClient() || !("turn" in ch || "round" in ch)) return;
    const c = combat.combatant;
    if (c?.getFlag(MOD, "act")) c.update({ [`flags.${MOD}.act`]: false }).catch(() => {});
    (async () => { if ("round" in ch && combat.round > 1) await zoneTick(combat); await zoneTurnStart(combat); })().catch((e) => console.warn(MOD, "zones", e));
  });
  Hooks.once("setup", () => { for (const s of SOAK) if (!CONFIG.statusEffects.some((x) => x.id === s.id)) CONFIG.statusEffects.push({ ...s, _id: `arkane${s.id}`.padEnd(16, "0").slice(0, 16) }); });
  Hooks.on("updateToken", (doc, ch, opt) => { if (isGMClient() && ("x" in ch || "y" in ch)) setTimeout(() => { soak(doc); enterFire(doc).catch((e) => console.warn(MOD, "enter fire", e)); }, opt?.animate === false ? 0 : 600); });
  Hooks.on("createToken", (doc) => { if (isGMClient()) soak(doc); });
  for (const h of ["createRegion", "updateRegion"]) Hooks.on(h, (reg, ch) => {
    if (!isGMClient() || !zoneKind(reg)) return;
    // fire that just appeared (new, reshaped or turned into fire) burns whoever stands there; a countdown update does not
    const newFire = zoneKind(reg) === "fire" && (h === "createRegion" || "shapes" in (ch ?? {}) || foundry.utils.hasProperty(ch ?? {}, `flags.${MOD}.zone.kind`));
    setTimeout(() => { soakScene(reg.parent); if (newFire) enterScene(reg.parent); }, 300);
  });
  Hooks.on("updateWorldTime", () => {   // out of combat: zones run out with game time
    if (!isGMClient()) return;
    dryOff().catch((e) => console.warn(MOD, "dry off", e));
    for (const sc of game.scenes) if (sc.regions?.some((r) => r.getFlag(MOD, "zone")?.untilTime != null)) expireZones(sc).catch((e) => console.warn(MOD, "zone expiry", e));
  });
  Hooks.on("createChatMessage", (msg) => { try { onDamageMessage(msg); } catch (e) { console.warn(MOD, "fire ignite", e); } });
  for (const h of ["createMeasuredTemplate", "createRegion"]) Hooks.on(h, (doc) => { onAreaPlaced(doc).catch((e) => console.warn(MOD, "fire area", e)); });
  Hooks.on("updateCombatant", (c, ch) => { if (foundry.utils.hasProperty(ch, `flags.${MOD}.act`)) syncArgonAction(c); });
  Hooks.on("renderChatMessageHTML", (msg, html) => {
    if (!game.user.isGM) return;
    html.querySelectorAll?.("button.arkane-zone").forEach((b) => b.addEventListener("click", async () => {
      const scene = game.scenes.get(b.dataset.scene), doc = scene?.tokens.get(b.dataset.token);
      b.closest("div")?.querySelectorAll("button").forEach((x) => { x.disabled = true; });
      if (b.dataset.op === "no") return msg.update({ content: `${msg.content}<p><i>DM ปฏิเสธผลของโซน</i></p>` });
      if (b.dataset.op === "auto") await game.settings.set(MOD, "zoneMode", "auto");
      await msg.update({ content: `${msg.content}${b.dataset.op === "auto" ? AUTO_NOTE : "<p><i>DM อนุมัติ</i></p>"}` });
      if (doc) await resolveZone(scene, doc, { enter: b.dataset.enter === "1" });
    }));
    const tick = msg.getFlag?.(MOD, "zoneTick");
    if (tick?.done) html.querySelectorAll?.("button.arkane-tick").forEach((x) => { x.disabled = true; });
    html.querySelectorAll?.("button.arkane-tick").forEach((b) => b.addEventListener("click", async () => {
      const t = msg.getFlag(MOD, "zoneTick"); if (!t || t.done) return;
      const scene = game.scenes.get(t.scene); if (!scene) return;
      await msg.setFlag(MOD, "zoneTick", { ...t, done: true });
      if (b.dataset.op === "no") return msg.update({ content: `${msg.content}<p><i>DM ปฏิเสธ: รอบนี้โซนไม่เปลี่ยน</i></p>` });
      if (b.dataset.op === "auto") await game.settings.set(MOD, "zoneMode", "auto");
      await applyTick(scene, t.ops, t.round);
      await msg.update({ content: `${msg.content}${b.dataset.op === "auto" ? AUTO_NOTE : "<p><i>DM อนุมัติ: โซนเปลี่ยนแล้ว</i></p>"}` });
    }));
    html.querySelectorAll?.("button.arkane-freeze").forEach((b) => b.addEventListener("click", async () => {
      const scene = game.scenes.get(b.dataset.scene); if (!scene?.regions.get(b.dataset.region)) return ui.notifications.info("โซนนี้ไม่มีแล้ว");
      if (zoneKind(scene.regions.get(b.dataset.region)) !== "water") return ui.notifications.info("โซนนี้ไม่ใช่น้ำแล้ว");
      await setKind(scene, b.dataset.region, "ice"); b.disabled = true; ui.notifications.info("แช่แข็งแล้ว: กลายเป็นโซนน้ำแข็ง");
    }));
  });
  Hooks.once("ready", async () => {
    game.socket.on(SOCK, (d) => { if (d?.t?.startsWith?.("a-") && isGMClient()) gmHandle(d).catch((e) => console.warn(MOD, "arena", e)); });
    if (!game.user.isGM) return;
    try {
      if (game.settings.get(MOD, "propsVer") < 1) { const n = await ensureProps(); await game.settings.set(MOD, "propsVer", 1); if (n) ui.notifications.info(`เพิ่มของในฉาก (Prop) ${n} ชิ้น ในแท็บ Actors โฟลเดอร์ "${PROP_FOLDER}" ลากลงแมพได้เลย`); }
      const mf = game.folders.find((f) => f.name === "Arkane 1920s" && f.type === "Macro");
      for (const [name, cmd, img] of [["Zone: วางพื้นผิว", "game.arkane.arena.placeZone();", "icons/svg/fire.svg"], ["Zone: ลบทั้งหมดในฉากนี้", "game.arkane.arena.clearZones();", "icons/svg/cancel.svg"], ["Zone: แช่แข็งน้ำ", "game.arkane.arena.freezeWater();", "icons/svg/frozen.svg"]])
        if (!game.macros.getName(name)) await Macro.create({ name, type: "script", command: cmd, img, folder: mf?.id });
    } catch (e) { console.warn(MOD, "arena ready", e); }
  });
  game.arkane ??= {};
  game.arkane.arena = { spillOil: (pt, r) => spillOil(canvas.scene, pt, r), placeZone, clearZones, freezeWater, planTick: () => planTick(canvas.scene), ensureProps, heightAt: (p) => heightAt(canvas.scene, p ?? canvas.mousePosition), zonesAt: (t) => [...zonesAt(canvas.scene, (t ?? canvas.tokens.controlled[0])?.document ?? t)], RULES };
}
