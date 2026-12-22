"use strict";
// A draft contains user intent only. It never supplies a URL, method or event payload.
// Both preview and preflight rebuild all writes from the same pure rules.
const PlanDraft=(()=>{
 const R=typeof module==='undefined'?ReviewData:require('./analysis.js');
 const DAY=86400000;
 const types={cycling:'Ride',running:'Run'};
 const keys=['time','load','distance'];
 const iso=t=>new Date(t).toISOString().slice(0,10);
 const add=(date,days)=>iso(Date.parse(date)+days*DAY);
 const monday=date=>add(date,-((new Date(date).getUTCDay()+6)%7));
 const stamp=date=>date+'T00:00:00';
 const startOf=e=>e.start_date_local?.slice(0,10);
 const eventEnd=e=>{
  const start=startOf(e),until=e.end_date_local?.slice(0,10);
  return until>start?add(until,-1):e.for_week?add(start,6):start;
 };
 const same=(id,e)=>id!=null&&String(id)===String(e?.id);
 const values=e=>Object.fromEntries(keys.map(k=>[k,e?.[k+'_target']||0]));
 const weekly=(events,start,sport)=>events.filter(e=>e.category==='TARGET'&&e.sport===sport&&monday(startOf(e))===start);
 const zoneNotes=(events,start,sport)=>events.filter(e=>e.category==='NOTE'&&e.sport===sport&&startOf(e)===start&&/^TrainLog week: Z1-Z2$/mi.test(e.description||''));
 function phase(e){
  if(e.category!=='NOTE'&&e.category!=='PLAN')return null;
  const {phase:name,easy}=R.annotation(e);
  if(!name)return null;
  const v={};
  for(const [k,unit] of [['time','seconds'],['load','load'],['distance','metres']]){
   const n=Number(e.description?.match(new RegExp('^Weekly '+unit+': (\\d+(?:\\.\\d+)?)\\s*$','im'))?.[1]);
   if(n>0)v[k]=n;
  }
  return {name,easy,values:v,start:startOf(e),end:eventEnd(e),event:e};
 }
 function phases(events,sport){
  return events.filter(e=>!e.sport||e.sport===sport).map(phase).filter(Boolean).sort((a,b)=>a.start.localeCompare(b.start));
 }
 function check(ok,msg){if(!ok)throw Error(msg)}
 function dateOK(date){
  return typeof date==='string'&&/^\d{4}-\d\d-\d\d$/.test(date)&&Number.isFinite(Date.parse(date))&&iso(Date.parse(date))===date;
 }
 const canEdit=e=>Number.isSafeInteger(Number(e.id))&&Number(e.id)>0&&!e.athlete_cannot_edit&&!e.structure_read_only;
 function description(e,lines){
  const keep=String(e?.description||'').split(/\r?\n/).filter(s=>!/^(\s*(?:training )?phase\s*[:=]|TrainLog (?:sport|week):|Weekly (?:seconds|load|metres): \d+|\s*(?:HR|power|pace)\s+Z1\s*[-–+]\s*Z2\s*[:=]\s*\d{1,3}\s*%\s*$)/i.test(s));
  return [...lines,keep.join('\n').trim()].filter(Boolean).join('\n');
 }
 function preview(draft,events){
  const {kind,sport,start,end,id,values:v={},easy={},weeks=1}=draft;
  check(Object.hasOwn(types,sport)&&['phase','week','period'].includes(kind),'Unknown plan type or sport.');
  check(dateOK(start),'Select a valid start date.');
  for(const k of keys)if(v[k]!=null)check(Number.isFinite(v[k])&&v[k]>=0&&v[k]<=(k==='time'?(kind==='period'?5:1)*604800:k==='load'?2147483647:1e9)&&(k==='distance'||Number.isInteger(v[k])),'Invalid '+k+' target.');
  const hasGoals=keys.some(k=>v[k]>0),changes=[],skipped=[];
  const zoneLines=[];
  for(const sensor of ['hr',sport==='cycling'?'power':'pace']){
   const n=easy[sensor];
   if(n==null)continue;
   check(Number.isInteger(n)&&n>=1&&n<=100,'Zone targets must be whole percentages from 1 to 100.');
   zoneLines.push((sensor==='hr'?'HR':sensor==='power'?'Power':'Pace')+' Z1-Z2: '+n+'%');
  }
  const scope='TrainLog sport: '+sport;
  function queue(old,body,label){
   if(old){
    check(canEdit(old),'This entry is locked. Edit it in the source calendar.');
    if(matches({id:old.id,body},old))return;
   }
   const identity=old?.category==='TARGET'?{type:old.type,start_date_local:old.start_date_local}:null;
   changes.push({id:old?.id??null,category:old?.category||body.category,label,body,identity,before:old?signature(old):null});
  }
  function writeWeek(date,primary,values=v){
   const existing=weekly(events,date,sport);
   const notes=zoneNotes(events,date,sport);
   if(!primary&&(existing.length||kind==='week'&&notes.length)){
    skipped.push(date);
    return;
   }
   const old=existing[0];
   if(primary)check(existing.length<=1&&(id==null?!old:same(id,old)),'This week already has a target or has changed. Refresh and edit the existing entry.');
   if(hasGoals){
    const body=old?{}:{category:'TARGET',type:types[sport],name:'Weekly',start_date_local:stamp(date)};
    for(const k of keys)body[k+'_target']=values[k]||0;
    queue(old,body,'Weekly targets');
   }
   if(kind!=='week')return;
   check(notes.length<=1,'More than one zone note for '+date+'. Resolve this in your calendar first.');
   if(zoneLines.length||notes.length){
    const body={category:'NOTE',name:'Easy time · '+(sport==='cycling'?'Cycling':'Running'),
     start_date_local:stamp(date),end_date_local:stamp(add(date,7)),
     description:description(notes[0],[scope,'TrainLog week: Z1-Z2',...zoneLines])};
    queue(notes[0],body,zoneLines.length?'Weekly zone goals':'Use phase zone goals');
   }
  }
  if(kind==='period'){
   check(dateOK(end)&&end>=start&&end<add(start,31),'Choose a period up to 31 days.');
   const dates=R.mondays(Date.parse(start),Date.parse(end)).map(iso);
   check(dates.length&&hasGoals,'Enter a time, load or distance target for a period with at least one Monday.');
   check(!zoneLines.length&&id==null,'Use individual weeks for zone goals and edits.');
   check(!dates.some(date=>weekly(events,date,sport).length),'This period already has targets. Edit the individual weeks instead.');
   dates.forEach((date,i)=>{
    const part={};
    for(const k of keys){
     const step=k==='time'?60:1,total=(v[k]||0)/step;
     check(Number.isInteger(total)&&(!total||total>=dates.length),'Choose enough whole minutes, load points or metres for each week.');
     part[k]=step*(Math.round(total*(i+1)/dates.length)-Math.round(total*i/dates.length));
    }
    check(part.time<=604800,'Weekly time cannot exceed 168 hours.');
    writeWeek(date,false,part);
   });
  }else if(kind==='week'){
   check(monday(start)===start,'Select a Monday.');
   check(Number.isInteger(weeks)&&weeks>=1&&weeks<=52,'Choose 1 to 52 weeks.');
   check(hasGoals||zoneLines.length||zoneNotes(events,start,sport).length,'Enter a weekly target or a zone percentage.');
   check(id==null||hasGoals,'Keep at least one time, load or distance target for an existing week.');
   for(let i=0;i<weeks;i++)writeWeek(add(start,7*i),i===0&&!draft.copy);
  }else{
   check(dateOK(end)&&end>=start&&end<add(start,366),'Choose an end date within one year of the start.');
   check(typeof draft.name==='string'&&/^[^\r\n]{1,60}$/.test(draft.name.trim()),'Enter a phase name (1–60 characters).');
   const name=draft.name.trim(),blocks=phases(events,sport);
   const old=blocks.find(b=>same(id,b.event))?.event;
   if(id!=null)check(old?.category==='NOTE'&&old.sport===sport,'This phase is shared, linked to a plan or has changed. Refresh the calendar.');
   check(!blocks.some(b=>!same(id,b.event)&&b.start<=end&&b.end>=start),'These dates overlap another phase. Adjust the dates or edit the existing phase.');
   const defaults=[['time','seconds'],['load','load'],['distance','metres']].filter(([k])=>v[k]>0).map(([k,unit])=>'Weekly '+unit+': '+v[k]);
   const body={category:'NOTE',name,start_date_local:stamp(start),end_date_local:stamp(add(end,1)),
    description:description(old,[scope,'Phase: '+name,...zoneLines,...defaults])};
   queue(old,body,'Training phase');
   if(draft.apply&&hasGoals){
    for(let date=monday(start)===start?start:add(monday(start),7);date<=end;date=add(date,7))writeWeek(date,false);
   }
  }
  return {changes,skipped};
 }
 function signature(e){
  return JSON.stringify([e.id,e.updated,e.category,e.type,e.name,e.description,e.start_date_local,e.end_date_local,
   e.load_target,e.time_target,e.distance_target,e.athlete_cannot_edit,e.structure_read_only]);
 }
 function matches(change,e){
  if(!e||change.id!=null&&!same(change.id,e))return false;
  return Object.entries({...change.identity,...change.body}).every(([k,v])=>{
   if(k.endsWith('_date_local'))return e[k]?.slice(0,19)===v.slice(0,19);
   if(k.endsWith('_target'))return Math.abs((e[k]??0)-v)<(k==='distance_target'?.51:.001);
   if(k==='description')return String(e[k]||'').replace(/\r\n/g,'\n').trim()===v.trim();
   return e[k]===v;
  });
 }
 return {preview,phase,phases,zoneNotes,weekly,values,canEdit,matches,signature,add,monday,dateOK,startOf};
})();
if(typeof module!=='undefined')module.exports=PlanDraft;
