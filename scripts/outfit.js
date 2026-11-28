// Outfits (clothes) for player characters.
//  - Anyone who owns a character can right-click the token, press the shirt button, pick an outfit, or add a new one:
//    upload a picture, name it, adjust the round token, save. The new outfit is put on right away.
//  - Pictures are saved in the world folder worlds/<world>/arkane-outfits/. A player who is not allowed to upload files
//    sends the pictures to the GM, who saves them (the GM has to be online).
//  - Outfits made by the module itself (like Mozxorion's chef outfit) are listed in SETS below.
// Data per actor: flags.arkane-1920s.outfit (the id now worn) · .outfits {id:{name,img,tok}} (added by players) · .outfitBase {img,tok} (original look when no pcs/ image exists)
const MOD = "arkane-1920s", SOCK = `module.${MOD}`;
const SETS = {   // module-made outfits: files modules/arkane-1920s/pcs/<file>.webp (portrait) and <file>-token.webp (round token)
  mozxorion: { name: "Mozxorion", outfits: { default: ["mozxorion", "ชุดปกติ"], chef: ["mozxorion-chef", "ชุดเชฟ"] } }
};
const MAX_CUSTOM = 12, RING = "rgb(120,170,169)";
const FRAME = new Image(); FRAME.src = `modules/${MOD}/pcs/token-frame.webp`;
const esc = (s) => foundry.utils.escapeHTML(String(s ?? ""));
const FP = () => foundry.applications.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
const DIR = () => `worlds/${game.world.id}/arkane-outfits`;
const pcKey = (a) => a?.getFlag?.(MOD, "pc");
const DlgV2 = () => foundry.applications.api.DialogV2;

// ---------- the list of outfits of one actor
// flags.outfitOver {id:{name,img,tok,p}} = edits to module-made outfits (the module files stay untouched)
function listOutfits(actor) {
  const key = pcKey(actor), set = SETS[key], out = [];
  const base = actor.getFlag(MOD, "outfitBase");
  if (set?.outfits.default) out.push({ id: "default", name: set.outfits.default[1], img: `modules/${MOD}/pcs/${set.outfits.default[0]}.webp`, tok: `modules/${MOD}/pcs/${set.outfits.default[0]}-token.webp` });
  else if (key) out.push({ id: "default", name: "ชุดปกติ", img: `modules/${MOD}/pcs/${key}.webp`, tok: `modules/${MOD}/pcs/${key}-token.webp` });
  else if (base) out.push({ id: "default", name: "ชุดปกติ", img: base.img, tok: base.tok });
  for (const [id, v] of Object.entries(set?.outfits ?? {})) if (id !== "default") out.push({ id, name: v[1], img: `modules/${MOD}/pcs/${v[0]}.webp`, tok: `modules/${MOD}/pcs/${v[0]}-token.webp` });
  const over = actor.getFlag(MOD, "outfitOver") ?? {};
  for (const o of out) { const v = over[o.id]; if (v) { Object.assign(o, { name: v.name || o.name, img: v.img || o.img, tok: v.tok || o.tok, p: v.p }); o.edited = true; } }
  for (const [id, v] of Object.entries(actor.getFlag(MOD, "outfits") ?? {})) if (v?.img) out.push({ id, name: v.name, img: v.img, tok: v.tok, p: v.p, custom: true });
  return out;
}

async function applyOutfit(actor, o) {
  const upd = { img: o.img, "prototypeToken.texture.src": o.tok, [`flags.${MOD}.outfit`]: o.id };
  if (!actor.getFlag(MOD, "outfit") && !pcKey(actor) && !actor.getFlag(MOD, "outfitBase")) upd[`flags.${MOD}.outfitBase`] = { img: actor.img, tok: actor.prototypeToken?.texture?.src ?? actor.img };   // remember the original look
  await actor.update(upd);
  let n = 0;
  for (const sc of game.scenes) {
    const ts = sc.tokens.filter((t) => t.actorId === actor.id); if (!ts.length) continue;
    try { await sc.updateEmbeddedDocuments("Token", ts.map((t) => ({ _id: t._id, "texture.src": o.tok }))); n += ts.length; } catch (e) { console.warn(MOD, "outfit token", e); }
  }
  ui.notifications.info(`${actor.name}: ${o.name}${n ? "" : " (ยังไม่มีโทเคนบนฉาก)"}`);
}

