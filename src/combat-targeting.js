import { SYSTEM_DIALOG_CLASSES } from './appearance.js';
import { escapeHtml as esc } from './check-card.js';
import { retainTargetSelection } from './gui-preferences.js';
export function releaseActionTargets(targets=[...(globalThis.game?.user?.targets??[])]) {
  if(!retainTargetSelection())for(const target of targets)target.setTarget(false);
}
export function attackTargets(actor) {
  return [...(globalThis.game?.user?.targets??[])].filter(t=>t.actor&&t.actor.uuid!==actor.uuid&&(!t.document.hidden||game.user.isGM))
    .map(t=>({uuid:t.document.uuid,name:t.document.name}));
}
let pickerActive=false;
export async function requireAttackTargets(actor,{multiple=false,force=false}={}) {
  const existing=attackTargets(actor);
  if(!force&&existing.length===1)return{targets:existing,multiple:false};
  if(pickerActive)throw Error('Bitte die bereits geöffnete Zielauswahl zuerst abschließen.');
  pickerActive=true;
  let hook,restoreClick;
  try{
    const result=await foundry.applications.api.DialogV2.input({classes:[...SYSTEM_DIALOG_CLASSES,'uq-target-picker'],window:{title:'Ziel auswählen'},position:{width:520,left:24,top:80},modal:false,rejectClose:false,
      content:`<p>Wähle ein Ziel durch einen <strong>Linksklick auf den Token</strong>. Alternativ: mit der Maus darüberfahren und <strong>T</strong> drücken.</p><label><input name="multipleTargets" type="checkbox" ${multiple?'checked':''}> Angriff gegen mehrere Ziele</label><p data-target-names></p>`,
      ok:{label:'Ziele übernehmen'},render:(_event,app)=>{
        const refresh=()=>{const targets=attackTargets(actor),multi=app.element.querySelector('[name=multipleTargets]').checked;
          app.element.querySelector('[data-target-names]').textContent=targets.length?targets.map(t=>t.name).join(', '):'Noch kein Ziel ausgewählt.';
          const button=app.element.querySelector('[data-action=ok]');button.hidden=!multi;button.disabled=multi?targets.length<1:targets.length!==1;};
        hook=Hooks.on('targetToken',(user,_token,targeted)=>{if(user.id!==game.user.id)return;refresh();if(targeted&&!app.element.querySelector('[name=multipleTargets]').checked&&attackTargets(actor).length===1)queueMicrotask(()=>app.element.querySelector('[data-action=ok]')?.click());});
        app.element.addEventListener('change',refresh);refresh();
        restoreClick=bindTargetClicks(actor,()=>app.element.querySelector('[name=multipleTargets]').checked);
      }});
    if(!result)return null;
    const multi=[true,'on','true',1].includes(result.multipleTargets),targets=attackTargets(actor);
    if(!targets.length||!multi&&targets.length!==1)throw Error('Bitte genau ein Ziel oder einen Angriff gegen mehrere Ziele wählen.');
    return{targets,multiple:multi};
  }finally{if(hook!=null)Hooks.off('targetToken',hook);restoreClick?.();pickerActive=false;}
}
// Only choosing a target changes click behavior; the attacking token stays controlled.
export function bindTargetClicks(actor,multiple,TokenClass=globalThis.CONFIG?.Token?.objectClass) {
  const prototype=TokenClass?.prototype,original=prototype?._onClickLeft;
  if(!original)return()=>{};
  const wrapped=function(event){
    event?.stopPropagation?.();
    if(!this.actor||this.actor.uuid===actor.uuid||this.document.hidden&&!game.user.isGM)return;
    this.setTarget(!this.targeted.has(game.user),{releaseOthers:!multiple()});
  };
  prototype._onClickLeft=wrapped;
  // Foundry caches click callbacks when a token is drawn. Update those too,
  // and restore exactly the callback that was in place before the picker.
  const callbacks=[];
  const bind=token=>{const manager=token.mouseInteractionManager;if(!manager?.callbacks)return;
    const previous=manager.callbacks.clickLeft,callback=wrapped.bind(token);
    const permission=manager.permissions?.clickLeft;
    const canTarget=()=>Boolean(token.layer?.active&&token.visible&&token.actor&&(!token.document.hidden||game.user.isGM));
    manager.callbacks.clickLeft=callback;
    if(manager.permissions)manager.permissions.clickLeft=canTarget;
    callbacks.push({manager,previous,callback,permission,canTarget});};
  for(const token of globalThis.canvas?.tokens?.placeables??[])bind(token);
  const hook=globalThis.Hooks?.on('drawToken',bind);
  return()=>{if(prototype._onClickLeft===wrapped)prototype._onClickLeft=original;
    if(hook!=null)Hooks.off('drawToken',hook);
    for(const{manager,previous,callback,permission,canTarget}of callbacks){
      if(manager.callbacks.clickLeft===callback)manager.callbacks.clickLeft=previous;
      if(manager.permissions?.clickLeft===canTarget)manager.permissions.clickLeft=permission;
    }};
}
export const targetNames=targets=>targets.map(t=>esc(t.name)).join(', ');
