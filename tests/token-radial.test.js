import test from 'node:test';import assert from'node:assert/strict';
import{RADIAL_SECTIONS,radialSection,radialLayout,sectorPath}from'../src/token-radial-layout.js';
test('native and system HUD controls belong to the requested three sections',()=>{for(const action of['sort','locked','config'])assert.equal(radialSection({action}),'system');assert.equal(radialSection({elevation:true}),'system');for(const action of['visibility','combat'])assert.equal(radialSection({action}),'preparation');assert.equal(radialSection({classes:'control-icon uq-segments'}),'preparation');for(const control of[{action:'target'},{palette:'effects'},{classes:'ucurifunke-token-light'},{classes:'uq-token-effects'}])assert.equal(radialSection(control),'play');assert.equal(radialSection({action:'moduleAction'}),'system');assert.equal(RADIAL_SECTIONS.length,3);});
test('radial controls remain separated and outside the token portrait for square and tall tokens',()=>{for(const[width,height]of[[100,100],[200,200],[100,200],[300,100]]){const layout=radialLayout({system:4,preparation:3,play:4},width,height);const points=layout.sections.flatMap(s=>s.controls);for(const point of points){assert.ok(Math.hypot(point.x-layout.center,point.y-layout.center)>Math.hypot(width,height)/2+28);assert.ok(point.x>28&&point.y>28&&point.x<layout.size-28&&point.y<layout.size-28);}for(let a=0;a<points.length;a++)for(let b=a+1;b<points.length;b++)assert.ok(Math.hypot(points[a].x-points[b].x,points[a].y-points[b].y)>=60);}});
test('additional module controls expand the ring while empty player sections stay valid',()=>{for(const counts of[{system:8,preparation:3,play:4},{system:0,preparation:0,play:3}]){const layout=radialLayout(counts,100,100);for(const s of layout.sections)for(let i=1;i<s.controls.length;i++)assert.ok(Math.hypot(s.controls[i].x-s.controls[i-1].x,s.controls[i].y-s.controls[i-1].y)>61);assert.ok(Number.isFinite(layout.size));}assert.match(sectorPath(200,100,160,-147,-33),/^M .+ A .+ L .+ A .+ Z$/);});

test('play is on the right, preparation on the left, and full control bounds fit inside every sector',()=>{
 assert.equal(RADIAL_SECTIONS.find(s=>s.id==='play').angle,30);
 assert.equal(RADIAL_SECTIONS.find(s=>s.id==='preparation').angle,150);
 for(const [width,height]of[[35,35],[100,100],[200,200],[100,300]])for(const count of[1,3,4,5,8]){
  const layout=radialLayout({system:count,preparation:count,play:count},width,height);
  for(const section of layout.sections)for(const point of section.controls)for(const x of[-32,32])for(const y of[-32,32]){
   // 56px button plus hover outline/offset: even the bounding-box corners fit.
   const dx=point.x+x-layout.center,dy=point.y+y-layout.center,radius=Math.hypot(dx,dy);
   const angle=Math.atan2(dy,dx)*180/Math.PI;
   const difference=((angle-section.angle+540)%360)-180;
   assert.ok(radius>layout.inner&&radius<layout.outer);
   assert.ok(Math.abs(difference)<57);
  }
 }
});
