import { gridAppearance } from "./scene-grid-preferences.js";

let appliedMesh, frame;
export function refreshGridAppearance() {
  const view = globalThis.canvas;
  const mesh = view?.interface?.grid?.mesh;
  if (!view?.ready || !mesh || mesh.destroyed) return;
  const options = gridAppearance();
  if (options.enabled) {
    // Only the local mesh changes. Keep the scene document, grid geometry,
    // style, thickness, highlighting and movement measurements untouched.
    mesh.initialize({ color: options.color, alpha: 1 - options.transparency / 100 });
    appliedMesh = mesh;
  } else if (appliedMesh === mesh) {
    mesh.initialize({ color: view.scene.grid.color, alpha: view.scene.grid.alpha });
    appliedMesh = undefined;
  }
}
const schedule = () => {
  if (frame !== undefined) return;
  frame = requestAnimationFrame(() => { frame = undefined; refreshGridAppearance(); });
};
for (const hook of ["canvasReady", "drawGridLayer", "ucurifunkeGridAppearance", "closeSceneConfig"]) Hooks.on(hook, schedule);
Hooks.on("updateScene", scene => { if (scene.id === globalThis.canvas?.scene?.id) schedule(); });
Hooks.on("updateUser", user => { if (user.id === game.user.id) schedule(); });
// Native scene-config previews can also redraw the mesh; preserve the personal
// appearance while allowing its style/thickness previews to work normally.
Hooks.on("renderSceneConfig", (_app, root) => {
  root.addEventListener("input", schedule);
  root.addEventListener("change", schedule);
});
Hooks.on("canvasTearDown", () => {
  if (frame !== undefined) cancelAnimationFrame(frame);
  frame = undefined; appliedMesh = undefined;
});
