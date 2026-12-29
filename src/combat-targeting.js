import { SYSTEM_DIALOG_CLASSES } from './appearance.js';
import { escapeHtml as esc } from './check-card.js';
export function attackTargets(actor) {
  return [...(globalThis.game?.user?.targets??[])].filter(t=>t.actor&&t.actor.uuid!==actor.uuid&&(!t.document.hidden||game.user.isGM))
    .map(t=>({uuid:t.document.uuid,name:t.document.name}));
}
export async function requireAttackTargets(actor,{multiple=false,force=false}={}) {
  const existing=attackTargets(actor);
  if(!force&&existing.length===1)return{targets:existing,multiple:false};
  let hook;
  try{
    const result=await foundry.applications.api.DialogV2.input({classes:[...SYSTEM_DIALOG_CLASSES,'uq-target-picker'],window:{title:'Angriffsziel auswählen'},position:{width:520,left:24,top:80},modal:false,rejectClose:false,
      content:`<p>Markiere ein Ziel: Fahre mit der Maus über den Ziel-Token und drücke <strong>T</strong>.</p><p>Die Auswahl bleibt nach der Handlung erhalten.</p><label><input name="multipleTargets" type="checkbox" ${multiple?'checked':''}> Angriff gegen mehrere Ziele</label><p data-target-names></p>`,
      ok:{label:'Ziele übernehmen'},render:(_event,app)=>{
        const refresh=()=>{const targets=attackTargets(actor),multi=app.element.querySelector('[name=multipleTargets]').checked;
          app.element.querySelector('[data-target-names]').textContent=targets.length?targets.map(t=>t.name).join(', '):'Noch kein Ziel ausgewählt.';
          app.element.querySelector('[data-action=ok]').disabled=multi?targets.length<1:targets.length!==1;};
        hook=Hooks.on('targetToken',refresh);app.element.addEventListener('change',refresh);refresh();
      }});
    if(!result)return null;
    const multi=[true,'on','true',1].includes(result.multipleTargets),targets=attackTargets(actor);
    if(!targets.length||!multi&&targets.length!==1)throw Error('Bitte genau ein Ziel oder einen Angriff gegen mehrere Ziele wählen.');
    return{targets,multiple:multi};
  }finally{if(hook!=null)Hooks.off('targetToken',hook);}
}
export const targetNames=targets=>targets.map(t=>esc(t.name)).join(', ');