// ---------- saving records (the files are already uploaded)
const cleanName = (name) => String(name ?? "").trim().slice(0, 24) || "ชุดใหม่";
async function addRecord(actor, name, img, tok, p) {
  const cur = actor.getFlag(MOD, "outfits") ?? {};
  if (Object.keys(cur).length >= MAX_CUSTOM) { ui.notifications.warn(`ชุดเต็มแล้ว (สูงสุด ${MAX_CUSTOM} ชุด) ลบชุดเก่าก่อน`); return null; }
  const id = "u" + Date.now().toString(36), nm = cleanName(name);
  await actor.setFlag(MOD, "outfits", { ...cur, [id]: { name: nm, img, tok, p } });
  return { id, name: nm, img, tok, p };
}
// edit an existing outfit: img/tok may be null (= keep the old picture)
async function editRecord(actor, id, name, img, tok, p) {
  const custom = (actor.getFlag(MOD, "outfits") ?? {})[id];
  const old = custom ?? (actor.getFlag(MOD, "outfitOver") ?? {})[id] ?? {};
  const rec = { ...old, name: cleanName(name) };
  if (img) rec.img = img; if (tok) rec.tok = tok; if (p) rec.p = p;
  await actor.update({ [`flags.${MOD}.${custom ? "outfits" : "outfitOver"}.${id}`]: rec });
  const o = listOutfits(actor).find((x) => x.id === id);
  if (o && (actor.getFlag(MOD, "outfit") ?? "default") === id) await applyOutfit(actor, o);   // re-dress if it is worn now
  return o;
}

async function ensureDir() {
  try { await FP().browse("data", DIR()); } catch { try { await FP().createDirectory("data", DIR()); } catch (e) { console.warn(MOD, "outfit dir", e); } }
}
async function uploadFile(blob, name) {
  const r = await FP().upload("data", DIR(), new File([blob], name, { type: blob.type || "image/webp" }), {}, { notify: false });
  if (!r?.path) throw new Error("upload refused");
  return r.path;
}
const toDataURL = (blob) => new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result); f.onerror = rej; f.readAsDataURL(blob); });

// ---------- picture processing (done in the browser)
async function loadImage(src) {   // a File from the picker, or a path of a saved picture
  const im = new Image(); im.crossOrigin = "anonymous";
  im.src = src instanceof Blob ? URL.createObjectURL(src) : src;
  await im.decode(); return im;
}
function portraitBlob(im) {
  const k = Math.min(1, 900 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement("canvas");
  c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
  return new Promise((r) => c.toBlob(r, "image/webp", 0.88));
}
function drawToken(c, im, { zoom, ox, oy }) {
  const S = c.width, g = c.getContext("2d"), side = Math.min(im.naturalWidth, im.naturalHeight) / zoom;
  const sx = Math.max(0, Math.min(im.naturalWidth - side, (im.naturalWidth - side) * ox)), sy = Math.max(0, Math.min(im.naturalHeight - side, (im.naturalHeight - side) * oy));
  g.clearRect(0, 0, S, S); g.save(); g.beginPath(); g.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); g.clip(); g.drawImage(im, sx, sy, side, side, 0, 0, S, S); g.restore();
  if (FRAME.complete && FRAME.naturalWidth) g.drawImage(FRAME, 0, 0, S, S);   // same gold frame as the other player tokens
  else { g.strokeStyle = RING; g.lineWidth = S * 9 / 512 * 2; g.beginPath(); g.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); g.stroke(); }
}
function drawEmpty(c) {
  const S = c.width, g = c.getContext("2d");
  g.clearRect(0, 0, S, S); g.fillStyle = "#222"; g.beginPath(); g.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#aaa"; g.font = `${S / 11}px sans-serif`; g.textAlign = "center"; g.fillText("เลือกรูปก่อน", S / 2, S / 2 + S / 30);
}
function tokenBlob(im, p) { const c = document.createElement("canvas"); c.width = c.height = 512; drawToken(c, im, p); return new Promise((r) => c.toBlob(r, "image/webp", 0.9)); }

