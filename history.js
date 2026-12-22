'use strict';
const HistorySync=(()=>{
 const slot='trainlog-history';
 let job,scan=0,timer;
 const iso=t=>new Date(t).toISOString().slice(0,10);
 function saved(){
  try{return JSON.parse(localStorage.getItem(slot))||{}}catch{return {}}
 }
 function firstYear(){
  const y=saved().first;
  return Number.isInteger(y)&&y>=1900&&y<2012?y:2012;
 }
 function reset(){
  job?.controller.abort();job=null;
  clearTimeout(timer);scan++;
  localStorage.removeItem(slot);
 }
 function bytes(n){
  const i=n<1024?0:n<1048576?1:n<1073741824?2:3;
  return fmt(n/1024**i,i?1:0)+' '+['B','KiB','MiB','GiB'][i];
 }
 async function measure(){
  clearTimeout(timer);
  const target=$('#storedSize'),token=++scan;
  if(!target)return;
  const active=()=>target.isConnected&&token===scan;
  try{
   const counts=await TrainingSync.usage(apiKey,active);
   if(!active()||!counts)return;
   target.textContent=bytes(counts.bytes);
   const count=(n,label,plural=label+'s')=>fmt(n)+' '+(n===1?label:plural);
   $('#storedCounts').textContent=[count(counts.activities,'activity','activities'),count(counts.wellness,'wellness day'),count(counts.streams,'stream')].join(' · ');
  }catch{if(active())target.textContent='Unavailable'}
  if(active()&&job)timer=setTimeout(measure,4000);
 }
 function paint(){
  const button=$('#syncAll');
  if(!button)return;
  const state=job||saved(),bar=$('#historyProgress');
  const percent=state.total?Math.floor(100*state.done/state.total):0;
  button.textContent=job?'Pause':state.pending?'Resume sync':state.finished?'Resync all':'Sync all';
  const changes=$('#historyChanges');
  changes.hidden=!state.finished||!state.counts;
  if(!changes.hidden){
   const {added,updated,removed}=state.counts;
   changes.textContent=added||updated||removed?fmt(added)+' added · '+fmt(updated)+' updated · '+fmt(removed)+' removed':'No activity changes';
  }
  button.disabled=!job&&!navigator.onLine;
  $('#clearSync').disabled=!!job;
  $('#includeStreams').disabled=!!job;
  $('#replaceStreams').disabled=!!job;
  $('#replaceStreams').parentElement.hidden=!$('#includeStreams').checked;
  bar.hidden=!state.pending&&!state.finished;
  if(state.total)bar.value=percent;
  else bar.removeAttribute('value');
  $('#historyPercent').textContent=state.total?percent+'%':'';
  const date=state.finished?new Date(state.finished).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}):'';
  $('#historyStatus').textContent=job?state.label:state.pending?(state.message||'Paused. Saved batches will be reused.'):
   date?'Last full sync · '+date+(state.skipped?' · '+fmt(state.skipped)+' unavailable stream'+(state.skipped===1?'':'s'):''):'Sync all seasons for offline use.';
 }
 function bind(){
  if(!$('#syncAll'))return;
  const state=job||saved();
  $('#includeStreams').checked=!!state.streams;
  $('#replaceStreams').checked=!!state.pending&&!!state.streamPass;
  $('#includeStreams').onchange=paint;
  $('#syncAll').onclick=()=>job?job.controller.abort():start();
  paint();measure();
 }
 function check(ctx){
  if(ctx!==job||ctx.controller.signal.aborted||TrainingSync.owner(ctx.key)!==ctx.id)throw Error('Sync paused.');
  if(!navigator.onLine)throw Error('Offline. Resume when connected.');
 }
 function save(ctx,message){
  if(ctx!==job||TrainingSync.owner(ctx.key)!==ctx.id)return;
  const {first,done,total,streams,finished,skipped,counts,checked,streamPass}=ctx;
  localStorage.setItem(slot,JSON.stringify({first,done,total,streams,skipped,finished,counts,pending:!finished,message,
   ...(!finished&&{checked,streamPass})}));
 }
 async function run(ctx){
  check(ctx);
  const {key,controller:{signal}}=ctx;
  TrainingSync.requireStorage(signal);
  const today=iso(localDay());
  const index=await Intervals.importIndex(today,key,signal);
  check(ctx);
  const sports=new Set(),ids=[],expected=new Map();
  // Include local dates even if the earliest activity was removed remotely.
  ctx.first=Math.min(yearNow,await TrainingSync.oldestYear(key));
  for(const [id,item] of index.items){
   ctx.first=Math.min(ctx.first,Number(item.date.slice(0,4)));
   if(!expected.has(item.date))expected.set(item.date,new Set());
   expected.get(item.date).add(id);
   if(item.sport)sports.add(item.sport);
   if(ctx.streams)ids.push(id);
  }
  while(years.at(-1)>ctx.first)years.push(years.at(-1)-1);
  if(page()==='profile')updateYear();
  const tasks=[],added=new Set(),removed=new Set();
  function countChanges(changes){
   if(!changes)return;
   ctx.counts.updated+=changes.updated.length;
   // An activity moved across the year boundary still has the same ID.
   for(const [type,other,seen,opposite] of [['added','removed',added,removed],['removed','added',removed,added]]){
    for(const id of changes[type]){
     if(opposite.delete(id)){ctx.counts[other]--;ctx.counts.updated++}
     else{seen.add(id);ctx.counts[type]++}
    }
   }
  }
  for(let y=yearNow;y>=ctx.first;y--){
   const last=y===yearNow?today:y+'-12-31';
   tasks.push(['Checking activities · '+y,async()=>{
    const options={expected,verify:!ctx.checked.includes(y)};
    const result=await Intervals.activityRange(y+'-01-01',last,key,signal,null,options);
    check(ctx);
    countChanges(result.changes);
    if(options.verify)ctx.checked.push(y);
   }]);
  }
  const first=(ctx.first-1)+'-01-01';
  tasks.push(['Wellness history',()=>Intervals.importWellness(first,today,key,signal)],
   ['Season markers',()=>Intervals.seasonStarts(key,signal,true)],
   ['Calendar history',()=>Intervals.reviewCalendar('1900-01-01',(yearNow+2)+'-12-31',key,signal,false,true,true)],
   ['Activity index',index.save]);
  for(const sport of sports){
   const run=sport==='running';
   tasks.push([run?'Running pace curves':'Cycling power curves',()=>Intervals.efforts(first,today,run,ReviewData.effortSteps(run),key,signal,true)]);
  }
  ctx.total=1+tasks.length+ids.length;ctx.done=1;
  save(ctx);
  async function step(label,action){
   check(ctx);ctx.label=label;paint();
   await action();
   check(ctx);ctx.done++;
   if(ctx.done%10===0||ctx.done<=tasks.length)save(ctx);
  }
  for(const [label,action] of tasks)await step(label,action);
  for(const [i,id] of ids.entries()){
   await step('Sensor streams · '+fmt(i+1)+' of '+fmt(ids.length),async()=>{
    try{await Intervals.benchmark(id,key,signal,ctx.streamPass)}
    catch(err){if(![403,404].includes(err.status))throw err;ctx.skipped++}
   });
  }
  check(ctx);
  ctx.finished=Date.now();
  save(ctx);
 }
 async function start(){
  const previous=saved(),resume=previous.pending;
  const ctx=job={key:apiKey,id:TrainingSync.owner(apiKey),controller:new AbortController(),
   counts:resume&&previous.counts||{added:0,updated:0,removed:0},checked:resume&&previous.checked||[],
   streamPass:$('#includeStreams').checked&&$('#replaceStreams').checked&&(resume&&previous.streamPass||crypto.randomUUID()),
   streams:$('#includeStreams').checked,label:'Finding your earliest activity…',pending:true,skipped:0};
  paint();measure();
  try{
   if(!ctx.id)throw Error('Connect your account first.');
   if(navigator.locks)await navigator.locks.request('trainlog-history',{ifAvailable:true},lock=>{
    if(!lock)throw Error('Sync is already running in another tab.');
    return run(ctx);
   });
   else await run(ctx);
  }catch(error){
   if(ctx===job)save(ctx,ctx.controller.signal.aborted?'Paused. Saved batches will be reused.':error.message);
  }finally{
   if(job===ctx){
    job=null;
    if(ctx.done){
     seasons.clear();
     if(page()==='profile'){Insights.invalidate();data=undefined}
    }
    if(ctx.finished&&$('#replaceStreams'))$('#replaceStreams').checked=false;
    paint();measure();
   }
  }
 }
 window.addEventListener('offline',()=>{job?.controller.abort();paint()});
 window.addEventListener('online',paint);
 return {firstYear,reset,measure,bind,paint};
})();
