export const RADIAL_SECTIONS=[
 {id:'system',label:'Game System',angle:-90,color:'#8fbadb'},
 {id:'preparation',label:'Vorbereitung',angle:30,color:'#dfbc80'},
 {id:'play',label:'Spielfluss',angle:150,color:'#93c9af'}
];
export function radialSection({action,palette,classes='',elevation=false}){
 if(elevation)return 'system';
 if(['visibility','combat'].includes(action)||classes.includes('uq-segments'))return 'preparation';
 if(action==='target'||palette==='effects'||classes.includes('ucurifunke-token-light')||classes.includes('uq-token-effects'))return 'play';
 return 'system';
}
export function radialLayout(counts,width=0,height=0){
 const densest=Math.max(1,...Object.values(counts));
 const radius=Math.max(140,Math.hypot(width,height)/2+42,densest>1?62/(2*Math.sin((92/(densest-1))*Math.PI/360)):0);
 const outer=radius+38,padding=70,center=outer+padding;
 const point=(angle,distance)=>({x:center+Math.cos(angle*Math.PI/180)*distance,y:center+Math.sin(angle*Math.PI/180)*distance});
 return{radius,outer,center,size:center*2,sections:RADIAL_SECTIONS.map(section=>{
  const count=counts[section.id]??0,span=count>1?92:0;
  return{...section,labelPoint:point(section.angle,outer+42),controls:Array.from({length:count},(_,i)=>point(section.angle-span/2+(count>1?i*span/(count-1):0),radius))};
 })};
}
export function sectorPath(center,inner,outer,start,end){
 const point=(radius,angle)=>[center+radius*Math.cos(angle*Math.PI/180),center+radius*Math.sin(angle*Math.PI/180)];
 const a=point(outer,start),b=point(outer,end),c=point(inner,end),d=point(inner,start);
 return`M ${a} A ${outer} ${outer} 0 0 1 ${b} L ${c} A ${inner} ${inner} 0 0 0 ${d} Z`;
}