// ---------- styles (put in <head>; a <style> tag inside dialog content is not applied)
function outfitCss() {
  if (document.getElementById("arkane-outfit-css")) return;
  const st = document.createElement("style"); st.id = "arkane-outfit-css";
  st.textContent = `.arkane-outfits .ao-grid{display:flex;flex-wrap:wrap;gap:10px;max-height:60vh;overflow-y:auto;padding:2px}
.arkane-outfits .ao-card{width:104px;text-align:center;display:flex;flex-direction:column;gap:3px;align-items:center;padding:6px;border:1px solid #6665;border-radius:8px;flex:none}
.arkane-outfits .ao-card.on{border-color:#7aa;background:#7aa2}
.arkane-outfits .ao-card img{width:80px!important;height:80px!important;max-width:80px;border-radius:50%;object-fit:cover;border:0}
.arkane-outfits .ao-card span{font-size:12px;line-height:1.2;min-height:2.4em}
.arkane-outfits .ao-card button{width:100%;line-height:1.3;font-size:12px}
.arkane-outfit-edit .ao-add label{display:block;margin:.4em 0 .15em;font-weight:600}
.arkane-outfit-edit .ao-add input[type=text],.arkane-outfit-edit .ao-add input[type=file],.arkane-outfit-edit .ao-add input[type=range]{width:100%}
.arkane-outfit-edit .ao-pv{display:flex;gap:12px;align-items:center;margin-top:.5em}
.arkane-outfit-edit .ao-pv canvas{width:160px!important;height:160px!important;max-width:160px;border-radius:50%;background:#222;flex:none;cursor:grab;touch-action:none}
.arkane-outfit-edit .ao-pv canvas:active{cursor:grabbing}
.arkane-outfit-edit .ao-add small{display:block;opacity:.75;margin-top:.4em}`;
  document.head.append(st);
}

