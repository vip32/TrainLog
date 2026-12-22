"use strict";

// Keep the REST payload separate from the dashboard's SI-unit ride summaries.
const Intervals = (() => {
 const cycling=new Set(['Ride','VirtualRide','GravelRide','MountainBikeRide','TrackRide','Cyclocross']);
 const running=new Set(['Run','TrailRun','VirtualRun']);
 const sportOf=type=>cycling.has(type)?'cycling':running.has(type)?'running':null;
 const fields={
  distance_m:'distance', moving_time_s:'moving_time', elapsed_time_s:'elapsed_time',
  elevation_gain_m:'total_elevation_gain', training_load_intervals:'icu_training_load',
  average_power_w:'icu_average_watts', weighted_avg_power_w:'icu_weighted_avg_watts',
  average_hr_bpm:'average_heartrate', max_hr_bpm:'max_heartrate', average_cadence:'average_cadence',
  average_temp_c:'average_temp', weather_temp_c:'average_weather_temp',
  average_speed_mps:'average_speed', power_load:'power_load', hr_load:'hr_load'
 };
 const select=['id','start_date_local','type','name','device_name','trainer','skyline_chart_bytes',...Object.values(fields)];
 const reviewFields=['icu_zone_times','icu_hr_zone_times','pace_zone_times','decoupling','paired_event_id',
  'icu_ignore_power','icu_ignore_hr','ignore_pace','ignore_velocity'];
 // The activity summary includes a base64-encoded SkylineChart protobuf.
 // Fields 2–4 are repeated uint32 values (packed or unpacked).
 function skyline(encoded){
  if(typeof encoded!=='string'||!encoded||encoded.length>524288)return null;
  try{
   const bytes=atob(encoded),widths=[],intensities=[],zones=[];
   let pos=0,type=0,numZones=0;
   function uint(end=bytes.length){
    let value=0;
    for(let shift=0;shift<=28&&pos<end;shift+=7){
     const byte=bytes.charCodeAt(pos++);
     value+=(byte&127)*2**shift;
     if(byte<128&&value<=0xffffffff)return value;
    }
    throw Error('Invalid chart integer');
   }
   const fields={2:widths,3:intensities,4:zones};
   while(pos<bytes.length){
    const tag=uint(),field=tag>>>3,wire=tag&7,values=fields[field];
    if(wire===0){
     const n=uint();
     if(field===1)numZones=n;
     else if(field===5)type=n;
     else if(values)values.push(n);
    }else if(wire===2){
     const size=uint(),end=pos+size;
     if(end>bytes.length)return null;
     if(values)while(pos<end)values.push(uint(end));
     else pos=end;
    }else return null;
   }
   if(!widths.length||widths.length!==intensities.length||widths.length!==zones.length)return null;
   const blocks=[];
   let total=0,peak=0;
   for(let i=0;i<widths.length;i++){
    if(!widths[i])continue;
    total+=widths[i];
    peak=Math.max(peak,intensities[i]);
    blocks.push({end:total,intensity:intensities[i],zone:zones[i]});
   }
   return total?{blocks,total,peak,type,numZones}:null;
  }catch{
   // An unreadable chart must not prevent the rest of the ride from loading.
   return null;
  }
 }
 function normalize(a){
  const ride={
   id:String(a.id), start_time_local:a.start_date_local, type:a.type, sport:sportOf(a.type),
   name:typeof a.name==='string'?a.name:'', device_name:typeof a.device_name==='string'?a.device_name:'',
   trainer:a.trainer===true,skyline:skyline(a.skyline_chart_bytes),
   ignorePower:!!a.icu_ignore_power,ignoreHR:!!a.icu_ignore_hr,ignorePace:!!(a.ignore_pace||a.ignore_velocity),
   power:a.icu_ignore_power?null:a.icu_zone_times,hr:a.icu_ignore_hr?null:a.icu_hr_zone_times,
   pace:a.ignore_pace||a.ignore_velocity?null:a.pace_zone_times,
   drift:Number.isFinite(a.decoupling)?a.decoupling:null,paired:a.paired_event_id
  };
  for(const [key,source] of Object.entries(fields)){
   ride[key]=Number.isFinite(a[source])?a[source]:null;
  }
  if(ride.moving_time_s>86400 || (ride.elapsed_time_s>0 && ride.moving_time_s>ride.elapsed_time_s+5)){
   ride.durationFlag=true;
   ride.moving_time_s=null;
  }
  return ride;
 }
 function localTime(now){
  return new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,19);
 }
 async function request(resource,params,key,signal,activityId,write){
  if(!key||!/^[!-~]+$/.test(key))throw Error('Check the API key for spaces or invalid characters.');
  if(signal.aborted)throw Error('Request cancelled.');
  if(write&&!navigator.onLine)throw Error('Reconnect to save calendar changes.');
  await TrainingSync.pace(signal);
  const url=new URL('https://intervals.icu/api/v1/'+(activityId?'activity/'+encodeURIComponent(activityId)+'/':'athlete/0/')+resource);
  url.search=new URLSearchParams(params);
  const controller=new AbortController();
  const cancel=()=>controller.abort();
  signal.addEventListener('abort',cancel,{once:true});
  const timer=setTimeout(cancel,40000);
  let rows;
  try{
   const response=await fetch(url,{
    method:write?.method||'GET',body:write?JSON.stringify(write.body):undefined,
    headers:{Accept:'application/json',Authorization:'Basic '+btoa('API_KEY:'+key),...(write?{'Content-Type':'application/json'}:{})},
    mode:'cors',credentials:'omit',cache:'no-store',redirect:'error',
    referrerPolicy:'no-referrer',signal:controller.signal
   });
   if(write&&response.status===403)throw Error('Calendar write access was denied. Check permissions in Profile.');
   if(response.status===401||response.status===403)throw Object.assign(Error('The service rejected the key or denied access. Check your API key in Profile.'),{status:response.status});
   if(write&&[400,409,422].includes(response.status))throw Error('The calendar rejected this change. Check for duplicate entries or invalid dates.');
   if(response.status===429)throw Error('Too many requests. Wait a few minutes before retrying.');
   if(!response.ok)throw Object.assign(Error('Request failed with HTTP '+response.status+'. Try again later.'),{status:response.status});
   rows=write?.method==='DELETE'?null:await response.json();
  }catch(error){
   if(controller.signal.aborted)throw Error('The request was cancelled or timed out.');
   if(error instanceof TypeError)throw Error('Cannot load training data. Check your connection and browser permissions.');
   if(error instanceof SyntaxError)throw Error('The server response could not be read.');
   throw error;
  }finally{
   clearTimeout(timer);
   signal.removeEventListener('abort',cancel);
  }
  return rows;
 }
 async function list(resource,params,key,signal){
  const rows=await request(resource,params,key,signal);
  if(!Array.isArray(rows))throw Error('Unexpected data format.');
  return rows;
 }
 function activityRange(oldest,newest,key,signal,seed,history){
  return TrainingSync.range('activities',oldest,newest,key,signal,(from,to)=>
   list('activities',{oldest:from,newest:to+'T23:59:59',fields:[...select,...reviewFields].join(',')},key,signal),seed,history);
 }
 async function reviewCalendar(oldest,newest,key,signal,planning=false,live=false,bulk=false){
  const fields='id,category,type,name,description,start_date_local,end_date_local,for_week,load_target,time_target,distance_target,icu_training_load,moving_time,distance,updated,athlete_cannot_edit,structure_read_only';
  const params={oldest,newest,fields,...(planning?{category:'NOTE,PLAN,TARGET'}:{})};
  const selectEvents=rows=>rows.filter(e=>{
   const start=e.start_date_local?.slice(0,10),end=e.end_date_local?.slice(0,10)||start;
   return start<=newest&&end>=oldest&&(!planning||params.category.split(',').includes(e.category));
  });
  const archive={key:'history',from:oldest,to:newest,select:selectEvents};
  const rows=await TrainingSync.snapshot('calendar',bulk?archive.key:JSON.stringify(params),key,signal,
   ()=>list('events',params,key,signal),bulk?{coverage:{from:oldest,to:newest},live}:{live,archive});
  return rows.filter(e=>e?.start_date_local&&PlanDraft.dateOK(PlanDraft.startOf(e))&&(!e.type||sportOf(e.type)||e.type==='Other')).map(e=>{
   const marker=e.category==='NOTE'&&/^TrainLog sport: (cycling|running)\s*$/mi.exec(e.description||'');
   return {...e,sport:marker?marker[1].toLowerCase():sportOf(e.type)};
  });
 }
 async function writePlanEvent(change,key,signal){
  const {id,body}=change,creating=id==null;
  const expected=change.category;
  if(!['NOTE','TARGET'].includes(expected)||!creating&&!/^[1-9]\d*$/.test(String(id)))throw Error('Invalid calendar entry.');
  const result=await request(creating?'events':'events/'+id,creating?{upsertOnUid:false}:{},key,signal,null,
    {method:creating?'POST':'PUT',body});
  if(TrainingSync.owner(key))await TrainingSync.clear(['calendar']);
  const eventId=result?.id;
  if(!/^[1-9]\d*$/.test(String(eventId))||(!creating&&String(eventId)!==String(id)))throw Error('The saved entry could not be identified.');
  const stored=await request('events/'+eventId,{},key,signal);
  if(stored?.category!==expected||!PlanDraft.matches({...change,id:eventId},stored))throw Error('The stored values could not be verified.');
  return stored;
 }
 const wellnessFields='id,ctl,atl,restingHR,hrv,sleepSecs,fatigue';
 async function importWellness(first,last,key,signal){
  const rows=await list('wellness',{oldest:'1900-01-01',newest:last,fields:wellnessFields},key,signal);
  for(const row of rows)if(PlanDraft.dateOK(row?.id)&&row.id>='1900-01-01'&&row.id<first)first=row.id;
  await TrainingSync.range('wellness',first,last,key,signal,null,rows);
 }
 async function recovery(oldest,newest,key,signal){
  const result=await TrainingSync.range('wellness',oldest,newest,key,signal,(from,to)=>
   list('wellness',{oldest:from,newest:to,fields:wellnessFields},key,signal));
  return result.rows;
 }
 async function benchmark(id,key,signal,live=false){
  if(!/^[a-zA-Z0-9_-]+$/.test(id))throw Error('Invalid activity identifier.');
  return TrainingSync.snapshot('details','streams/'+id,key,signal,async()=>{
   const rows=await request('streams',{types:'time,watts,heartrate',includeDefaults:false},key,signal,id);
   if(!Array.isArray(rows))throw Error('Unexpected stream format.');
   return rows;
  },{ttl:86400000,live});
 }
 function efforts(oldest,newest,run,steps,key,signal,bulk=false){
  // Provider sport groups can split virtual, gravel or trail sessions.
  // Join by the dashboard's activity IDs after fetching the range.
  const args=run?{distances:steps.join(','),gap:false}:{secs:steps.join(',')};
  const params={oldest,newest:newest+'T23:59:59',...args};
  // The analysis joins curves with activity IDs from the selected dates.
  const archive={key:'efforts/all/'+JSON.stringify(args),from:oldest,to:newest,select:rows=>rows};
  return TrainingSync.snapshot('details',bulk?archive.key:'efforts/'+JSON.stringify(params),key,signal,async()=>{
   const result=await request(run?'activity-pace-curves':'activity-power-curves',params,key,signal);
   if(!Array.isArray(result)&&!Array.isArray(result?.curves))throw Error('Unexpected effort data.');
   return result;
  },{ttl:86400000,...(bulk?{coverage:{from:oldest,to:newest},live:true}:{archive})});
 }
 const indexFields=['id','type','start_date_local','icu_ignore_power','ignore_pace','ignore_velocity'];
 async function importIndex(newest,key,signal){
  const params={oldest:'1900-01-01',newest:newest+'T23:59:59',fields:indexFields.join(',')};
  const rows=await list('activities',params,key,signal);
  const items=new Map();
  for(const a of rows){
   const date=a.start_date_local?.slice(0,10);
   if(a.id&&PlanDraft.dateOK(date)&&date>=params.oldest&&date<=newest)items.set(String(a.id),{date,sport:sportOf(a.type)});
  }
  const save=()=>TrainingSync.snapshot('details','summary/'+JSON.stringify(params),key,signal,()=>rows,{live:true});
  return {items,save};
 }
 async function allTimeEfforts(newest,sport,steps,key,signal){
  // Match TrainLog's sport groups without downloading years of charts and activity details.
  const days=await fitnessActivities('1900-01-01',newest,key,signal,indexFields);
  const rows=[...days.values()].flat().filter(r=>r.sport===sport);
  if(!rows.length)return {rows,curves:[]};
  const oldest=rows.reduce((date,r)=>r.start_time_local.slice(0,10)<date?r.start_time_local.slice(0,10):date,newest);
  const curves=await efforts(oldest,newest,sport==='running',steps,key,signal);
  if(!Array.isArray(curves)&&!Array.isArray(curves?.curves))throw Error('Unexpected effort data.');
  return {rows,curves};
 }
 async function fitness(oldest,newest,key,signal){
  const rows=await recovery(oldest,newest,key,signal);
  const byDay=new Map();
  for(const row of rows){
   if(typeof row?.id!=='string'||row.id<oldest||row.id>newest)continue;
   const ctl=Number.isFinite(row.ctl)?row.ctl:null;
   const atl=Number.isFinite(row.atl)?row.atl:null;
   byDay.set(row.id,{ctl,atl,form:ctl==null||atl==null?null:ctl-atl});
  }
  return byDay;
 }
 // Include the same detail fields as the activity list, across all sports.
 async function fitnessActivities(oldest,newest,key,signal,fields=select){
  const params={oldest,newest:newest+'T23:59:59',fields:fields.join(',')};
  const rows=oldest!=='1900-01-01'?(await activityRange(oldest,newest,key,signal)).rows:
   await TrainingSync.snapshot('details','summary/'+JSON.stringify(params),key,signal,()=>list('activities',params,key,signal),{ttl:86400000});
  const byDay=new Map(),ids=new Set();
  for(const a of rows){
   if(!a?.id||!a.type||typeof a.start_date_local!=='string'||ids.has(String(a.id)))continue;
   const day=a.start_date_local.slice(0,10);
   if(day<oldest||day>newest||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(a.start_date_local))continue;
   ids.add(String(a.id));
   const activity=normalize(a);
   if(!byDay.has(day))byDay.set(day,[]);
   byDay.get(day).push(activity);
  }
  for(const items of byDay.values())items.sort((a,b)=>a.start_time_local.localeCompare(b.start_time_local));
  return byDay;
 }
 async function activitiesChanged(oldest,newest,previous,key,signal,allSports=false){
  const result=await activityRange(oldest,newest,key,signal);
  const known=new Map(previous.map(a=>[a.id,a])),seen=new Set();
  for(const a of result.rows){
   if(!a?.id||!a.type||!a.start_date_local||(!allSports&&!sportOf(a.type)))continue;
   const item=normalize(a),old=known.get(item.id);
   seen.add(item.id);
   if(!old||Object.keys(item).some(k=>JSON.stringify(old[k])!==JSON.stringify(item[k])))return true;
  }
  return seen.size!==known.size;
 }
 async function seasonStarts(key,signal,live=false){
  const events=await TrainingSync.snapshot('markers','seasons',key,signal,()=>
   list('events',{category:'SEASON_START',oldest:'1900-01-01',newest:'2100-12-31'},key,signal),{live});
  return SeasonBook.build(events);
 }
 async function saveSeason(before,draft,key,signal){
  const fresh=await seasonStarts(key,signal,true);
  if(SeasonBook.signature(fresh)!==SeasonBook.signature(before))throw Error('Seasons changed after preview. Refresh and review again.');
  const {id,body,remove}=SeasonBook.change(fresh,draft);
  const path='events'+(id?'/'+id:'');
  const result=await request(path,id?{}:{upsertOnUid:false},key,signal,null,{method:remove?'DELETE':id?'PUT':'POST',body});
  const savedId=id||result?.id;
  if(!Number.isSafeInteger(Number(savedId))||Number(savedId)<=0)throw Error('Missing season identifier. Refresh to check the calendar.');
  if(TrainingSync.owner(key))await TrainingSync.clear(['calendar','markers']);
  const after=await seasonStarts(key,signal,true);
  const stored=after.find(s=>s.id===String(savedId));
  if(remove?!!stored:!stored||!PlanDraft.matches({id:savedId,body},stored.event))
   throw Error('Could not verify the saved season. Refresh to check the calendar.');
  return after;
 }
 async function season(year,key,signal,range,verify=false){
  const asOf=localTime(new Date());
  const first=range?.start||year+'-01-01',end=range?.end||(range?'2100-12-31':year+'-12-31');
  const last=end<asOf.slice(0,10)?end:asOf.slice(0,10);
  const {rows,at}=verify?{rows:await list('activities',{oldest:first,newest:last+'T23:59:59',fields:[...select,...reviewFields].join(',')},key,signal),at:Date.now()}:
   await activityRange(first,last,key,signal);
  const activities=[],ids=new Set();
  let unavailable=0;
  for(const a of rows){
   if(!a?.type){unavailable++;continue}
   if(!sportOf(a.type))continue;
   if(!a.id||typeof a.start_date_local!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(a.start_date_local)){
    unavailable++;continue;
   }
   if(a.start_date_local.slice(0,10)<first||a.start_date_local.slice(0,10)>last||ids.has(String(a.id)))continue;
   ids.add(String(a.id));
   activities.push(normalize(a));
  }
  activities.sort((a,b)=>a.start_time_local.localeCompare(b.start_time_local));
  const result={year,asOf:localTime(new Date(at)),activities,unavailable,start:Date.parse(first),end:Date.parse(end),range};
  if(verify)result.seed=currentSignal=>activityRange(first,last,key,currentSignal,rows);
  return result;
 }
 async function history(oldest,newest,key,signal){
  const grouped=await fitnessActivities(oldest,newest,key,signal,[...select,...reviewFields]);
  return [...grouped.values()].flat();
 }
 return {importIndex,importWellness,activityRange,season,activitiesChanged,seasonStarts,saveSeason,fitness,fitnessActivities,reviewCalendar,recovery,efforts,allTimeEfforts,history,benchmark,writePlanEvent};
})();
