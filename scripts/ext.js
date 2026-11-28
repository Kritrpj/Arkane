// Extension loader: loads optional packs that live OUTSIDE the main module code (folder "Extension(opal)").
// Each extension is switched by a world setting (default OFF) and loaded inside try/catch,
// so a missing or broken extension is logged and skipped; the main module keeps working.
const MOD = "arkane-1920s";
const EXTENSIONS = [
  { id: "opal-core", setting: "extOpal", path: "../Extension(opal)/arkane-core/loader.js" },
];

export async function loadExtensions() {
  const done = [], failed = [];
  for (const e of EXTENSIONS) {
    let on = false;
    try { on = !!game.settings.get(MOD, e.setting); } catch { on = false; }
    if (!on) continue;
    try { await import(new URL(e.path, import.meta.url).href); done.push(e.id); }
    catch (err) { failed.push(e.id); console.warn(MOD, "extension", e.id, "failed:", err); ui.notifications?.warn?.(`แพ็กเสริม ${e.id} โหลดไม่ขึ้น (ดู Console) โมดูลหลักยังทำงานปกติ`); }
  }
  game.arkane ??= {};
  game.arkane.extensions = { loaded: done, failed };
  return game.arkane.extensions;
}
