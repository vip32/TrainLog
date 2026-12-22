"use strict";
// Unit-free calculations. No DOM, account credentials or network access.
const ReviewData=(()=>{
 const dayMs=86400000;
 // All dashboard dates are local calendar dates represented at midnight UTC.
 function periodBounds(date,mode,first=1,scope){
  const year=new Date(date).getUTCFullYear(),month=new Date(date).getUTCMonth();
  const week=d=>d-((new Date(d).getUTCDay()-first+7)%7)*dayMs;
  const length=(mode==='biweekly'?14:7)*dayMs;
  // Keep the pairing stable across year boundaries, including 53-week years.
  const origin=week(Date.UTC(2026,0,4));
  const boundary=mode==='monthly'?Date.UTC(year,month,1):origin+Math.floor((date-origin)/length)*length;
  const next=mode==='monthly'?Date.UTC(year,month+1,1):boundary+length;
  const start=Math.max(boundary,scope?.start??Date.UTC(year,0,1)),end=Math.min(next-dayMs,scope?.end??(Date.UTC(year+1,0,1)-dayMs));
  const previous=mode==='monthly'?Date.UTC(year,month-1,1):boundary-length;
  return {start,end,clipped:start!==boundary||end+dayMs!==next,last:{from:previous,to:boundary}};
 }
 const comparisonPeriod={min:7,max:365,defaultDays:42};
 function comparisonDays(value){
  return Number.isInteger(value)&&value>=comparisonPeriod.min&&value<=comparisonPeriod.max?value:comparisonPeriod.defaultDays;
 }
 const valid=Number.isFinite;
 const mean=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null;
 function zones(rows,sensor){
  const bins=[0,0,0,0,0];
  let count=0;
  for(const r of rows){
   const times=r[sensor];
   if(!Array.isArray(times))continue;
   let used=false;
   times.forEach((v,i)=>{
    // Sweet Spot overlaps numbered power zones, so it must never be added.
    const n=valid(v)?i+1:Number(/^Z(\d+)$/i.exec(v?.id)?.[1]);
    const secs=valid(v)?v:v?.secs;
    if(!(n>0&&valid(secs)&&secs>0))return;
    bins[Math.min(5,n)-1]+=secs;
    used=true;
   });
   if(used)count++;
  }
  const seconds=bins.reduce((a,b)=>a+b,0);
  return {bins,count,seconds,share:seconds?100*(bins[0]+bins[1])/seconds:null};
 }
 function annotation(e){
  const name=String(e.name||'').trim();
  const text=name+'\n'+String(e.description||'');
  const explicit=text.match(/(?:^|\n)\s*(?:training )?phase\s*[:=]\s*([^\n]{1,60})/i);
  const phase=explicit?.[1]?.trim()||(/^(?:base|build|peak|taper|maintenance|recovery|transition|race|preparation)(?:\s*(?:\d+|[iv]+|week\s*\d+))?(?:\s*[-–·:|(].*)?$/i.test(name)?name:'');
  const easy={};
  for(const m of text.matchAll(/\b(HR|power|pace)\s+Z1\s*[-–+]\s*Z2\s*[:=]\s*(\d{1,3})\s*%/gi)){
   if(+m[2]>0&&+m[2]<=100)easy[m[1].toLowerCase()]=+m[2];
  }
  return {phase,name,easy};
 }
 function calendar(events,b,sport){
  const target={},planned={},easy={},phases=[],notes=[],workouts=[];
  for(const e of events){
   if(e.sport&&e.sport!==sport)continue;
   const start=Date.parse(e.start_date_local?.slice(0,10));
   if(!valid(start)||start>b.end)continue;
   const within=start>=b.start;
   const end=Date.parse(e.end_date_local?.slice(0,10));
   if(!within&&!(end>b.start||e.for_week&&start+7*dayMs>b.start))continue;
   if(e.category==='WORKOUT'&&within&&e.sport===sport)workouts.push(e);
   if(e.category==='TARGET'&&within&&e.sport===sport){
    for(const k of ['time','distance','load']){
     const v=e[k+'_target'];
     if(valid(v)&&v>0)target[k]=(target[k]||0)+v;
    }
   }
   if(!['PLAN','NOTE','TARGET'].includes(e.category))continue;
   const {phase,name,easy:goals}=annotation(e);
   if(phase)phases.push({phase,start,priority:e.for_week||within?1:0});
   notes.push({goals,start,priority:e.category==='TARGET'||/^TrainLog week:/mi.test(e.description||'')?2:within?1:0});
   if(e.category==='PLAN'&&name&&!phase)notes.at(-1).title=name;
  }
  for(const [key,field] of [['time','moving_time'],['load','icu_training_load'],['distance','distance']]){
   const vals=workouts.map(w=>w[field]).filter(n=>valid(n)&&n>0);
   if(vals.length===workouts.length&&vals.length)planned[key]=vals.reduce((s,n)=>s+n,0);
  }
  phases.sort((a,b)=>b.priority-a.priority||b.start-a.start);
  notes.sort((a,b)=>a.priority-b.priority||a.start-b.start);
  for(const n of notes)Object.assign(easy,n.goals);
  return {target,planned,easy,phase:phases[0]?.phase||'',plan:notes.findLast(n=>n.title)?.title||'',workouts};
 }
 // Calendar targets are weekly entries. Assign the whole entry to its Monday.
 function mondays(start,end){
  const first=start+(8-new Date(start).getUTCDay())%7*dayMs;
  const dates=[];
  for(let t=first;t<=end;t+=7*dayMs)dates.push(t);
  return dates;
 }
 function periodCalendar(events,b,sport){
  const cal=calendar(events,b,sport);
  const dates=mondays(b.start,b.end);
  // A target can be dated later in its week. Other events stay inside the selected dates.
  const relevant=events.filter(e=>e.category==='TARGET'||Date.parse(e.start_date_local?.slice(0,10))<=b.end);
  const weeks=dates.map(start=>calendar(relevant,{start,end:start+6*dayMs},sport));
  cal.target={};
  cal.covered={};
  cal.weekCount=dates.length;
  for(const w of weeks)for(const [key,value] of Object.entries(w.target)){
   cal.target[key]=(cal.target[key]||0)+value;
   cal.covered[key]=(cal.covered[key]||0)+1;
  }
  cal.mixed={};
  if(weeks.length>1){
   const phases=[...new Set(weeks.map(w=>w.phase).filter(Boolean))];
   if(phases.length)cal.phase=phases.join(' · ');
   for(const sensor of ['hr','power','pace']){
    const goals=new Set(weeks.map(w=>w.easy[sensor]));
    if(goals.size>1)cal.mixed[sensor]=true;
    cal.easy[sensor]=goals.size===1?weeks[0].easy[sensor]:undefined;
   }
  }
  return cal;
 }
 function endurance(rows,prior,run){
  const output=r=>run?r.average_speed_mps:r.average_power_w;
  const usable=r=>r.moving_time_s>=1800&&r.average_hr_bpm>0&&output(r)>0&&
   !r.ignoreHR&&!(run?r.ignorePace:r.ignorePower);
  const newest=rows.filter(usable).sort((a,b)=>b.day-a.day);
  const candidates=newest.map(current=>{
   const previous=prior.filter(p=>usable(p)&&p.kind===current.kind&&p.type===current.type&&
    Math.abs(p.average_hr_bpm-current.average_hr_bpm)<=5&&
    Math.abs(p.moving_time_s/current.moving_time_s-1)<=.25).sort((a,b)=>a.day-b.day);
   return {current,previous};
  });
  const result=candidates.find(v=>v.previous.length)||candidates[0]||{current:null,previous:[]};
  const reference=mean(result.previous.map(output));
  return {...result,reference,change:reference?100*(output(result.current)/reference-1):null};
 }
 // Compare the middle hour without cherry-picking the strongest segment.
 // Bound the weight of each sample so a pause cannot fill an entire interval.
 function steadyHour(streams){
  const series=k=>streams.find(s=>s?.type===k)?.data;
  const t=series('time'),w=series('watts'),h=series('heartrate');
  if(![t,w,h].every(Array.isArray)||!t.length||t.length!==w.length||t.length!==h.length)return null;
  const span=t.at(-1)-t[0]+1;
  if(!valid(span)||span<3600)return null;
  const start=t[0]+Math.floor((span-3600)/2);
  const blocks=Array.from({length:12},()=>({secs:0,w:0,h:0}));
  for(let i=0;i<t.length;i++){
   const offset=t[i]-start,dt=i+1<t.length?t[i+1]-t[i]:1;
   if(!valid(offset)||offset<0||offset>=3600||!valid(dt)||dt<=0||dt>5)continue;
   if(!valid(w[i])||w[i]<0||!valid(h[i])||h[i]<=0)continue;
   const block=blocks[Math.floor(offset/300)];
   const secs=Math.min(dt,300-offset%300);
   block.secs+=secs;block.w+=secs*w[i];block.h+=secs*h[i];
  }
  if(blocks.some(b=>b.secs<270))return null;
  const watts=mean(blocks.map(b=>b.w/b.secs));
  if(!watts||blocks.some(b=>Math.abs(b.w/b.secs/watts-1)>.10))return null;
  const first=mean(blocks.slice(0,6).map(b=>b.h/b.secs));
  const last=mean(blocks.slice(6).map(b=>b.h/b.secs));
  return {watts,hr:(first+last)/2,drift:(last/first-1)*100};
 }
 function advice({complete,clipped,finalDay,ctl,atl,prevCtl,prevAtl,count,coverage,phase,unavailable,fatigue,missingLoad,unit='week'}){
  const reply=(title,copy)=>({title,copy});
  if(clipped)return reply('Partial '+unit,'The selected range covers only part of this '+unit+'. No load guidance is available.');
  if(!complete&&!finalDay)return reply(unit[0].toUpperCase()+unit.slice(1)+' in progress','Review the full '+unit+' before deciding whether to increase load.');
  if(!count||coverage!==count||unavailable||missingLoad||![ctl,atl,prevCtl,prevAtl].every(valid))
   return reply('Insufficient data','Check for missing loads, calendar access and fitness and fatigue readings for both periods.');
  if(/(?:^| · )(recovery|taper|transition)\b/i.test(phase))
   return reply('Respect the lighter block','Follow the planned reduction in training. Review how you feel before adding intensity.');
  if(ctl-atl<=-30||fatigue>=4)
   return reply('Prioritise recovery',fatigue>=4?'Your latest fatigue check-in is high. Reassess after some easy time.':'Fatigue is at least 30 points above fitness. Reassess after some easy time.');
  if(count<2)return reply('Insufficient data','One activity is too little evidence to recommend an increase.');
  if(finalDay)return reply('Maintain load','Provisional review. Recheck once all of today’s activities have synced.');
  if(ctl>0&&ctl>=prevCtl&&atl<=prevAtl&&ctl>=atl)
   return reply('Consider a small increase','Fitness is stable or improving and fatigue has eased or held steady. Increase only if you feel recovered.');
  return reply('Maintain load',atl>prevAtl?'Fatigue has risen. Check recovery before adding more work.':'Keep the next '+unit+' steady and check how you feel before increasing load.');
 }
 const effortSteps=run=>run?[400,1000,1609,3000,5000,10000]:[1,5,30,60,300,1200,3600];
 // End dates are exclusive. A season can start partway through a calendar week.
 function effortWindows(start,last,days){
  return {
   prior:{from:start-comparisonDays(days)*dayMs,to:start},
   last,
   ytd:{from:Date.UTC(new Date(start).getUTCFullYear(),0,1),to:start}
  };
 }
 function efforts(payload,rows,start,run){
  const lookup=new Map(rows.map(r=>[r.id,r]));
  const steps=effortSteps(run);
  const axis=(run?payload?.distances:payload?.secs)||steps;
  const result=steps.map(at=>({at}));
  for(const c of (Array.isArray(payload)?payload:payload?.curves||[])){
   const r=lookup.get(String(c.id));
   if(!r||(run?r.ignorePace:r.ignorePower))continue;
   const period=start!=null&&r.day>=start?'current':'prior';
   const vals=run?c.times||c.secs||c.values:c.watts;
   result.forEach(p=>{
    const value=vals?.[axis.findIndex(n=>Math.abs(n-p.at)<.5)];
    if(!valid(value)||value<=0)return;
    if(!p[period]||(run?value<p[period].value:value>p[period].value))p[period]={value,r};
   });
  }
  return result;
 }
 return {periodBounds,periodCalendar,mondays,comparisonPeriod,comparisonDays,zones,mean,annotation,calendar,endurance,steadyHour,advice,effortSteps,effortWindows,efforts};
})();
if(typeof module!=='undefined')module.exports=ReviewData;