// ---------- add / edit dialog (o = the outfit being edited, or nothing for a new one)
async function outfitDialog(actor, o = null) {
  outfitCss();
  let im = null, newFile = null;
  const p0 = o?.p ?? { zoom: 1, ox: 0.5, oy: 0 };
  const content = `<div class="ao-add">
    <label>ชื่อชุด (เช่น ชุดนอน ชุดเชฟ ชุดออกงาน)</label><input type="text" name="nm" maxlength="24" placeholder="ชื่อชุด" value="${esc(o?.name ?? "")}">
    <label>${o ? "เปลี่ยนรูป (ไม่เลือก = ใช้รูปเดิม)" : "รูปตัวละครในชุดนี้"}</label><input type="file" name="f" accept="image/*">
    <div class="ao-pv" style="display:flex;gap:12px;align-items:center;margin-top:.5em"><div class="ao-cv" style="width:160px;height:160px;flex:none"></div><div style="flex:1;min-width:0">
      <label>ซูมโทเคน</label><input type="range" name="z" min="1" max="4" step="0.05" value="${p0.zoom}">
      <label>เลื่อนซ้าย-ขวา</label><input type="range" name="x" min="0" max="1" step="0.01" value="${p0.ox}">
      <label>เลื่อนบน-ล่าง</label><input type="range" name="y" min="0" max="1" step="0.01" value="${p0.oy}"></div></div>
    <small>ลากรูปในวงกลมเพื่อเลื่อน หมุนลูกกลิ้งเมาส์เพื่อซูม หรือใช้แถบด้านขวา</small></div>`;
  let get = () => null;
  const res = await DlgV2().wait({
    window: { title: o ? `${actor.name}: แก้ไขชุด "${o.name}"` : `${actor.name}: เพิ่มชุดใหม่` }, classes: ["arkane-outfit-edit"], content, rejectClose: false, position: { width: 460, height: "auto" },
    render: (ev, dlg) => {
      const root = dlg?.element ?? (dlg instanceof HTMLElement ? dlg : dlg?.[0]) ?? ev?.target?.element;   // v13 passes the dialog, v12 the element
      const q = (n) => root.querySelector(`[name=${n}]`);
      // Foundry strips <canvas> from dialog content, so the preview canvas is created here
      const cv = document.createElement("canvas"); cv.width = cv.height = 320;
      cv.style.cssText = "width:160px;height:160px;max-width:160px;border-radius:50%;background:#222;cursor:grab;touch-action:none;display:block";
      root.querySelector(".ao-cv")?.append(cv);
      const params = () => ({ zoom: +q("z").value, ox: +q("x").value, oy: +q("y").value });
      const redraw = () => (im ? drawToken(cv, im, params()) : drawEmpty(cv));
      redraw();
      if (o?.img) loadImage(o.img).then((x) => { if (!newFile) { im = x; redraw(); } }).catch((e) => console.warn(MOD, "outfit preview", e));
      q("f").addEventListener("change", async () => {
        const f = q("f").files?.[0]; if (!f) return;
        try { im = await loadImage(f); newFile = f; q("z").value = 1; q("x").value = 0.5; q("y").value = 0; redraw(); }
        catch { ui.notifications.warn("เปิดรูปนี้ไม่ได้ ลองไฟล์ png / jpg / webp"); }
      });
      for (const n of ["z", "x", "y"]) { q(n).addEventListener("input", redraw); q(n).addEventListener("change", redraw); }
      // drag inside the circle to move, wheel to zoom
      let drag = null;
      cv.addEventListener("pointerdown", (e) => { if (!im) return; drag = { x: e.clientX, y: e.clientY, ox: +q("x").value, oy: +q("y").value }; cv.setPointerCapture(e.pointerId); });
      cv.addEventListener("pointermove", (e) => {
        if (!drag || !im) return;
        const p = params(), side = Math.min(im.naturalWidth, im.naturalHeight) / p.zoom, k = side / cv.clientWidth;
        const fx = im.naturalWidth - side, fy = im.naturalHeight - side;
        if (fx > 0) q("x").value = Math.max(0, Math.min(1, drag.ox - ((e.clientX - drag.x) * k) / fx));
        if (fy > 0) q("y").value = Math.max(0, Math.min(1, drag.oy - ((e.clientY - drag.y) * k) / fy));
        redraw();
      });
      const end = () => { drag = null; }; cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end);
      cv.addEventListener("wheel", (e) => { if (!im) return; e.preventDefault(); q("z").value = Math.max(1, Math.min(4, +q("z").value - Math.sign(e.deltaY) * 0.1)); redraw(); }, { passive: false });
      get = () => ({ im, file: newFile, name: q("nm").value, p: params() });
    },
    buttons: [
      { action: "ok", label: o ? "บันทึกการแก้ไข" : "บันทึกและใส่เลย", default: true, callback: () => get() },
      { action: "no", label: "ยกเลิก", callback: () => null }
    ]
  }).catch(() => null);
  return res && typeof res === "object" ? res : null;
}

