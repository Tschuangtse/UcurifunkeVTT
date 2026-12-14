// Persisted countdowns use UTC deadlines, never Foundry's world-relative uptime.
// A monotonic anchor avoids local clock adjustments during a browser session.
export function createCountdownClock({wallTime=()=>Date.now(),monotonicTime=()=>performance.now()}={}){
 let epoch=wallTime(),anchor=monotonicTime();
 return{
  now:()=>epoch+monotonicTime()-anchor,
  async synchronize(loadServerDate){
   const start=monotonicTime();
   try{
    const date=Date.parse(await loadServerDate()),end=monotonicTime();
    if(Number.isFinite(date)){epoch=date+500+(end-start)/2;anchor=end;return true;}
   }catch{/* Offline clients keep their last working monotonic clock. */}
   return false;
  }
 };
}
export function legacyClockCheckpoints(entries,uptime,epoch){
 return Object.fromEntries(entries.filter(e=>e.mode==='time'&&e.clock!=='unix'&&e.running&&Number.isFinite(e.deadline))
  .map(e=>[e.id,{revision:e.revision,legacyDeadline:e.deadline,unixDeadline:epoch+e.deadline-uptime}]));
}
export function migrateCountdownClock(entries,uptime,epoch,checkpoints={}){
 return entries.map(source=>{
  if(source.mode!=='time'||source.clock==='unix')return source;
  const entry={...source,clock:'unix',revision:(source.revision??0)+1};
  if(entry.running){
   const checkpoint=checkpoints[entry.id],matches=checkpoint?.revision===source.revision&&checkpoint.legacyDeadline===source.deadline&&Number.isFinite(checkpoint.unixDeadline);
   const remaining=Math.max(0,Math.min(source.remaining,source.deadline-uptime));
   entry.deadline=matches?checkpoint.unixDeadline:epoch+remaining;
   entry.remaining=Math.max(0,entry.deadline-epoch);
  }else entry.deadline=null;
  return entry;
 });
}
