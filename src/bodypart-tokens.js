import { automationAuthority } from "./automation-queue.js";

export function isBodyPartToken(token) {
  return token?.actor?.type === "bodypart" || Boolean(token?.getFlag?.("ucurifunke", "segment"));
}

const noVision = () => ({ "sight.enabled": false });

Hooks.on("preCreateActor", actor => {
  if (actor.type === "bodypart") actor.updateSource({ "prototypeToken.sight.enabled": false });
});
Hooks.on("preCreateToken", token => {
  if (isBodyPartToken(token)) token.updateSource(noVision());
});
Hooks.on("preUpdateToken", (token, changes) => {
  const replacement = changes.actorId && game.actors.get(changes.actorId);
  if (!isBodyPartToken(token) && replacement?.type !== "bodypart" && !changes.flags?.ucurifunke?.segment) return;
  // Enforce the rule even if TokenConfig or another module enables vision.
  if (token.sight?.enabled || changes.sight || Object.hasOwn(changes, "sight.enabled")) {
    delete changes["sight.enabled"];
    changes.sight = { ...changes.sight, enabled: false };
  }
});
Hooks.on("preUpdateActor", (actor, changes) => {
  if (actor.type !== "bodypart" || !changes.prototypeToken) return;
  changes.prototypeToken = { ...changes.prototypeToken,
    sight: { ...changes.prototypeToken.sight, enabled: false } };
});

export async function repairBodyPartVision({ actors = game.actors, scenes = game.scenes } = {}) {
  if (!automationAuthority()) return;
  for (const actor of actors) {
    if (actor.type === "bodypart" && actor.prototypeToken.sight.enabled) {
      await actor.update({ "prototypeToken.sight.enabled": false });
    }
  }
  for (const scene of scenes) {
    const changes = scene.tokens.filter(token => isBodyPartToken(token) && token.sight.enabled)
      .map(token => ({ _id: token.id, ...noVision() }));
    if (changes.length) await scene.updateEmbeddedDocuments("Token", changes);
  }
}
Hooks.once("ready", () => {
  void repairBodyPartVision().catch(error => console.error("Ucurifunke · Körperteil-Sicht", error));
});
