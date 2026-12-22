export const RADIAL_SECTIONS=[
 {id:'system',label:'Game System',angle:-90,color:'#8fbadb'},
 {id:'play',label:'Spielfluss',angle:30,color:'#93c9af'},
 {id:'preparation',label:'Vorbereitung',angle:150,color:'#dfbc80'}
];
export function radialSection({action,palette,classes='',elevation=false}){
 if(elevation)return 'system';
 if(['visibility','combat'].includes(action)||classes.includes('uq-segments'))return 'preparation';
 if(action==='target'||palette==='effects'||classes.includes('ucurifunke-token-light')||classes.includes('uq-token-effects'))return 'play';
 return 'system';
}
export function radialLayout(counts,width=0,height=0){
 const densest=Math.max(1,...Object.values(counts));
 // Reserve room for the whole 56px control, including its corners, hover
 // outline and padding, against both radial edges AND the straight sector sides.
 const clearance=46,halfSector=57;
 let radius=Math.max(140,Math.hypot(width,height)/2+50,densest>1?64/(2*Math.sin((92/(densest-1))*Math.PI/360)):0);
 const availableSpan=()=>Math.min(92,2*(halfSector-Math.asin(clearance/radius)*180/Math.PI));
 while(densest>1&&2*radius*Math.sin(availableSpan()/(densest-1)*Math.PI/360)<64)radius+=1;
 const inner=radius-50,outer=radius+50,padding=120,center=outer+padding;
 const point=(angle,distance)=>({x:center+Math.cos(angle*Math.PI/180)*distance,y:center+Math.sin(angle*Math.PI/180)*distance});
 return{radius,inner,outer,center,size:center*2,sections:RADIAL_SECTIONS.map(section=>{
  const count=counts[section.id]??0,span=count>1?availableSpan():0;
  return{...section,labelPoint:point(section.angle,outer+58),controls:Array.from({length:count},(_,i)=>point(section.angle-span/2+(count>1?i*span/(count-1):0),radius))};
 })};
}
export function sectorPath(center,inner,outer,start,end){
 const point=(radius,angle)=>[center+radius*Math.cos(angle*Math.PI/180),center+radius*Math.sin(angle*Math.PI/180)];
 const a=point(outer,start),b=point(outer,end),c=point(inner,end),d=point(inner,start);
 return`M ${a} A ${outer} ${outer} 0 0 1 ${b} L ${c} A ${inner} ${inner} 0 0 0 ${d} Z`;
}
