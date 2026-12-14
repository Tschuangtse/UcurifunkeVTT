import { radialSection, radialLayout, sectorPath } from './token-radial-layout.js';
const states=new WeakMap(),svgNS='http://www.w3.org/2000/svg';
function tooltip(control,label){control.ariaLabel=label;control.dataset.tooltipText=label;control.dataset.tooltip=label;}
function labelControl(control,hud){
 const action=control.dataset.action;
 const labels={sort:'Nach vorne / hinten',locked:hud.document.locked?'Entsperren':'Sperren',config:'Token-Einstellungen',visibility:hud.document.hidden?'Token einblenden':'Token verbergen',combat:hud.object.inCombat?'Kampf verlassen':'Zum Kampf hinzufügen',target:hud.object.targeted.has(game.user)?'Ziel abwählen':'Als Ziel markieren'};
 if(control.classList.contains('elevation'))tooltip(control,'Höhe (Elevation)');
 else if(control.dataset.palette==='effects')tooltip(control,'Status und Zustände');
 else if(labels[action])tooltip(control,labels[action]);
}
function positionPalettes(state){
 const {root,menu,layout}=state,r=menu.getBoundingClientRect(),scale=r.width/layout.size;
 for(const palette of root.querySelectorAll('.uq-radial-palettes > .palette.active')){
  const width=palette.offsetWidth,height=palette.offsetHeight;
  const side=document.querySelector("#sidebar")?.getBoundingClientRect();
  const rightSpace=(side?.width>50&&side.left>innerWidth/2?side.left:innerWidth)-r.right,leftSpace=r.left;
  let x=rightSpace>width*scale+16?layout.size+10:leftSpace>width*scale+16?-width-10:(layout.size-width)/2;
  let y=(layout.size-height)/2;
  const screenY=r.top+y*scale;
  y+=Math.max(0,12-screenY)/scale-Math.max(0,screenY+height*scale-innerHeight+16)/scale;
  palette.style.left=x+'px';palette.style.top=y+'px';
 }
}
function positionMenu(hud){
 const state=states.get(hud);if(!state?.menu?.isConnected)return;
 const {menu}=state;
 menu.style.setProperty('--uq-radial-x','0px');menu.style.setProperty('--uq-radial-y','0px');
 const r=menu.getBoundingClientRect(),scale=r.width/state.layout.size;
 const sidebar=document.querySelector('#sidebar'),sideRect=sidebar?.getBoundingClientRect();
 const right=sideRect?.width>50&&sideRect.left>innerWidth/2?sideRect.left-12:innerWidth-12;
 const left=76,top=32,bottom=innerHeight-65;
 const dx=r.width>right-left?(left+right-r.left-r.right)/2:Math.max(left-r.left,Math.min(0,right-r.right));
 const dy=r.height>bottom-top?(top+bottom-r.top-r.bottom)/2:Math.max(top-r.top,Math.min(0,bottom-r.bottom));
 menu.style.setProperty('--uq-radial-x',dx/scale+'px');menu.style.setProperty('--uq-radial-y',dy/scale+'px');
 positionPalettes(state);
}
function dispose(hud){const old=states.get(hud);if(old){cancelAnimationFrame(old.frame);old.abort?.abort();old.observer?.disconnect();states.delete(hud);}}
function build(hud,root){
 if(!root.isConnected||!hud.object)return;
 const existing=root.querySelector('.uq-token-radial');if(existing)return;
 const controls=[...root.querySelectorAll(':scope > .col > .control-icon, :scope > .col > .attribute.elevation, :scope > .col > .attribute.level')];
 if(!controls.length)return;
 const groups={system:[],preparation:[],play:[]};
 for(const control of controls){const id=radialSection({action:control.dataset.action,palette:control.dataset.palette,classes:control.className,elevation:control.classList.contains('elevation')});groups[id].push(control);}
 const rank=control=>control.classList.contains("elevation")?0:control.classList.contains("ucurifunke-token-light")?0:control.classList.contains("uq-segments")?1:control.classList.contains("uq-token-effects")?3:control.dataset.palette==="effects"?2:({visibility:0,combat:2,target:1,sort:1,locked:2,config:3})[control.dataset.action]??10;
 for(const controls of Object.values(groups))controls.sort((a,b)=>rank(a)-rank(b));
 const layout=radialLayout(Object.fromEntries(Object.entries(groups).map(([id,rows])=>[id,rows.length])),hud.position.width,hud.position.height);
 const menu=document.createElement('div');menu.className='uq-token-radial';menu.dataset.tokenId=hud.document.id;menu.setAttribute('role','group');menu.ariaLabel='Token-Schnellzugriffe';menu.style.width=menu.style.height=layout.size+'px';
 const background=document.createElementNS(svgNS,'svg');background.classList.add('uq-radial-background');background.setAttribute('viewBox',`0 0 ${layout.size} ${layout.size}`);background.setAttribute('aria-hidden','true');menu.append(background);
 for(const section of layout.sections){
  const path=document.createElementNS(svgNS,'path');path.setAttribute('d',sectorPath(layout.center,layout.radius-38,layout.outer,section.angle-57,section.angle+57));path.style.setProperty('--uq-sector',section.color);background.append(path);
  const group=document.createElement('section');group.className='uq-radial-section';group.dataset.radialSection=section.id;group.ariaLabel=section.label;group.style.setProperty('--uq-sector',section.color);
  const heading=document.createElement('span');heading.className='uq-radial-label';heading.textContent=section.label;heading.style.left=section.labelPoint.x+'px';heading.style.top=section.labelPoint.y+'px';group.append(heading);
  groups[section.id].forEach((control,i)=>{labelControl(control,hud);control.classList.add('uq-radial-control');control.style.left=section.controls[i].x+'px';control.style.top=section.controls[i].y+'px';group.append(control);});menu.append(group);
 }
 const palettes=document.createElement('div');palettes.className='uq-radial-palettes';
 for(const palette of root.querySelectorAll(':scope > .col > .palette'))palettes.append(palette);
 menu.append(palettes);root.append(menu);root.classList.add('uq-radial-hud');
 const abort=new AbortController(),state={root,menu,layout,abort};states.set(hud,state);
 const reposition=()=>positionMenu(hud);
 window.addEventListener('resize',reposition,{signal:abort.signal});
 root.addEventListener('click',()=>requestAnimationFrame(reposition),{signal:abort.signal});
 root.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();if(hud.activePalette)hud.togglePalette(null);else void hud.close();}},{capture:true,signal:abort.signal});
 const observer=new MutationObserver(reposition);for(const palette of palettes.children)observer.observe(palette,{attributes:true,attributeFilter:['class']});state.observer=observer;
 positionMenu(hud);
}
Hooks.on('renderTokenHUD',(hud,root)=>{const previous=states.get(hud),fresh=root.querySelector(':scope > .col > .control-icon, :scope > .col > .attribute.elevation');if(previous?.menu?.isConnected&&previous.root===root&&!fresh){positionMenu(hud);return;}dispose(hud);root.querySelector('.uq-token-radial')?.remove();const state={frame:requestAnimationFrame(()=>build(hud,root))};states.set(hud,state);});
Hooks.on('closeTokenHUD',hud=>dispose(hud));
Hooks.on('canvasPan',()=>{const hud=globalThis.canvas?.tokens?.hud;if(hud)positionMenu(hud);});
