// Reference maps: Arkane city overview and the Earth-Prime world map (handout scenes).
const MOD = "arkane-1920s";
import { setBackground } from "./ch1maps.js?v=21";
const G = 100;

// Arkane city overview (theatre-of-mind map, no grid). Player version as scene, DM version in a journal.
const CITY = "แผนที่เมืองอาร์คเคน";
const CITY_KEY = "แผนที่เมืองอาร์คเคน (DM)";
export async function createCityScene() {
  if (!game.user.isGM) return ui.notifications.warn("เฉพาะ GM");
  const old = game.scenes.getName(CITY);
  if (old) { ui.notifications.info("มีฉากนี้อยู่แล้ว เปิดให้"); return old.view(); }
  const jf = game.folders.find((f) => f.name === "Arkane 1920s" && f.type === "JournalEntry");
  if (!game.journal.getName(CITY_KEY)) await JournalEntry.create({
    name: CITY_KEY, folder: jf?.id, ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
    pages: [
      { name: "เส้นทางแคมเปญ 4 บท", type: "image", src: `modules/${MOD}/maps/arkane-city-dm.webp`, sort: 100 },
      { name: "ฉบับผู้เล่น", type: "image", src: `modules/${MOD}/maps/arkane-city.webp`, sort: 200 }
    ]
  });
  const sf = game.folders.find((f) => f.name === "Arkane 1920s" && f.type === "Scene") ?? await Folder.create({ name: "Arkane 1920s", type: "Scene", color: "#9A6B2C" });
  const scene = await Scene.create({
    name: CITY, folder: sf?.id, navigation: true,
    background: { src: `modules/${MOD}/maps/arkane-city.webp` },
    width: 4000, height: 2800, padding: 0, backgroundColor: "#0b0b0d",
    grid: { type: 0, size: 100 }, tokenVision: false, fog: { exploration: false },
    environment: { darknessLevel: 0 }, initial: { x: 2000, y: 1400, scale: 0.35 }
  });
  await setBackground(scene, "arkane-city.webp");
  ui.notifications.info("สร้างฉากแผนที่เมืองอาร์คเคนแล้ว ดูในแท็บ Scenes");
  return scene;
}

// World map Earth-Prime (player handout scene)
const WORLD = "แผนที่โลก Earth-Prime";
export async function createWorldScene() {
  if (!game.user.isGM) return ui.notifications.warn("เฉพาะ GM");
  const old = game.scenes.getName(WORLD);
  if (old) { ui.notifications.info("มีฉากนี้อยู่แล้ว เปิดให้"); return old.view(); }
  const sf = game.folders.find((f) => f.name === "Arkane 1920s" && f.type === "Scene") ?? await Folder.create({ name: "Arkane 1920s", type: "Scene", color: "#9A6B2C" });
  const scene = await Scene.create({
    name: WORLD, folder: sf?.id, navigation: true,
    background: { src: `modules/${MOD}/maps/earth-prime.webp` },
    width: 1200, height: 896, padding: 0, backgroundColor: "#1a140c",
    grid: { type: 0, size: 100 }, tokenVision: false, fog: { exploration: false },
    environment: { darknessLevel: 0 }, initial: { x: 600, y: 448, scale: 1 }
  });
  await setBackground(scene, "earth-prime.webp");
  ui.notifications.info("สร้างฉากแผนที่โลก Earth-Prime แล้ว ดูในแท็บ Scenes");
  return scene;
}
