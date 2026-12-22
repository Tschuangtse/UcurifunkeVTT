import { FACING_DESIGNS, facingPreferences } from "./gui-preferences.js";
import { isBodyPartToken } from "./bodypart-tokens.js";

const textures = new Map();
const refreshAll = () => {
  for (const token of globalThis.canvas?.tokens?.placeables ?? []) refreshFacing(token);
};
function materialTexture(path) {
  if (!path) return null;
  if (!textures.has(path)) {
    textures.set(path, null);
    void foundry.canvas.loadTexture(`systems/ucurifunke/${path}`).then(texture => {
      textures.set(path, texture);
      refreshAll();
    }).catch(error => console.warn("Ucurifunke · Pfeiltextur", error));
  }
  return textures.get(path);
}

// Native rotation continues to control cones and manual rotation. Movement
// never changes facing; only the token's portrait is held still.
export function refreshFacing(token) {
  if (token.destroyed || !token.mesh || token.mesh.destroyed) return;
  token.mesh.angle = 0;
  let arrow = token.children.find(child => child.name === "ucurifunke-facing");
  if (isBodyPartToken(token.document)) {
    arrow?.destroy();
    return;
  }
  if (!arrow) {
    arrow = token.addChild(new PIXI.Graphics());
    arrow.name = "ucurifunke-facing";
    arrow.eventMode = "none";
  }
  const { width, height } = token.document.getSize();
  const angle = Number(token.document.rotation) * Math.PI / 180;
  // Foundry's zero-degree cone faces down. A circular orbit keeps the distance
  // to the token center constant, including diagonals and elongated tokens.
  const dx = -Math.sin(angle), dy = Math.cos(angle);
  const radius = Math.max(width, height) / 2;
  const size = Math.max(6, Math.min(12, Math.min(width, height) * 0.1));
  const options = facingPreferences(), design = FACING_DESIGNS[options.design];
  const distance = radius + size + options.distance;
  arrow.position.set(width / 2 + dx * distance, height / 2 + dy * distance);
  arrow.rotation = angle;
  arrow.scale.set(options.scale);
  const texture = materialTexture(design.texture);
  const shape = design.texture
    ? [0, size * 1.2, -size * 0.8, -size * 0.8, 0, -size * 0.35, size * 0.8, -size * 0.8]
    : [0, size, -size * 0.65, -size * 0.6, size * 0.65, -size * 0.6];
  const key = [options.design, size, Boolean(texture)].join("|");
  if (arrow.uqFacingKey !== key) {
    arrow.clear().lineStyle(design.outlineWidth ?? 2, Number.parseInt((design.outline ?? "#17131b").slice(1), 16), 1);
    if (texture) {
      const matrix = new PIXI.Matrix();
      matrix.scale(size * 1.6 / texture.width, size * 2 / texture.height);
      matrix.translate(-size * 0.8, -size * 0.8);
      arrow.beginTextureFill({ texture, matrix });
    } else arrow.beginFill(Number.parseInt(design.color.slice(1), 16), 1);
    arrow.drawPolygon(shape).endFill();
    if (design.texture) {
      arrow.lineStyle(0.4, 0xffffff, 0.3).moveTo(-size * 0.5, -size * 0.45).lineTo(0, size * 0.75);
    }
    arrow.uqFacingKey = key;
  }
}

Hooks.on("drawToken", refreshFacing);
Hooks.on("refreshToken", refreshFacing);
Hooks.on("ucurifunkeFacingPreferences", refreshAll);
Hooks.on("updateUser", user => { if (user.id === game.user.id) refreshAll(); });
Hooks.on("preMoveToken", (_token, movement) => { movement.autoRotate = false; });
Hooks.on("updateToken", (token, changes) => {
  if ("rotation" in changes) token.object?.renderFlags.set({ refreshRotation: true });
});
