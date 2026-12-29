import { automationAuthority, serializeAutomation } from "./automation-queue.js";
import { lifeValue } from "./combat-rules.js";

export async function syncActorDefeat(actor) {
  if (!automationAuthority() || !actor || ["object", "bodypart"].includes(actor.type)) return;
  const life = lifeValue(actor);
  if (life == null) return;
  const dead = life <= 0;
  const automatic = actor.getFlag("ucurifunke", "automaticDeath") === true;
  if (dead && !actor.statuses.has("dead")) {
    await actor.setFlag("ucurifunke", "automaticDeath", true);
    await actor.toggleStatusEffect("dead", { active: true });
  } else if (!dead && automatic) {
    if (actor.statuses.has("dead")) await actor.toggleStatusEffect("dead", { active: false });
    await actor.unsetFlag("ucurifunke", "automaticDeath");
  }
  for (const combat of game.combats) {
    for (const c of combat.combatants) {
      if (c.actor?.uuid !== actor.uuid) continue;
      if (dead && !c.defeated) await c.update({ defeated: true, "flags.ucurifunke.automaticDeath": true });
      else if (!dead && !actor.statuses.has("dead") && c.getFlag("ucurifunke", "automaticDeath")) await c.update({ defeated: false,
        "flags.ucurifunke.automaticDeath": new foundry.data.operators.ForcedDeletion() });
    }
  }
}

const pending = new Set();
function schedule(actor) {
  if (!automationAuthority() || !actor || pending.has(actor.uuid)) return;
  pending.add(actor.uuid);
  void serializeAutomation(async () => {
    try { await syncActorDefeat(actor); }
    catch (error) { console.error("Ucurifunke | Status Tot", error); }
    finally { pending.delete(actor.uuid); }
  });
}
Hooks.on("updateActor", actor => {
  schedule(actor);
  if (!actor.isToken) for (const scene of game.scenes) for (const token of scene.tokens) {
    if (token.actorId === actor.id && !token.actorLink) schedule(token.actor);
  }
});
Hooks.on("createActor", schedule);
Hooks.on("createToken", token => schedule(token.actor));
Hooks.on("createCombatant", c => schedule(c.actor));
Hooks.on("deleteActiveEffect", effect => { if (effect.parent?.documentName === "Actor") schedule(effect.parent); });
Hooks.once("ready", () => {
  if (!automationAuthority()) return;
  for (const actor of game.actors) schedule(actor);
  for (const scene of game.scenes) for (const token of scene.tokens) schedule(token.actor);
});