export async function openOutfits(actor) {
  actor ??= canvas.tokens?.controlled?.[0]?.actor ?? game.user.character;
  if (!actor) return ui.notifications.warn("เลือกโทเคนของตัวละครก่อน");
  if (!actor.isOwner) return ui.notifications.warn("เปลี่ยนชุดได้เฉพาะตัวละครของตัวเอง");
  outfitCss();
  const now = actor.getFlag(MOD, "outfit") ?? "default", list = listOutfits(actor);
  const btn = (act, id, label, title = "") => `<button type="button" data-act="${act}" data-id="${esc(id)}"${title ? ` title="${title}"` : ""}>${label}</button>`;
  const cards = list.map((o) => `<div class="ao-card${o.id === now ? " on" : ""}"><img src="${esc(o.tok)}" style="width:80px;height:80px;max-width:80px;border-radius:50%;object-fit:cover;border:0"><span>${esc(o.name)}</span>`
    + btn("wear", o.id, o.id === now ? "ใส่อยู่" : "ใส่") + btn("edit", o.id, "✎ แก้ไข", "เปลี่ยนชื่อ เปลี่ยนรูป หรือปรับโทเคน")
    + (o.custom ? btn("del", o.id, "✕ ลบ", "ลบชุดนี้") : o.edited ? btn("reset", o.id, "↺ คืนค่าเดิม", "กลับไปใช้รูปเดิมของโมดูล") : "") + `</div>`).join("");
  let pick = null;
  const res = await DlgV2().wait({
    window: { title: `${actor.name}: ชุดของฉัน` }, classes: ["arkane-outfits"], content: `<div class="ao-grid">${cards || "<p>ยังไม่มีชุด</p>"}</div>`, rejectClose: false, position: { width: 470, height: "auto" },
    render: (ev, dlg) => {
      const root = dlg?.element ?? (dlg instanceof HTMLElement ? dlg : dlg?.[0]);
      root.querySelectorAll("[data-act]").forEach((b) => b.addEventListener("click", () => { pick = { act: b.dataset.act, id: b.dataset.id }; (dlg?.close ? dlg : ev?.target)?.close?.(); }));
    },
    buttons: [{ action: "add", label: "＋ เพิ่มชุดใหม่ (อัปโหลดรูป)", callback: () => ({ act: "add" }) }, { action: "close", label: "ปิด", callback: () => null }]
  }).catch(() => null);
  pick ??= res;
  if (!pick || typeof pick !== "object") return;
  if (pick.act === "add") return saveFlow(actor);
  const o = listOutfits(actor).find((x) => x.id === pick.id); if (!o) return;
  if (pick.act === "wear") return applyOutfit(actor, o);
  if (pick.act === "edit") return saveFlow(actor, o);
  if (pick.act === "reset" && o.edited) {
    await actor.update({ [`flags.${MOD}.outfitOver.-=${o.id}`]: null });
    const d = listOutfits(actor).find((x) => x.id === o.id);
    if (d && (actor.getFlag(MOD, "outfit") ?? "default") === o.id) await applyOutfit(actor, d);
    return ui.notifications.info(`คืนค่าชุด "${d?.name ?? o.name}" แล้ว`);
  }
  if (pick.act === "del" && o.custom) {
    await actor.update({ [`flags.${MOD}.outfits.-=${o.id}`]: null });
    if ((actor.getFlag(MOD, "outfit") ?? "default") === o.id) { const d = listOutfits(actor).find((x) => x.id === "default"); if (d) await applyOutfit(actor, d); }
    ui.notifications.info(`ลบชุด "${o.name}" แล้ว`);
  }
}

// add a new outfit (o = null) or save changes to outfit o
async function saveFlow(actor, o = null) {
  const r = await outfitDialog(actor, o);
  if (!r) return;
  if (!r.im) return ui.notifications.warn(o ? "โหลดรูปเดิมไม่ได้ ลองเลือกรูปใหม่" : "ยังไม่ได้เลือกรูป");
  if (r.file && r.file.size > 15e6) return ui.notifications.warn("รูปใหญ่เกิน 15 MB");
  const name = String(r.name ?? "").trim();
  if (!name) return ui.notifications.warn("ตั้งชื่อชุดก่อน");
  ui.notifications.info("กำลังบันทึกชุด…");
  const [pb, tb] = await Promise.all([r.file ? portraitBlob(r.im) : null, tokenBlob(r.im, r.p)]);   // editing without a new picture keeps the old portrait
  const stamp = `${actor.id}-${Date.now().toString(36)}`;
  try {   // direct upload (the GM, or a player who may upload files)
    if (!game.user.isGM && !game.user.can("FILES_UPLOAD")) throw new Error("no upload permission");
    const img = pb ? await uploadFile(pb, `${stamp}.webp`) : null, tok = await uploadFile(tb, `${stamp}-token.webp`);
    if (o) { await editRecord(actor, o.id, name, img, tok, r.p); ui.notifications.info(`แก้ไขชุด "${name}" แล้ว`); }
    else { const rec = await addRecord(actor, name, img, tok, r.p); if (rec) await applyOutfit(actor, rec); }
  } catch (e) {   // otherwise ask the GM to save the pictures
    if (game.user.isGM) { console.error(MOD, "outfit upload", e); return ui.notifications.error("อัปโหลดรูปไม่สำเร็จ (ดู F12)"); }
    if (!game.users.activeGM) return ui.notifications.error("ตอนนี้ไม่มี GM ออนไลน์ ให้ GM ช่วยบันทึกรูปไม่ได้");
    game.socket.emit(SOCK, { t: "o-up", actorId: actor.id, editId: o?.id ?? null, name, p: r.p, portrait: pb ? await toDataURL(pb) : null, token: await toDataURL(tb) });
    ui.notifications.info("ส่งรูปให้ GM บันทึกแล้ว รอสักครู่ ชุดจะถูกอัปเดตให้เอง");
  }
}

