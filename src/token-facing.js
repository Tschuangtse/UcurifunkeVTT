// Native rotation continues to control cones and manual rotation. Movement
// never changes facing; only the token's portrait is held still.
export function refreshFacing(token) {
  if (token.destroyed || !token.mesh || token.mesh.destroyed) return;
  token.mesh.angle = 0;
  let arrow = token.children.find(child => child.name === "ucurifunke-facing");
  if (!arrow) {
    arrow = token.addChild(new PIXI.Graphics());
    arrow.name = "ucurifunke-facing";
    arrow.eventMode = "none";
  }
  const { width, height } = token.document.getSize();
  const angle = Number(token.document.rotation) * Math.PI / 180;
  // Foundry's zero-degree cone faces down. Stay outside elongated portraits too.
  const dx = -Math.sin(angle), dy = Math.cos(angle);
  const radius = Math.min(Math.abs(dx) > 1e-8 ? width / 2 / Math.abs(dx) : Infinity,
    Math.abs(dy) > 1e-8 ? height / 2 / Math.abs(dy) : Infinity);
  const size = Math.max(6, Math.min(12, Math.min(width, height) * 0.1));
  arrow.position.set(width / 2 + dx * (radius + size), height / 2 + dy * (radius + size));
  arrow.rotation = angle;
  arrow.clear().lineStyle(2, 0x17131b, 1).beginFill(0xffe6a3, 1)
    .drawPolygon([0, size, -size * 0.65, -size * 0.6, size * 0.65, -size * 0.6]).endFill();
}

Hooks.on("drawToken", refreshFacing);
Hooks.on("refreshToken", refreshFacing);
Hooks.on("preMoveToken", (_token, movement) => { movement.autoRotate = false; });
Hooks.on("updateToken", (token, changes) => {
  if ("rotation" in changes) token.object?.renderFlags.set({ refreshRotation: true });
});
