// Workshop: a small test arena for the systems (cast icon/fx, shove + bumps, heights/falls, props, surface zones, vehicle ram). Built from the lodge tiles. No story, safe to delete.
// game.arkane.workshop.create() builds the scene "Workshop: สนามทดสอบระบบ" (idempotent), game.arkane.workshop.open() opens it.
const MOD = "arkane-1920s";
const G = 100, SW = 3000, SH = 2000;
export const WORKSHOP_SCENE = "Workshop: สนามทดสอบระบบ";
const W = (x1, y1, x2, y2) => ({ c: [x1, y1, x2, y2] });
const WALLS = [
  W(22, 22, 2978, 22), W(22, 1978, 2978, 1978), W(22, 22, 22, 1978), W(2978, 22, 2978, 1978),
  // dividers (2-cell openings)
  W(1000, 22, 1000, 400), W(1000, 600, 1000, 1000), W(2000, 22, 2000, 400), W(2000, 600, 2000, 1000),
  W(22, 1000, 400, 1000), W(600, 1000, 1400, 1000), W(1600, 1000, 2400, 1000), W(2600, 1000, 2978, 1000),
  W(1500, 1000, 1500, 1400), W(1500, 1600, 1500, 1978)
];
const LIGHTS = [[500, 500], [1500, 500], [2500, 500], [750, 1500], [2250, 1500]].map(([x, y]) => ({ x, y, config: { bright: 8, dim: 16, color: "#ffd9a0", alpha: 0.18 } }));
// labels on the map + the "how to test" page each one opens (journal "Workshop: วิธีทดลอง")
const WS_VER = 3;   // 3 = height areas drawn on the map (added to a v2 scene without rebuilding)
const JOURNAL = "Workshop: วิธีทดลอง";
const P = (t) => t.split("\n").map((l) => `<p>${l}</p>`).join("");
const NOTES = [
  ["วิธีทดลอง (อ่านก่อน)", 1500, 900, P("กด F5 หลังแก้โมดูล · ลากตัวละครผู้เล่น (ไฮนซ์ วิเวียน ฯลฯ) จากแท็บ Actors ลงฉาก · ถ้าจะลองผลัก/โจมตีสวน/โซน ให้กดเริ่ม combat และใส่ทุกตัวใน Combat Tracker\n<b>1. ไอคอนลอย</b>: เลือกตัวละคร ใช้สกิล ความสามารถ หรือไอเท็มอะไรก็ได้ → ไอคอนลอยเหนือหัว ~2 วินาที (ปืน/อาวุธไม่แสดง)\n<b>2. เอฟเฟกต์ JB2A</b>: ร่ายเวท เช่น วิเวียน Magic Missile / Shield / Sleep, ไฮนซ์ Cure Wounds / Grease / Faerie Fire (กด T ที่เป้าก่อนถ้าเป็นเวทใส่เป้า · เวทพื้นที่วาง template แล้วเอฟเฟกต์ขึ้นตรงนั้น)\nเช็กว่าเวทไหนเจอไฟล์: F12 แล้วพิมพ์ game.arkane.castFx.audit()\nข้อ 3–6 ดูป้าย A–E ในแต่ละห้อง")],
  ["A · ผลัก + ตกหลุม", 500, 150, P("<b>3. ผลักชนกำแพง/คน</b> · <b>4. ตก</b>\nหลุมสีเข้มด้านล่างลึก 10 ฟุต · หุ่น 2 ตัวยืนริมหลุม\nเอาตัวละครไปยืนติดหุ่น (ฝั่งตรงข้ามหลุม) กด T ที่หุ่น แล้วกดปุ่ม <b>ผลัก</b> บน Argon\n• หุ่นเซฟพลาด → ถอย 5 ฟุตลงหลุม = เจ็บ 1d6 + ล้ม\n• ผลักหุ่นเข้ากำแพง = เจ็บ 1d4 · ผลักหุ่นไปชนหุ่นอีกตัว = เจ็บทั้งคู่ 1d4\n• หุ่นใหญ่ (Large) ผลักได้ถ้าตัวเราไม่เล็กกว่าเกิน 1 ขนาด")],
  ["B · ความสูง", 1500, 150, P("<b>4. ความสูง + ตก</b>\nแท่น 3 อัน สูง 5 / 10 / 15 ฟุต (ซ้ายไปขวา) · หุ่นยืนบนแท่น 15 ฟุต\nขึ้นไปยืนบนแท่นเดียวกัน ข้างหุ่น (ด้านขวา) แล้วผลักไปทางซ้าย → ตก 15 ฟุต = 1d6 + ล้ม\nผลักคนจากพื้นขึ้นไปบนแท่นสูงกว่า 5 ฟุต = ชนขอบ เจ็บ 1d4 ไม่ขยับ\nวาดความสูงเองในฉากอื่น: วาด Region ตั้งชื่อ \"สูง 10\" หรือ \"สูง -20\"")],
  ["C · โซนพื้นผิว", 2500, 150, P("<b>6. โซนพื้นผิว</b>\nมีโซนน้ำมัน (สีดำ) กับโซนน้ำแข็ง (สีฟ้า) วางไว้แล้ว · หุ่นยืนในน้ำมัน\nเริ่ม combat ให้หุ่นหรือตัวละครเริ่มเทิร์นในโซน → การ์ดลับขึ้นให้ DM กด <b>อนุมัติ</b> (ทอยเซฟ DEX DC 10 พลาดล้ม) หรือ <b>ปฏิเสธ</b>\nลองไฟ: มาโคร \"Zone: วางพื้นผิว\" เลือกไฟ วางทับน้ำมัน → ไฟติดน้ำมัน เซฟพลาด 2d4 Fire · วางน้ำทับไฟ = ดับไฟ\nตั้งค่า \"ผลของโซนพื้นผิว\": ถาม DM / อัตโนมัติ / ปิด")],
  ["D · ของในฉาก (Prop)", 500, 1100, P("<b>5. Prop</b> · <b>3. ชนของ</b>\nลังไม้ 2 ใบกับโต๊ะครัว เป็นโทเคน Prop จริง (ลังในรูปพื้นหลังเป็นแค่ภาพ)\nผลักหุ่นที่ยืนเหนือลังลงไปทางลัง → ชนลัง: หุ่นเจ็บ 1d4 ลังเสียหาย 1d4 และลังไถลไป 1 ช่อง\nยิงหุ่นที่หลบหลังลัง = กำบังครึ่งตัว · หลังตู้/ชั้น = สามในสี่\nลากของเพิ่มจากแท็บ Actors โฟลเดอร์ \"Arkane: ของในฉาก (Prop)\"")],
  ["E · รถพุ่งชน", 2250, 1100, P("<b>พุ่งชนด้วยรถ</b> (ใช้ได้ตอนขับรถเท่านั้น)\nให้ตัวละครขึ้นรถ (ปุ่มรูปรถบน Token HUD) นั่งที่คนขับ\nเล็งหุ่นข้างรถ (T) แล้วกดปุ่ม <b>พุ่งชน</b> · ทอยโจมตี → ดาเมจ 2d6 → หุ่นเซฟ DEX พลาด = กระเด็น 10 ฟุตแล้วล้ม\nใน combat ใช้ได้ 1 ครั้งต่อเทิร์นของคนขับ (หัก Action)")],
];
async function folderFor(type) { return game.folders.find((f) => f.name === "Arkane 1920s" && f.type === type) ?? Folder.create({ name: "Arkane 1920s", type, color: "#9A6B2C" }); }
async function dummy(name, size, str, hp) {
  let a = game.actors.find((q) => q.getFlag(MOD, "workshop") === name);
  if (a) return a;
  a = await Actor.create({ name, type: "npc", img: "icons/svg/mystery-man.svg", folder: (await folderFor("Actor"))?.id,
    system: { abilities: { str: { value: str } }, attributes: { ac: { calc: "flat", flat: 10 }, hp: { value: hp, max: hp }, movement: { walk: 30 } }, traits: { size }, details: { cr: 0 } },
    prototypeToken: { name, texture: { src: "icons/svg/mystery-man.svg" }, width: size === "lg" ? 2 : 1, height: size === "lg" ? 2 : 1, disposition: -1, displayName: 20, actorLink: false },
    flags: { [MOD]: { workshop: name } } });
  return a;
}
export async function createWorkshop() {
  if (!game.user.isGM) return ui.notifications.warn("เฉพาะ GM");
  let sc = game.scenes.getName(WORKSHOP_SCENE);
  if (sc) { ui.notifications.info("มีสนามทดสอบอยู่แล้ว"); return sc; }
  sc = await Scene.create({ name: WORKSHOP_SCENE, folder: (await folderFor("Scene"))?.id, navigation: true,
    background: { src: `modules/${MOD}/maps/workshop.webp` }, width: SW, height: SH, padding: 0, backgroundColor: "#0b0b0d",
    grid: { type: 0, size: G, distance: 5, units: "ft", alpha: 0.15 }, tokenVision: false, fog: { exploration: false },
    environment: { darknessLevel: 0, globalLight: { enabled: true } }, walls: WALLS, lights: LIGHTS });
  await paintBackground(sc);   // Foundry v14: the map image lives on the scene level, not only on scene.background
  try { await sc.setFlag(MOD, "wsVer", WS_VER); } catch { /* ignore */ }
  await addHeightMarks(sc);
  // ground heights (scene flag, feet per square "col,row"): platforms in B, the pit in A
  const heights = {};
  for (const [c0, ft] of [[12, 5], [15, 10], [18, 15]]) for (const c of [c0, c0 + 1]) for (const r of [1, 2]) heights[`${c},${r}`] = ft;
  for (let c = 2; c <= 7; c++) for (let r = 7; r <= 9; r++) heights[`${c},${r}`] = -10;
  try { await sc.setFlag(MOD, "heights", heights); } catch (e) { console.warn(MOD, "workshop heights", e); }
  // how-to journal + map labels that open it
  try {
    for (const j of game.journal.filter((x) => x.name === JOURNAL)) await j.delete();
    const je = await JournalEntry.create({ name: JOURNAL, folder: (await folderFor("JournalEntry"))?.id,
      pages: NOTES.map(([name, , , html], i) => ({ name, type: "text", sort: (i + 1) * 100, text: { content: html, format: 1 } })) });
    const pages = je.pages.contents;
    await sc.createEmbeddedDocuments("Note", NOTES.map(([name, x, y]) => ({ x, y, text: name, entryId: je.id, pageId: pages.find((p) => p.name === name)?.id,
      fontSize: 36, iconSize: 48, texture: { src: "icons/svg/book.svg" } })));
  } catch (e) { console.warn(MOD, "workshop notes", e); }
  // surface zones in C
  try {
    const px = G / 5;
    await sc.createEmbeddedDocuments("Region", [
      { name: "Zone: น้ำมัน", color: "#2b2b2b", visibility: CONST.REGION_VISIBILITY?.ALWAYS ?? 2, shapes: [{ type: "circle", x: 2250, y: 750, radius: 10 * px }], flags: { [MOD]: { zone: { kind: "oil", made: null, until: null } } } },
      { name: "Zone: น้ำแข็ง", color: "#bfe6f5", visibility: CONST.REGION_VISIBILITY?.ALWAYS ?? 2, shapes: [{ type: "circle", x: 2600, y: 300, radius: 10 * px }], flags: { [MOD]: { zone: { kind: "ice", made: null, until: null } } } },
    ]);
  } catch (e) { console.warn(MOD, "workshop zones", e); }
  // test dummies, props, a car
  try {
    const med = await dummy("หุ่นทดสอบ (Medium)", "med", 10, 30), big = await dummy("หุ่นทดสอบ (Large)", "lg", 20, 60);
    const at = (a, cx, cy) => a.getTokenDocument({ x: cx * G, y: cy * G }).then((t) => t.toObject());
    const toks = [await at(med, 3, 6), await at(med, 6, 6), await at(big, 4, 3),   // A: pit edge
      await at(med, 18, 1),                                                         // B: on the 15 ft platform
      await at(med, 22, 7),                                                         // C: standing in oil
      await at(med, 11, 11),                                                        // D: just above a crate
      await at(med, 20, 12)];                                                       // E: next to the car
    try {
      const A = await import("./arena.js?v=11"); await A.ensureProps();
      const prop = (key) => game.actors.find((x) => x.getFlag(MOD, "prop")?.key === key);
      for (const [key, cx, cy] of [["crate", 11, 12], ["crate", 13, 13], ["kitchen-table", 11, 15]]) { const p = prop(key); if (p) toks.push(await at(p, cx, cy)); }
    } catch (e) { console.warn(MOD, "workshop props", e); }
    try {
      const V = await import("./vehicle.js?v=35"); const cars = await V.createVehicles();
      if (cars?.car) toks.push(await at(cars.car, 17, 11));
    } catch (e) { console.warn(MOD, "workshop car", e); }
    await sc.createEmbeddedDocuments("Token", toks);
  } catch (e) { console.warn(MOD, "workshop tokens", e); }
  ui.notifications.info("สร้างสนามทดสอบแล้ว: Workshop (ป้ายวิธีทดลอง + โซน A–E)");
  return sc;
}
// heights you can SEE: a coloured Region per raised/lowered area (named "สูง N", which the rules also read) + a text label on the map
const HEIGHT_AREAS = [
  { ft: 5, x: 1200, y: 100, w: 200, h: 200, color: "#7fb3d5" },
  { ft: 10, x: 1500, y: 100, w: 200, h: 200, color: "#3f7fbf" },
  { ft: 15, x: 1800, y: 100, w: 200, h: 200, color: "#1f4f8f" },
  { ft: -10, x: 200, y: 700, w: 600, h: 300, color: "#b03030" },
];
async function addHeightMarks(sc) {
  try {
    await sc.createEmbeddedDocuments("Region", HEIGHT_AREAS.map((a) => ({ name: `สูง ${a.ft}`, color: a.color, visibility: CONST.REGION_VISIBILITY?.ALWAYS ?? 2,
      shapes: [{ type: "rectangle", x: a.x, y: a.y, width: a.w, height: a.h, rotation: 0 }], flags: { [MOD]: { wsHeight: true } } })));
  } catch (e) { console.warn(MOD, "workshop height regions", e); }
  try {
    await sc.createEmbeddedDocuments("Drawing", HEIGHT_AREAS.map((a) => ({ x: a.x, y: a.y + (a.ft < 0 ? a.h - 70 : -70), shape: { type: "r", width: a.w, height: 60 },
      text: a.ft < 0 ? `หลุม ลึก ${-a.ft} ฟุต` : `สูง ${a.ft} ฟุต`, fontSize: 34, textColor: "#ffffff", textAlpha: 1, fillType: 0, strokeWidth: 0, strokeAlpha: 0,
      flags: { [MOD]: { wsHeight: true } } })));
  } catch (e) { console.warn(MOD, "workshop height labels", e); }
}
// v14 keeps the background on scene levels; set it there (and on the legacy field) only when it is missing
async function paintBackground(sc) {
  const src = `modules/${MOD}/maps/workshop.webp`;
  try {
    const lv = sc.levels?.contents ?? (sc.levels ? [...sc.levels] : []);
    if (lv.length && lv[0].background?.src !== src) await lv[0].update({ "background.src": src });
  } catch (e) { console.warn(MOD, "workshop level background", e); }
  try { if (sc.background?.src !== src) await sc.update({ "background.src": src }); } catch (e) { console.warn(MOD, "workshop background", e); }
}
// built automatically when the GM loads the world; an existing Workshop gets its map image repaired
export async function ensureWorkshop() {
  if (!game.user.isGM) return null;
  const sc = game.scenes.getName(WORKSHOP_SCENE);
  if (!sc) return createWorkshop();
  if ((sc.getFlag(MOD, "wsVer") ?? 1) === 2) {   // v2 -> v3: only add the visible height areas, keep everything the DM set up
    await addHeightMarks(sc); await sc.setFlag(MOD, "wsVer", WS_VER);
    ui.notifications.info("Workshop: เพิ่มป้ายความสูง/หลุมบนแมพแล้ว");
  }
  if ((sc.getFlag(MOD, "wsVer") ?? 1) < 2) {   // much older layout: rebuild the whole scene (only this test scene)
    const wasActive = sc.active;
    await sc.delete();
    const nsc = await createWorkshop();
    if (wasActive) await nsc?.activate();
    return nsc;
  }
  await paintBackground(sc);
  return sc;
}
export async function openWorkshop() { const sc = game.scenes.getName(WORKSHOP_SCENE) ?? await createWorkshop(); return sc?.view(); }