// GM side: saves the pictures a player sent
async function gmSave(d, uid) {
  const user = game.users.get(uid), actor = game.actors.get(d?.actorId);
  if (!user || !actor || !actor.testUserPermission(user, "OWNER")) return;
  const ok = (u) => typeof u === "string" && u.startsWith("data:image/webp;base64,") && u.length < 1.6e6;
  const edit = typeof d.editId === "string" && listOutfits(actor).some((x) => x.id === d.editId);
  if (!ok(d.token) || (d.portrait ? !ok(d.portrait) : !edit)) return game.socket.emit(SOCK, { t: "o-no", to: uid });
  const p = d.p && typeof d.p === "object" ? { zoom: +d.p.zoom || 1, ox: +d.p.ox || 0, oy: +d.p.oy || 0 } : null;
  try {
    await ensureDir();
    const stamp = `${actor.id}-${Date.now().toString(36)}`, blob = async (u) => (await fetch(u)).blob();
    const img = d.portrait ? await uploadFile(await blob(d.portrait), `${stamp}.webp`) : null, tok = await uploadFile(await blob(d.token), `${stamp}-token.webp`);
    let rec;
    if (edit) rec = await editRecord(actor, d.editId, d.name, img, tok, p);
    else { rec = await addRecord(actor, d.name, img, tok, p); if (rec) await applyOutfit(actor, rec); }
    game.socket.emit(SOCK, { t: "o-ok", to: uid, name: rec?.name });
  } catch (e) { console.error(MOD, "outfit relay", e); game.socket.emit(SOCK, { t: "o-no", to: uid }); }
}

// GM macro: game.arkane.outfit() asks · game.arkane.outfit(actor, "chef") puts a listed outfit on straight away
export async function changeOutfit(actor, outfit) {
  actor ??= canvas.tokens?.controlled?.[0]?.actor;
  if (!actor) return ui.notifications.warn("เลือกโทเคนของตัวละครก่อน (หรือกดปุ่มรูปเสื้อบนโทเคน)");
  const o = outfit ? listOutfits(actor).find((x) => x.id === outfit) : null;
  if (o) return applyOutfit(actor, o);
  return openOutfits(actor);
}

export function registerOutfits() {
  if (game.user.isGM) ensureDir();
  game.socket.on(SOCK, (d, uid) => {
    if (d?.t === "o-up" && game.users.activeGM?.isSelf) gmSave(d, uid);
    else if (d?.t === "o-ok" && d.to === game.user.id) ui.notifications.info(`บันทึกชุด "${d.name ?? ""}" แล้ว`);
    else if (d?.t === "o-no" && d.to === game.user.id) ui.notifications.error("GM บันทึกรูปไม่สำเร็จ ลองรูปที่เล็กลง หรือแจ้ง GM");
  });
  // token HUD (right-click the token): a shirt button for the owner of a character
  Hooks.on("renderTokenHUD", (hud, html) => {
    try {
      const actor = hud.object?.document?.actor;
      if (!actor?.isOwner || actor.type !== "character") return;
      const el = html instanceof HTMLElement ? html : html[0], col = el?.querySelector(".col.right"); if (!col) return;
      const b = document.createElement("button"); b.type = "button"; b.className = "control-icon arkane-keep"; b.dataset.tooltip = "เปลี่ยนชุด"; b.innerHTML = `<i class="fa-solid fa-shirt"></i>`;
      b.addEventListener("click", (ev) => { ev.preventDefault(); ev.stopPropagation(); hud.close?.(); openOutfits(actor); });
      col.append(b);
    } catch (e) { console.warn(MOD, "outfit hud", e); }
  });
}
