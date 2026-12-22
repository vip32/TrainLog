'use strict';
// A device-local replica of successful reads. No credentials or pending writes.
const TrainingSync=(()=>{
 const day=86400000,stores=['activities','wellness','calendar','details','markers'];
 const iso=t=>new Date(t).toISOString().slice(0,10);
 let opening,forceSince=0,reconnected=0,stamp;
 const imports=new WeakMap();
 const sizes=new Map(),encoder=new TextEncoder();
 const length=(key,value)=>encoder.encode(key).length+encoder.encode(JSON.stringify(value)).length;
 async function pace(signal){
  if(!imports.has(signal))return;
  const wait=imports.get(signal)+350-performance.now();
  if(wait>0)await new Promise(resolve=>setTimeout(resolve,wait));
  if(signal.aborted||!navigator.onLine)throw Error('Sync paused.');
  imports.set(signal,performance.now());
 }
 // Count the active account's stored keys and values, excluding the app and browser caches.
 async function usage(key,active){
  const id=owner(key);
  if(!id)throw Error('Disconnected');
  const ids=new Set();
  let total=0,wellness=0,streams=0;
  for(const name of stores){
   if(name==='details'){
    // Large sensor arrays need measuring only once per tab. New writes update their sizes.
    const keys=await transaction([name],'readonly',store=>store(name).getAllKeys(IDBKeyRange.bound(id+'/',id+'/\uffff')));
    for(const k of keys){
     if(!active()||owner(key)!==id)return;
     const stream=k.startsWith(id+'/streams/');
     if(stream&&sizes.has(k)){total+=sizes.get(k);streams++;continue}
     const record=await transaction([name],'readonly',store=>store(name).get(k));
     if(!record)continue;
     const n=length(k,record);
     total+=n;
     if(stream){sizes.set(k,n);streams++}
    }
    continue;
   }
   let after=id+'/';
   for(;;){
    if(!active()||owner(key)!==id)return;
    const batch=400;
    const records=await transaction([name],'readonly',store=>store(name).getAll(IDBKeyRange.bound(after,id+'/\uffff',true),batch));
    for(const record of records){
     after=id+'/'+record.key;
     total+=length(after,record);
     if(name==='activities')for(const a of record.rows)if(a?.id)ids.add(a.id);
     if(name==='wellness'&&record.rows.length)wellness++;
    }
    if(records.length<batch)break;
   }
  }
  return {bytes:total,activities:ids.size,wellness,streams};
 }
 function owner(key){
  try{
   if(key&&key===apiKey&&settings.syncId&&localStorage.getItem(keySlot)===key&&
    JSON.parse(localStorage.getItem(settingsSlot)||'{}').syncId===settings.syncId)return settings.syncId;
  }catch{}
  return '';
 }
 function open(){
  if(!opening)opening=new Promise((resolve,reject)=>{
   const req=indexedDB.open('trainlog-sync',2);
   req.onupgradeneeded=()=>{for(const name of stores)if(!req.result.objectStoreNames.contains(name))req.result.createObjectStore(name)};
   req.onsuccess=()=>{
    const db=req.result;
    db.onversionchange=()=>{db.close();opening=null};
    resolve(db);
   };
   req.onerror=()=>reject(req.error);
  }).catch(err=>{opening=null;throw err});
  return opening;
 }
 function warn(){
  document.querySelector('#syncWarning').hidden=false;
 }
 async function transaction(names,mode,run){
  const db=await open();
  return new Promise((resolve,reject)=>{
   const tx=db.transaction(names,mode);
   tx.onabort=()=>reject(tx.error);
   const request=run(name=>tx.objectStore(name));
   tx.oncomplete=()=>resolve(request?.result);
  });
 }
 async function clear(names=stores){
  try{
   await transaction(names,'readwrite',store=>{for(const n of names)store(n).clear()});
   if(names.includes('details'))sizes.clear();
   document.querySelector('#syncWarning').hidden=true;
   return true;
  }catch{warn();return false}
 }
 async function read(name,range){
  try{return await transaction([name],'readonly',store=>store(name).getAll(range))||[]}
  catch{warn();return []}
 }
 async function commit(name,entries,id,key,signal,invalidate=false){
  try{
   await transaction(invalidate?[name,'details']:[name],'readwrite',store=>{
    if(signal.aborted||id!==owner(key))return;
    if(invalidate){
     const details=store('details');
     // Keep unrelated streams across activity updates. Curves and indexes depend on the whole range.
     for(const prefix of ['efforts/','summary/']){
      const base=id+'/'+prefix;
      details.delete(IDBKeyRange.bound(base,base+'\uffff'));
     }
     for(const activity of invalidate){
      const k=id+'/streams/'+activity;
      details.delete(k);sizes.delete(k);
     }
    }
    const target=store(name);
    for(const entry of entries){
     const k=id+'/'+entry.key,value={...entry,stamp};
     target.put(value,k);
     if(name==='details'&&entry.key.startsWith('streams/'))sizes.set(k,length(k,value));
    }
   });
  }catch{
   warn();
   if(imports.has(signal))throw Error('Could not save this batch. Check available browser storage.');
  }
 }
 function valid(record,ttl){
  return record&&(record.at>forceSince||record.stamp===stamp)&&Date.now()-record.at<ttl;
 }
 function interval(){return (refreshMinutes()||5)*60000}
 function missing(){return Error('This data isn’t saved on this device. Reconnect to load it.')}
 // Exact queries for calendar projections, selected effort curves and activity streams.
 async function snapshot(name,query,key,signal,fetchRows,{live=false,ttl=interval(),coverage,archive}={}){
  const id=owner(key);
  if(!id)return fetchRows();
  const streamPass=typeof live==='string'?live:undefined;
  if(streamPass){
   const [record]=await read(name,id+'/'+query);
   if(record?.streamPass===streamPass)return;
  }
  if(!live&&imports.has(signal)&&name==='details'&&query.startsWith('streams/')){
   // A resumed import needs only existence, never the full sample arrays.
   const found=await transaction([name],'readonly',store=>store(name).getKey(id+'/'+query));
   if(found)return;
  }
  if(!live){
   const usable=r=>r&&(!navigator.onLine||(valid(r,ttl)&&(name==='details'||r.at>=reconnected)));
   if(archive){
    const [all]=await read(name,id+'/'+archive.key);
    if(usable(all)&&all.coverage?.from<=archive.from&&all.coverage.to>=archive.to)return archive.select(all.rows);
   }
   const [record]=await read(name,id+'/'+query);
   if(usable(record)&&(!coverage||record.coverage?.from<=coverage.from&&record.coverage.to>=coverage.to))return record.rows;
  }
  if(!navigator.onLine)throw missing();
  const rows=await fetchRows();
  await commit(name,[{key:query,at:Date.now(),rows,coverage,streamPass}],id,key,signal);
  return rows;
 }
 // Compare values independently of JSON field order or the order of rides on a day.
 function equal(a,b){
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
  const keys=Object.keys(a);
  return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&equal(a[k],b[k]));
 }
 function activityDiff(before,after){
  const byId=rows=>new Map(rows.filter(r=>r?.id).map(r=>[String(r.id),r]));
  const old=byId(before),fresh=byId(after),added=[],updated=[],removed=[];
  for(const [id,row] of fresh){
   if(!old.has(id))added.push(id);
   else if(!equal(old.get(id),row))updated.push(id);
  }
  for(const id of old.keys())if(!fresh.has(id))removed.push(id);
  return {added,updated,removed};
 }
 async function oldestYear(key){
  const id=owner(key);
  if(!id)throw Error('Connect your account first.');
  const first=await transaction(['activities'],'readonly',store=>store('activities').getKey(IDBKeyRange.bound(id+'/',id+'/\uffff')));
  return first?Number(first.slice(id.length+1,id.length+5)):yearNow;
 }
 // Empty days count as coverage. Only replace a span after a complete successful read.
 async function range(name,first,last,key,signal,fetchRows,seed,history){
  const id=owner(key);
  if(!id)return {rows:await fetchRows(first,last),at:Date.now()};
  const start=Date.parse(first),end=Date.parse(last);
  if(start>end)return {rows:[],at:Date.now()};
  const old=await read(name,IDBKeyRange.bound(id+'/'+first,id+'/'+last));
  const days=new Map(old.map(r=>[r.key,r]));
  let from,to,changes;
  const recent=localDay()-6*day;
  for(let t=start;t<=end;t+=day){
   const d=iso(t),entry=days.get(d);
   if(!seed&&!navigator.onLine&&!entry){
    // A season can still open the next morning, up to its last saved day.
    if(name==='activities'&&d>old.at(-1)?.key&&old[0]?.key===first)break;
    throw missing();
   }
   const ids=history?.expected.get(d);
   const mismatch=history&&entry&&(entry.rows.length!==(ids?.size||0)||entry.rows.some(a=>!ids?.has(String(a.id))));
   // A historical edit may keep both the original activity ID and date.
   const verify=history?.verify&&(ids?.size||entry?.rows.length);
   if(seed||verify||mismatch||!entry||(navigator.onLine&&(!valid(entry,t>=recent?interval():day)||(t>=recent&&entry.at<reconnected)))){
    from??=d;to=d;
   }
  }
  if(from){
   const rows=seed||await fetchRows(from,to);
   const updated=new Map(),at=Date.now();
   for(let t=Date.parse(from);t<=Date.parse(to);t+=day){
    const d=iso(t);
    updated.set(d,{key:d,at,rows:[]});
   }
   for(const row of rows){
    const date=name==='wellness'?row?.id:row?.start_date_local?.slice(0,10);
    updated.get(date||from)?.rows.push(row);
   }
   if(name==='activities'){
    const before=[...updated.keys()].flatMap(d=>days.get(d)?.rows||[]);
    const after=[...updated.values()].flatMap(record=>
     history||days.has(record.key)||Date.parse(record.key)>=recent?record.rows:[]);
    changes=activityDiff(before,after);
   }
   for(const [date,record] of updated)days.set(date,record);
   const changed=changes&&(changes.added.length||changes.updated.length||changes.removed.length);
   await commit(name,updated.values(),id,key,signal,changed?[...changes.updated,...changes.removed]:null);
  }
  const entries=[...days.values()];
  return {rows:entries.flatMap(r=>r.rows),at:Math.max(...entries.map(r=>r.at)),changes};
 }
 return {owner,range,snapshot,clear,usage,oldestYear,pace,requireStorage:signal=>imports.set(signal,-350),reconnect(){reconnected=Date.now()},force(){forceSince=Date.now();stamp=crypto.randomUUID()}};
})();
