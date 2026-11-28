// Scene background helper (Foundry v14 levels + legacy scene background). Name kept for the existing ?v= imports.
const MOD = "arkane-1920s";
export async function setBackground(scene, file) {
  if (!scene || !file) return;
  const src = `modules/${MOD}/maps/${file}`;
  let done = false;
  // Foundry v14+: backgrounds live on scene levels
  try {
    const levels = scene.levels?.contents ?? (scene.levels ? [...scene.levels] : []);
    if (levels.length) { await levels[0].update({ "background.src": src }); done = true; }
  } catch (e) { console.warn(MOD, "level background", e); }
  try { await scene.update({ "background.src": src }); done = true; } catch (e) { console.warn(MOD, "scene background", e); }
  return done;
}
