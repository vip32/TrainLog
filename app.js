"use strict";
const $=s=>document.querySelector(s), view=$('#view'), modal=$('#dialog');
const icons={
 copy:'M9 9h11v11H9zM5 15H3V3h12v2',
 run:'M17 3.5a1.7 1.7 0 1 1-3.4 0 1.7 1.7 0 1 1 3.4 0ZM5 11l2-4 5-1 4 5h4M12 6l-3 7 6 3 1 6M9 13l-2 5H2',
 info:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 11v5m0-9v.25',
 fitness:'M3 17l6-6 4 4 8-10m-7 0h7v7',
 fatigue:'M12 3C10 8 5 10 5 15a7 7 0 0 0 14 0c0-4-2-7-4-8l-1 5z',
 form:'M2 12h5l3-8 4 16 3-8h5',
 zone:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0Zm-5 0a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z',
 sort:'m8 9 4-4 4 4M8 15l4 4 4-4',ascending:'m6 15 6-6 6 6',descending:'m6 9 6 6 6-6',
 person:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21v-2a6 6 0 0 1 6-5h4a6 6 0 0 1 6 5v2',
 key:'M21 7a5 5 0 1 1-9.8 1.5L3 17v4h4v-3h3v-3l3-3A5 5 0 1 1 21 7Z',
 settings:'M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Zm7 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Z',
 moon:'M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10Z',
 sun:'M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4',
 swap:'M3 8h17l-4-4M21 16H4l4 4',
 calendar:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M7 3v4m10-4v4M3 10h18M7 14h1m4 0h1m4 0h.1M7 17h1m4 0h1',
 refresh:'M20 5v6h-6M4 19v-6h6M5 9a8 8 0 0 1 15 2M4 13a8 8 0 0 0 15 2',
 down:'m6 9 6 6 6-6', prev:'m15 6-6 6 6 6', next:'m9 6 6 6-6 6',close:'M6 6l12 12M6 18 18 6',
 arrow:'M4 12h16M14 6l6 6-6 6',up:'M5 18 18 5M6 5h12v12',fall:'M5 6l13 13M6 19h12V7',
 distance:'M7 4a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5ZM17 15a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5ZM9.5 6.5H17a2.8 2.8 0 1 1 0 5.6H7a2.7 2.7 0 1 0 0 5.4h7.5',
 time:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 6v6l4 2',
 climb:'M1 20 10 4l5 9 3-5 5 12ZM6 12h3l2 3 2-3',
 load:'M14 2 4 14h7l-1 8 10-12h-7z',
 bike:'M5.5 13a4 4 0 1 0 .01 0M18.5 13a4 4 0 1 0 .01 0M5.5 17l4-8h6l-4 8-3-10H6m12.5 10-4-12H18',
 indoor:'M3 4h18v13H3zM12 17v4m-4 0h8M6 11h3l2-4 2 7 2-4h3',
 download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5'};
function ic(k,size=18,cls=''){return '<svg class="'+cls+'" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+icons[k]+'"/></svg>'}
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const labels={distance:'Distance',time:'Moving time',climb:'Elevation gain',load:'Training load',count:'Activities'};
const metrics=['distance','time','climb','load'],units={distance:'km',time:'h',climb:'m',load:'',count:''};
const tones={distance:['#007b5b','#def5eb'],time:['#3672ca','#e5f0ff'],climb:['#c96b20','#ffefde'],load:['#8056c7','#f1eafd']};
const palette={Gravel:'#0b8669',Virtual:'#ff9558',Indoor:'#d5a142',Road:'#608dd2',MTB:'#8860bb',Other:'#535c5b',Run:'#0b8669',Trail:'#8860bb'};
const fmt=(x,n=0)=>x==null?'—':x.toLocaleString('en-US',{minimumFractionDigits:n,maximumFractionDigits:n});
const pad=n=>String(n).padStart(2,'0');
const duration=(s,exact=false)=>s==null?'—':Math.floor(s/3600)+(exact?':':'h ')+pad(Math.floor(s/60)%60)+(exact?':'+pad(s%60):'m');
const dayMS=86400000,day=s=>Date.parse(s.slice(0,10)+'T00:00:00Z');
const weekdays=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const weekDays=[1,2,3,4,5,6,0];
const firstDay=()=>weekDays.includes(settings.weekStart)?settings.weekStart:1;
const weekStart=d=>d-((new Date(d).getUTCDay()-firstDay()+7)%7)*dayMS;
const weekRange=()=>weekdays[firstDay()]+' – '+weekdays[(firstDay()+6)%7];
function localDay(){
 const now=new Date();
 return Date.UTC(now.getFullYear(),now.getMonth(),now.getDate());
}
function weekAnchor(b){
 const today=localDay();
 if(today>=b.start&&today<=b.end)return today;
 // Keep the most recent activity in view when the first day of the week changes.
 if(b.rows.length)return b.rows[0].day;
 return b.start+Math.floor((b.end-b.start)/(2*dayMS))*dayMS;
}
const short=(d,long=false)=>new Date(d).toLocaleDateString('en-US',{timeZone:'UTC',month:long?'long':'short',day:'numeric'});
const rangeText=(b,long=false)=>b.start===b.end?short(b.start,long):short(b.start,long)+' – '+(new Date(b.end).getUTCMonth()===new Date(b.start).getUTCMonth()?new Date(b.end).getUTCDate():short(b.end,long));
const sum=(a,f)=>a.reduce((s,r)=>s+(f(r)??0),0);
const yearNow=new Date().getFullYear();
const years=Array.from({length:yearNow-HistorySync.firstYear()+1},(_,i)=>yearNow-i);
// Keep the original browser keys so existing profiles and credentials keep working.
const stateSlot='velolog-state',dashboardPages=['weekly','season','rides','fitness','insights','planning'];
const periodNames={weekly:'Weekly',biweekly:'Biweekly',monthly:'Monthly'};
const periodKeys=Object.keys(periodNames);
const reviewMode=()=>periodKeys.includes(settings.reviewPeriod)?settings.reviewPeriod:'weekly';
const periodUnit=(mode=reviewMode())=>({weekly:'week',biweekly:'period',monthly:'month'})[mode];
const periodTitle=(mode=reviewMode())=>periodNames[mode];
const currentLabel=()=>reviewMode()==='biweekly'?'These 2 weeks':'This '+periodUnit();
const lastLabel=()=>reviewMode()==='biweekly'?'Last 2 weeks':'Last '+periodUnit();
const refreshChoices=[[0,'Off'],[1,'1 minute'],[5,'5 minutes'],[10,'10 minutes']];
const refreshMinutes=()=>validChoice(settings.autoRefresh,refreshChoices.map(([minutes])=>minutes),5);
const comparisonMetrics=['distance','time','count'];
const validChoice=(value,options,fallback)=>options.includes(value)?value:fallback;
function readState(){
 try{
  const saved=JSON.parse(localStorage.getItem(stateSlot));
  if(saved?.version===1)return saved;
  return {seasonPeriod:localStorage.getItem('velolog-season-period')};
 }catch{return {}}
}
const saved=readState();
const sportNames={cycling:'Cycling',running:'Running'};
let sport=validChoice(saved.sport,Object.keys(sportNames),'cycling');
const isRun=()=>sport==='running';
const activityWord=(count=2)=>(isRun()?'run':'ride')+(count===1?'':'s');
// Keep existing cycling selections under their original year keys.
const viewKey=(key,mode=sport)=>mode==='cycling'?String(key):mode+':'+key;
Fitness.restore(saved.fitness);
Insights.restore(saved.insights);
Planning.restore(saved.planning);
const activityColumns=[
 ['start_time_local','Date'],['title','Activity'],['skyline','Chart','skyColumn'],
 ['distance_m','Distance'],['moving_time_s','Moving'],
 ['elevation_gain_m','Elevation','noMobile'],['average_power_w','Power','noTablet'],
 ['average_hr_bpm','Heart rate','noTablet'],['training_load_intervals','Load','noMobile']
];
const wideCharts=matchMedia('(min-width:1100px)');
function columnsFor(scope,mode=sport){
 if(scope!=='rides'&&scope!=='weekly')return periodColumns;
 return mode==='running'?activityColumns.map(c=>c[0]==='average_power_w'?['pace','Pace','noTablet']:c):activityColumns;
}
const periodColumns=[['start','Week'],['count','Activities'],['distance','Distance'],['time','Moving'],['climb','Elevation'],['load','Load']];
const sorts={};
for(const mode of Object.keys(sportNames))for(const scope of ['weekly','rides','weeks','months','biweeks']){
 const columns=columnsFor(scope,mode),key=viewKey(scope,mode);
 const previous=saved.sorts?.[key];
 sorts[key]={key:validChoice(previous?.key,columns.map(c=>c[0]),columns[0][0]),
  direction:previous?.direction==='ascending'?'ascending':'descending'};
}
const isNative=value=>typeof value==='string'&&/^s\d+$/.test(value);
const scopeKey=value=>isNative(value)?value:Number(value);
const requestedYear=scopeKey(new URLSearchParams(location.search).get('year'));
// File URLs can't update their query string with replaceState when switching years.
const fileReload=location.protocol==='file:'&&history.state?.velolog===true;
const savedYear=isNative(saved.year)?saved.year:validChoice(saved.year,years,yearNow);
let selectedYear=fileReload?savedYear:isNative(requestedYear)?requestedYear:validChoice(requestedYear,years,savedYear);
let data,weekly=[],seasonGroups={},week,filter='',query='',loading=false;
let span=validChoice(saved.span,[8,12,53],12);
const trendMetrics={
 weekly:validChoice(saved.weeklyMetric,metrics,'distance'),
 season:validChoice(saved.seasonMetric,metrics,'distance')
};
let peerYear=isNative(saved.peerYear)?saved.peerYear:validChoice(saved.peerYear,years.filter(y=>y!==selectedYear),
 selectedYear!==savedYear?savedYear:selectedYear===yearNow?selectedYear-1:yearNow);
let compareMetric=validChoice(saved.compareMetric,comparisonMetrics,'distance');
let seasonPeriod=validChoice(saved.seasonPeriod,periodKeys,'weekly');
let returnPage=validChoice(saved.returnPage,dashboardPages,'weekly');
let yearViews={},selectedRide=null;
for(const key of Object.keys(saved.yearViews||{})){
 if(!/^(running:)?(s\d+|\d{4})$/.test(key))continue;
 const entry=saved.yearViews?.[key];
 if(entry)yearViews[key]={
  week:Number.isInteger(entry.week)&&entry.week>=0?entry.week:undefined,
  anchor:Number.isInteger(entry.anchor)?entry.anchor:undefined,
  filter:validChoice(entry.filter,Object.keys(palette),''),
  query:typeof entry.query==='string'?entry.query:''
 };
}
if(!location.hash&&[...dashboardPages,'profile'].includes(saved.page))history.replaceState(null,'','#'+saved.page);
if(selectedYear===saved.year&&location.hash==='#'+saved.page&&typeof saved.rideId==='string')selectedRide=saved.rideId;
const seasons=new Map();
const keySlot='velolog-api-key',settingsSlot='velolog-settings';
let apiKey='',settings={},requests=new AbortController();
try{
 apiKey=localStorage.getItem(keySlot)||'';
 settings=JSON.parse(localStorage.getItem(settingsSlot)||'{}')||{};
 if(apiKey&&!settings.syncId){
  settings.syncId=crypto.randomUUID();
  localStorage.setItem(settingsSlot,JSON.stringify(settings));
 }
}catch{}
if(!periodKeys.includes(saved.seasonPeriod))seasonPeriod=reviewMode();
function enabledSports(){
 const all=Object.keys(sportNames);
 const enabled=all.filter(s=>Array.isArray(settings.sports)&&settings.sports.includes(s));
 return enabled.length?enabled:all;
}
sport=validChoice(sport,enabledSports(),enabledSports()[0]);
function updateUnits(){
 units.distance=settings.distance==='mi'?'mi':'km';
 units.climb=settings.climb==='ft'?'ft':'m';
 units.temp=settings.temp==='F'?'°F':'°C';
 units.speed=units.distance==='mi'?'mph':'km/h';
 $('#profile').innerHTML=typeof settings.name==='string'&&settings.name?esc(settings.name[0].toUpperCase()):ic('person',19);
}
const distance=m=>m==null?null:m/(units.distance==='mi'?1609.344:1000);
const elevation=m=>m==null?null:m/(units.climb==='ft'?0.3048:1);
const temperature=c=>c==null?null:units.temp==='°F'?c*1.8+32:c;
const speed=v=>v==null?null:distance(v*3600);
function paceSeconds(r){
 if(r.distance_m>0&&r.moving_time_s>0)return r.moving_time_s/distance(r.distance_m);
 return r.average_speed_mps>0?3600/speed(r.average_speed_mps):null;
}
function pace(r){
 const seconds=paceSeconds(r);
 if(seconds==null)return '—';
 const rounded=Math.round(seconds);
 return Math.floor(rounded/60)+':'+pad(rounded%60)+' /'+units.distance;
}
const measure=(v,u,n=0)=>v==null?'—':fmt(v,n)+' '+u;
updateUnits();
const systemTheme=matchMedia('(prefers-color-scheme: dark)');
const colourThemes={alpine:'Alpine',ocean:'Ocean',iris:'Iris',ember:'Ember'};
const savedPalette=()=>validChoice(settings.palette,Object.keys(colourThemes),'alpine');
let preference;
try{preference=localStorage.getItem('velolog-theme')}catch{}
function applyTheme(mode=preference,scheme=savedPalette()){
 const dark=mode?mode==='dark':systemTheme.matches;
 document.documentElement.dataset.palette=scheme;
 document.documentElement.dataset.theme=dark?'dark':'light';
 $('meta[name="theme-color"]').content=getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
 const button=$('#theme');
 button.innerHTML=ic(dark?'sun':'moon',19);
 button.title=dark?'Switch to light mode':'Switch to dark mode';
 button.setAttribute('aria-pressed',String(dark));
}
function previewTheme(){
 const form=$('#settingsForm');
 if(form)applyTheme($('#appearance').value,form.elements.palette.value);
 else applyTheme();
}
$('#theme').onclick=()=>{
 preference=document.documentElement.dataset.theme==='dark'?'light':'dark';
 try{localStorage.setItem('velolog-theme',preference)}catch{}
 if($('#appearance'))$('#appearance').value=preference;
 previewTheme();
};
systemTheme.onchange=previewTheme;
applyTheme();
const route=()=>[...dashboardPages,'profile'].includes(location.hash.slice(1))?location.hash.slice(1):'weekly';
const page=()=>apiKey?route():'profile';
function saveState(){
 if(!apiKey)return;
 if(data?.year===selectedYear)yearViews[viewKey(selectedYear)]={week,anchor:weekAnchor(weekly[week]),filter,query};
 const state={version:1,page:route(),returnPage,year:selectedYear,sport,peerYear,compareMetric,sorts,fitness:Fitness.state(),insights:Insights.state(),
  seasonPeriod,seasonMetric:trendMetrics.season,weeklyMetric:trendMetrics.weekly,span,yearViews,rideId:selectedRide,planning:Planning.state()};
 try{localStorage.setItem(stateSlot,JSON.stringify(state))}catch{}
}
function kind(r){
 if(r.sport==='running')return r.type==='VirtualRun'?'Virtual':r.type==='TrailRun'?'Trail':r.trainer?'Indoor':'Run';
 if(r.type==='VirtualRide')return 'Virtual';
 if(r.trainer)return 'Indoor';
 if(r.type==='GravelRide')return 'Gravel';
 if(r.type==='MountainBikeRide')return 'MTB';
 return r.type==='Ride'||/road cycling/i.test(r.name)?'Road':'Other'
}
function activityIcon(r){
 if(r.sport==='running')return 'run';
 if(r.sport!=='cycling')return 'form';
 return ['Indoor','Virtual'].includes(kind(r))?'indoor':'bike';
}
function totals(rows){
 let result={rows,count:rows.length,days:new Set(rows.map(r=>r.day)).size,coverage:{}};
 for(let [metric,key] of Object.entries({distance:'distance_m',time:'moving_time_s',climb:'elevation_gain_m',load:'training_load_intervals'})){
  const valid=rows.filter(r=>r[key]!=null);
  result.coverage[metric]=valid.length;
  const total=valid.length||(!rows.length&&metric!=='load')?sum(valid,r=>r[key]):null;
  result[metric]=metric==='distance'?distance(total):metric==='climb'?elevation(total):total;
 }
 return result
}
let markers=[],seasonError='',seasonRequest=0;
const scopeFor=y=>markers.find(s=>s.key===y);
const scopeDates=d=>[d.start,Math.min(day(d.asOf),d.end)].map(t=>short(t)+' '+new Date(t).getUTCFullYear()).join(' – ');
const scopeLabel=y=>esc(scopeFor(y)?.name||y);
const started=()=>markers.filter(s=>day(s.start)<=localDay());
const seasonAt=t=>SeasonBook.at(markers,new Date(t).toISOString().slice(0,10));
const validScope=y=>years.includes(y)||started().some(s=>s.key===y);
function defaultPeer(y){
 const list=started(),i=list.findIndex(s=>s.key===y);
 return list[i-1]?.key??(i>=0?list[i+1]?.key:null)??(y===yearNow?yearNow-1:yearNow);
}
function scopeOptions(selected,compare=false){
 const opt=(key,label)=>'<option value="'+key+'" '+(selected===key?'selected':'')+'>'+esc((compare?'vs ':'')+label)+'</option>';
 const include=k=>!compare||k!==selectedYear;
 const training=started().reverse().filter(s=>include(s.key));
 return '<optgroup label="Calendar years">'+years.filter(include).map(y=>opt(y,y)).join('')+'</optgroup>'+
  (training.length?'<optgroup label="Training seasons">'+training.map(s=>opt(s.key,s.name+' · '+s.start)).join('')+'</optgroup>':'');
}
function setScopeURL(y){
 if(location.protocol==='file:')return;
 const url=new URL(location.href);
 url.searchParams.set('year',y);
 history.replaceState(null,'',url);
}
function installSeasons(list,error=''){
 markers=list;seasonError=error;
 if(!validScope(selectedYear)){selectedYear=yearNow;setScopeURL(selectedYear)}
 if(!validScope(peerYear)||peerYear===selectedYear)peerYear=defaultPeer(selectedYear);
 seasons.clear();Insights.invalidate();
 if(data?.range){data=undefined;weekly=[];week=undefined;seasonGroups={};selectedRide=null}
 updateYear();
}
async function loadSeasons(){
 const token=++seasonRequest,session=requests;
 let list=[],error='';
 try{list=await Intervals.seasonStarts(apiKey,session.signal)}catch(err){error=err.message}
 if(session!==requests||token!==seasonRequest)return false;
 installSeasons(list,error);
 return true;
}
async function reloadSeasons(){
 autoRefresh.cancel();
 const button=$('#refresh');
 button.disabled=true;button.classList.add('busy');
 try{
  if(!await loadSeasons())return;
  if(page()==='planning')return await Planning.open();
  if(!['fitness','profile'].includes(page()))await refresh(selectedYear);
 }finally{
  if(!loading){button.disabled=false;button.classList.remove('busy');autoRefresh.schedule(true)}
 }
}
function openSeason(key){
 if(!validScope(key))return;
 saveState();
 peerYear=defaultPeer(key);selectedYear=key;data=undefined;selectedRide=null;
 setScopeURL(key);updateYear();location.hash='season';
}
// The same activity list can be reused across pages and sports without a new request.
const refreshTimes=new WeakMap();
const refreshFormat=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'});
function showRefreshTime(time){
 const button=$('#refresh');
 const description=time==null?'':'Last refresh · '+refreshFormat.format(time);
 button.title=description?'Refresh data\n'+description:'Refresh data';
 if(description)button.setAttribute('aria-description',description);
 else button.removeAttribute('aria-description');
}
function recordRefresh(activities){
 const time=Date.now();
 if(activities)refreshTimes.set(activities,time);
 showRefreshTime(time);
}
async function readSeason(y,key=apiKey,signal=requests.signal,verify=false){
 const range=scopeFor(y);
 if(isNative(y)&&!range)throw Error('Season unavailable. Refresh to reload seasons.');
 const d=await Intervals.season(y,key,signal,range,verify);
 refreshTimes.set(d.activities,Date.parse(d.asOf));
 d.activities.forEach(r=>{r.day=day(r.start_time_local);r.kind=kind(r);r.title=r.name||(r.sport==='running'?'Untitled run':'Untitled ride')});
 return d;
}
function seasonData(y){
 if(!seasons.has(y)){
  const pending=readSeason(y).catch(err=>{
   if(seasons.get(y)===pending)seasons.delete(y);
   throw err;
  });
  seasons.set(y,pending);
 }
 return seasons.get(y);
}
function forSport(d){
 return {...d,rows:d.activities.filter(r=>r.sport===sport)};
}
function groupedPeriods(d,mode){
 const groups=[],last=Math.min(day(d.asOf),d.end);
 for(let date=d.start;date<=last;){
  const b=ReviewData.periodBounds(date,mode,firstDay(),d);
  const index=groups.length,month=mode==='monthly';
  const m=weekStart(date);
  const firstWeek=weekStart(Date.UTC(new Date(m+3*dayMS).getUTCFullYear(),0,4));
  const name=new Date(date).toLocaleDateString('en-US',{timeZone:'UTC',month:'long'});
  const yearSuffix=d.range?' · '+new Date(date).getUTCFullYear():'';
  const number=pad(1+(m-firstWeek)/(7*dayMS));
  const label=month?name+yearSuffix:mode==='biweekly'?'Period '+pad(index+1)+yearSuffix:'Week '+number+yearSuffix;
  const rows=d.rows.filter(r=>r.day>=b.start&&r.day<=b.end&&r.day<=last);
  groups.push({...b,index,label,number,key:new Date(date).toISOString().slice(0,7),...totals(rows)});
  date=b.end+dayMS;
 }
 return groups;
}
function processYear(source,retain){
 const d=forSport(source),y=d.year;
 seasonGroups=Object.fromEntries(periodKeys.map(mode=>[mode,groupedPeriods(d,mode)]));
 const weeks=seasonGroups[reviewMode()];
 const latest=weeks.findLast(b=>b.count)||weeks.at(-1);
 const previous=yearViews[viewKey(y)];
 const anchor=retain?weekAnchor(weekly[week]):previous?.anchor;
 const wanted=weeks.find(b=>b.start<=anchor&&b.end>=anchor);
 week=wanted?.index??weeks[previous?.week]?.index??latest.index;
 if(!retain){
  filter=previous?.filter||'';
  query=previous?.query||'';
 }
 if(filter&&!d.rows.some(r=>r.kind===filter))filter='';
 weekly=weeks;data=d;
}
function choose(id,options,current,aria,icon=false){
 return '<label class="choose">'+(icon?ic(icon,16,'start'):'')+'<select id="'+id+'" aria-label="'+aria+'">'+options.map(([k,v])=>'<option value="'+esc(k)+'" '+(k==current?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select>'+ic('down',15)+'</label>'
}
function changeSport(next){
 if(next===sport||!enabledSports().includes(next))return;
 saveState();
 sport=next;
 if(data)processYear(data,false);
 updateYear();
 render();
}
function updateYear(){
 const enabled=enabledSports();
 $('#sportControl').innerHTML=choose('sport',enabled.map(s=>[s,sportNames[s]]),sport,'Sport',isRun()?'run':'bike');
 $('#sport').onchange=e=>changeSport(e.target.value);
 $('#sport').disabled=loading||enabled.length===1;
 $('#sportControl').classList.toggle('singleSport',enabled.length===1);
 $('#yearControl').innerHTML='<label class="choose">'+ic('calendar',16,'start')+'<select id="year" aria-label="Calendar year or training season">'+scopeOptions(selectedYear)+'</select>'+ic('down',15)+'</label>';
 $('#year').classList.toggle('nativeScope',isNative(selectedYear));
 $('#year').title=(scopeFor(selectedYear)?.name||selectedYear)+(seasonError?' · Seasons unavailable. Refresh to retry.':'');
 $('#year').onchange=e=>refresh(scopeKey(e.target.value));
 $('#year').disabled=loading;
}
// A single timer owns the next read. Keep the due time while the tab or a dialog is inactive.
const autoRefresh=(()=>{
 let timer,due=0,pending,noticeTimer;
 function notify(){
  const notice=$('#refreshNotice');
  clearTimeout(noticeTimer);
  notice.textContent='New data loaded';
  noticeTimer=setTimeout(()=>{notice.textContent=''},3000);
 }
 function allowed(){
  return apiKey&&refreshMinutes()&&!document.hidden&&navigator.onLine&&!modal.open&&
   !['profile','planning'].includes(page())&&!loading&&!$('#refresh').disabled;
 }
 function schedule(reset=false){
  clearTimeout(timer);
  if(reset||!due)due=Date.now()+refreshMinutes()*60000;
  if(allowed()&&!pending)timer=setTimeout(check,Math.max(0,due-Date.now()));
 }
 function cancel(){
  clearTimeout(timer);
  clearTimeout(noticeTimer);$('#refreshNotice').textContent='';
  pending?.abort();pending=null;due=0;
 }
 async function check(){
  if(!allowed()||pending)return;
  const controller=pending=new AbortController(),signal=controller.signal;
  const source=data,routeName=page(),scope=selectedYear;
  const current=()=>!signal.aborted&&allowed()&&page()===routeName&&scope===selectedYear&&data===source;
  const iso=t=>new Date(t).toISOString().slice(0,10);
  const changedRows=d=>Intervals.activitiesChanged(iso(d.start),iso(Math.min(d.end,localDay())),d.activities,apiKey,signal);
  try{
   if(routeName==='fitness'){
    const update=await Fitness.changedData(signal);
    if(!current()||update===undefined)return;
    $('#autoError')?.remove();
    if(update){
     seasons.clear();data=undefined;
     await Fitness.open(update);
     notify();
    }else recordRefresh();
    return;
   }
   if(!source){await refresh(scope);return}
   const changed=await changedRows(source);
   if(!current())return;
   $('#autoError')?.remove();
   if(!changed){
    if(routeName==='season'){
     const peer=peerYear,other=await seasons.get(peer);
     if(other&&current()&&await changedRows(other)&&current()&&peerYear===peer){
      const updated=await readSeason(peer,apiKey,signal);
      if(!current()||peerYear!==peer)return;
      seasons.set(peer,Promise.resolve(updated));
      await updateComparison();
      notify();
     }
    }else if(['weekly','insights'].includes(routeName)&&await Insights.checkRecovery(signal,current))notify();
    if(current())recordRefresh(source.activities);
    return;
   }
   const fresh=await readSeason(scope,apiKey,signal);
   if(!current())return;
   if(JSON.stringify(fresh.activities)===JSON.stringify(source.activities)){recordRefresh(source.activities);return}
   const search=$('#search'),caret=search&&document.activeElement===search?[search.selectionStart,search.selectionEnd]:null;
   const previous=weekly[week],follow=previous===(weekly.findLast(b=>b.count)||weekly.at(-1));
   seasons.clear();seasons.set(scope,Promise.resolve(fresh));
   Insights.invalidate();
   processYear(fresh,true);
   const latest=weekly.findLast(b=>b.count);
   if(follow&&latest&&latest.start>previous.end)week=latest.index;
   const painted=render();
   if(caret){$('#search').focus({preventScroll:true});$('#search').setSelectionRange(...caret)}
   await painted;
   if(!signal.aborted&&page()===routeName&&scope===selectedYear)notify();
  }catch{
   if(current()&&!$('#autoError'))$('#source').insertAdjacentHTML('beforeend','<span id="autoError" role="status"> · Auto-refresh failed. Retrying at the next interval.</span>');
  }finally{
   if(pending===controller){
    pending=null;
    schedule(true);
   }
  }
 }
 return {cancel,schedule};
})();
async function refresh(y,currentWeek=false){
 if(loading||page()==='profile')return;
 autoRefresh.cancel();
 const session=requests;
 loading=true;
 const status=$('#status'); if(!data)view.innerHTML='<div class="hero"><div class="kicker">TrainLog · '+scopeLabel(y)+'</div><h1>'+sportNames[sport]+' overview</h1><p class="muted">Loading activities…</p></div><div class="stats">'+metrics.map(k=>'<div class="stat pending"><div class="label">'+badge(k,tones[k])+labels[k]+'</div><div class="value">—</div></div>').join('')+'</div>';
 $('#refresh').classList.add('busy');$('#refresh').disabled=true;$('#year').disabled=true;$('#sport').disabled=true;
 status.innerHTML=!data?'':'<div class="loading">Reading '+scopeLabel(y)+' activities…</div>';
 try{
  let d=await seasonData(y);
  if(currentWeek&&session===requests&&day(d.asOf)!==localDay()){
   seasons.delete(y);
   d=await seasonData(y);
  }
  if(session!==requests||page()==='fitness'||page()==='planning')return;
  if(y===peerYear)peerYear=selectedYear;
  else if(y!==selectedYear&&isNative(y)!==isNative(selectedYear))peerYear=defaultPeer(y);
  setScopeURL(y);
  processYear(d,data?.year===y);selectedYear=y;status.innerHTML='';
  if(currentWeek)week=weekly.length-1;
  if(page()!=='profile'){
   render();
   if(selectedRide){
    const ride=(page()==='rides'?filtered():['weekly','insights'].includes(page())?weekly[week].rows:[]).find(r=>r.id===selectedRide);
    if(ride)detail(ride);
    else {selectedRide=null;saveState()}
   }
  }
 }catch(err){
  if(session!==requests||page()==='profile'||page()==='fitness'||page()==='planning')return;
  if(!data)view.innerHTML='';status.innerHTML='<div class="error">'+esc(err.message)+(data?' Showing the previous successful read.':'')+'<button id="retry">Retry</button> <a href="#profile">Open profile</a></div>';
  $('#retry').onclick=()=>refresh(y,currentWeek)
 }finally{
  if(session===requests){loading=false;$('#refresh').classList.remove('busy');$('#refresh').disabled=false;updateYear();autoRefresh.schedule(true)}
 }
}
function hero(){
 const unit=periodUnit();
 const b=weekly[week],isWeek=page()==='weekly',insights=page()==='insights';
 const todayIcon=`<svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true">
  <path d="M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M7 3v4m10-4v4M3 9h18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>
  <text x="12" y="18.5" text-anchor="middle" fill="currentColor" font-size="10" font-weight="700">${new Date().getDate()}</text>
 </svg>`;
 const controls='<div class="actions"><div class="arrows">'+['prev','next'].map((k,i)=>'<button class="control" data-week="'+(week+(i?1:-1))+'" aria-label="'+(i?'Next':'Previous')+' '+unit+'" '+((i?week===weekly.length-1:week===0)?'disabled':'')+'>'+ic(k,17)+'</button>').join('')+'</div>'+
  '<button class="control" id="currentWeek" title="Go to current '+unit+'" aria-label="Go to current '+unit+'">'+todayIcon+'</button>'+
  '<button class="control" id="pick">'+ic('calendar',16)+' Select '+unit+' '+ic('down',14)+'</button></div>';
 if(insights)return '<section class="hero smallHero"><div class="kicker">'+sportNames[sport]+' · '+b.label+' · '+scopeLabel(selectedYear)+'</div><h1>Insights</h1>'+controls.replace('Select '+unit,rangeText(b))+'</section>';
 return '<section class="hero"><div class="kicker">'+(isWeek?b.label+' &nbsp;·&nbsp; '+scopeLabel(selectedYear):page()==='rides'?sportNames[sport]+' · '+scopeLabel(selectedYear):data.range?'Training season · '+scopeDates(data):'Season overview')+'</div><h1>'+(isWeek?rangeText(b,true):page()==='rides'?'Activities':scopeLabel(selectedYear)+' in review')+'</h1>'+(isWeek?controls:'<button class="control" id="csv">'+ic('download',16)+' Export CSV</button>')+'</section>'
}
function value(x,k){
 if(x==null)return '—';
 if(k==='time')return Math.floor(x/3600)+'<span class="unit">h</span> '+pad(Math.floor(x/60)%60)+'<span class="unit">m</span>';
 return fmt(x,k==='distance'?1:0)+(units[k]?'<span class="unit">'+units[k]+'</span>':'')
}
function badge(icon,c){return '<span class="badge" style="--color:'+c[0]+';--pale:'+c[1]+'">'+ic(icon,20)+'</span>'}
function infoButton(key,label){
 return `<button type="button" class="icon infoButton" data-help="${key}" aria-label="About ${label}" title="About ${label}" aria-haspopup="dialog" aria-controls="dialog">${ic('info',18)}</button>`;
}
const statDescriptions={
 distance:'The total distance recorded across activities in the selected sport. TrainLog adds the recorded distances before rounding the total.',
 time:'The time you spent moving across all your activities. Stops and pauses can make this shorter than elapsed time. The card shows hours and whole minutes.',
 climb:'The total elevation gained on climbs across your activities. Descents don’t subtract from the total, so a loop can have a large gain even when it finishes where it started.',
 load:'The sum of the training load scores recorded for your activities. Longer or harder efforts generally add more load. A missing score is excluded from the total.'
};
function explainStat(k,b,prev){
 const season=page()==='season';
 const period=season?short(data.start)+' – '+short(Math.min(day(data.asOf),data.end)):rangeText(b);
 const format=v=>k==='time'?duration(v,true):measure(v,units[k],k==='distance'?1:0).trim();
 const recorded=b.coverage[k];
 const coverage=!b.count?'No '+sport+' activities in this period.':
  !recorded?'No '+sport+' activity in this period recorded this metric.':
  recorded<b.count?'Partial total from '+fmt(recorded)+' of '+fmt(b.count)+' '+sport+' activities.':
  b.count===1?'One '+sport+' activity contributed to this total.':'All '+fmt(b.count)+' '+sport+' activities contributed to this total.';
 let comparison='';
 if(!season){
  if(!prev)comparison='This is the first '+periodUnit()+' of the season.';
  else if(recorded&&recorded===b.count&&prev.coverage[k]===prev.count&&prev[k]>0)
   comparison=`The percentage compares this ${periodUnit()} with ${rangeText(prev)}, when your total was ${format(prev[k])}.`;
  else comparison='A percentage change requires complete data for both periods and a previous total above zero.';
 }
 show(labels[k],`<p><strong>${period}, ${scopeLabel(selectedYear)} · ${b[k]==null?'No reading':format(b[k])}</strong></p>
  <p>${statDescriptions[k]}</p><p>${coverage}</p>${comparison?'<p>'+comparison+'</p>':''}`);
}
function stats(b,prev){
 return '<div class="stats">'+metrics.map(k=>{
  let d=prev&&prev[k]?(b[k]/prev[k]-1)*100:null,sub='';let coverage=fmt(b.coverage[k])+' of '+fmt(b.count)+(b.count===1?' activity':' activities');
  if(!b.count)sub='No activities';
  else if(b.coverage[k]!==b.count)sub=b.coverage[k]?'Partial · '+coverage:'No data recorded';
  else if(prev&&prev.count&&prev.coverage[k]===prev.count&&d!=null)sub='<span class="delta '+(d<0?'down':'')+'">'+(Math.abs(d)<.05?'0%':ic(d>0?'up':'fall',15)+fmt(Math.abs(d),1)+'%')+'</span> vs '+lastLabel().toLowerCase();
  else sub=page()==='season'?coverage:prev?'No prior comparison':'First '+periodUnit()+' of '+(data.range?'season':'year');
  return '<article class="stat"><div class="label">'+badge(k,tones[k])+labels[k]+infoButton(k,labels[k])+'</div><div class="value" title="'+(k==='time'?duration(b[k],true):coverage)+'">'+value(b[k],k)+'</div><div class="muted">'+sub+'</div></article>'
 }).join('')+'</div>'
}
function periodSwitch(){
 return '<div class="periodSwitch" role="group" aria-label="Season trend period">'+
  periodKeys.map(mode=>`<button data-period="${mode}" aria-pressed="${mode===seasonPeriod}">${periodTitle(mode)}</button>`).join('')+'</div>';
}
function periodTarget(b,season){
 if(!season||seasonPeriod===reviewMode())return 'data-week="'+b.index+'"';
 if(seasonPeriod==='monthly'&&!data.range)return 'data-month="'+b.key+'"';
 return 'data-range="'+new Date(b.start).toISOString().slice(0,10)+'..'+new Date(b.end).toISOString().slice(0,10)+'"';
}
function chartHeading(key,title,unit){
 const axis=unit?' <span class="axis">('+unit+')</span>':'';
 return `<div class="row chartHeading"><h2>${title}${axis}</h2>${infoButton(key,title)}</div>`;
}
function explainChart(key){
 const season=page()==='season';
 if(key==='comparison'){
  show('Comparison',`<p><strong>${labels[compareMetric]} · <span class="series0">${scopeLabel(selectedYear)}</span> vs <span class="series1">${scopeLabel(peerYear)}</span></strong></p>
   ${isNative(selectedYear)||isNative(peerYear)?'<p>Both lines start on day one of their own range. Each shows cumulative totals for the same number of days, stopping at the shorter available range.</p>':`<p>Each line adds up the selected metric from January 1. Hover over a month or focus it with the keyboard to see both totals through that point.</p>
   <p>Both seasons end on the same calendar date. When one season is still in progress, the other line stops on the matching date in that year.</p>`}
   <p>The percentage shows how much higher or lower ${scopeLabel(selectedYear)} is relative to ${scopeLabel(peerYear)}. An asterisk marks a partial total. The percentage is hidden if data is incomplete or there’s no baseline to compare against.</p>
   <p>Use the swap button to reverse the comparison and open ${scopeLabel(peerYear)} as the main season.</p>`);
 }else if(key==='types'){
  const b=season?totals(data.rows):weekly[week];
  const period=season?scopeLabel(selectedYear)+' season':rangeText(b)+', '+scopeLabel(selectedYear);
  show('Types',`<p><strong>${period} · ${b.distance==null?'No recorded distance':measure(b.distance,units.distance,1)}</strong></p>
   <p>Each slice shows an activity type’s share of the total recorded distance. Longer activities contribute more to their slices.</p>
   <p>The centre counts all ${activityWord()} in the selected ${season?'season':periodUnit()}, including those with no distance. Only types with a positive distance appear in the ring.</p>
   <p>${isRun()?'Trail and Virtual use the recorded run type. Indoor covers other runs marked as indoor. All remaining runs appear under Run.':'Virtual includes Zwift and other virtual rides. Indoor covers other trainer rides. Road includes generic outdoor cycling activities.'}</p>`);
 }else if(key==='trend'){
  const k=trendMetrics[page()],mode=season?seasonPeriod:reviewMode(),scope=periodUnit(mode);
  const navigation=mode!==reviewMode()?'Select a bar to see its activities.':'Select a bar to open that '+scope+' in Overview.';
  show(season?'Trend':periodTitle()+' trend',`<p><strong>${labels[k]}${units[k]?' ('+units[k]+')':''} · ${scopeLabel(selectedYear)}</strong></p>
   <p>Each bar shows the total for one ${mode==='biweekly'?'two-week period':scope}. ${mode==='monthly'?'Months follow the calendar.':'Weeks run '+weekRange()+' and include only dates within the selected '+(data.range?'season.':'year.')}</p>
   <p>${season?'Changing the grouping updates the chart, table and CSV.':'Choose 8 or 12 '+scope+'s or the full '+(data.range?'season.':'year.')} ${navigation}</p>
   <p>Hover over a bar or focus it with the keyboard to see its total. Stripes indicate a partial total. A grey mark means there were no activities or no recorded values.</p>`);
 }
}
function plot(){
 const season=page()==='season',mode=season?seasonPeriod:reviewMode(),monthly=mode==='monthly';
 const metric=trendMetrics[page()];
 const start=Math.max(0,week-span+1);
 const series=season?seasonGroups[mode]:span===53?weekly:weekly.slice(start,start+span);
 const dense=series.length>16;
 const vals=series.map(x=>(x[metric]??0)/(metric==='time'?3600:1));
 const scale=Math.max(...vals,1)/4,base=10**Math.floor(Math.log10(scale)),tick=[1,1.5,2,2.5,3,4,5,6,8,10].find(x=>x*base>=scale)*base;
 let g=Array.from({length:5},(_,i)=>'<div class="line" style="bottom:'+i*25+'%"><span>'+Number((i*tick).toFixed(2)).toLocaleString('en-US')+'</span></div>').join('');
 g+=series.map((b,i)=>{
  const v=vals[i],pct=(100*v/(4*tick)).toFixed(3);
  const partly=b.coverage[metric]<b.count,missing=!b.coverage[metric];
  const tip=!b.count?'No '+activityWord():missing?'No data':(metric==='time'?duration(b.time):measure(v,units[metric],metric==='distance'?1:0).trim())+(partly?'*':'');
  const lab=monthly?b.label.slice(0,3):dense?i%(window.innerWidth<700?10:5)===0?(mode==='weekly'?'W'+b.number:'P'+pad(b.index+1)):'':short(b.start);
  const target=periodTarget(b,season);
  const prefix=monthly?b.label.slice(0,3)+' · ':dense?short(b.start)+' · ':'';
  return '<button '+target+' class="col '+(week===b.index&&!season?'active ':'')+(missing?'missing':partly?'partial':'')+'" aria-label="'+rangeText(b)+' · '+tip+'" style="--h:'+pct+'%"><span class="bar" style="height:var(--h)"></span><span class="xlab">'+lab+'</span><span class="tooltip">'+prefix+tip+'</span></button>'
 }).join('');
 const menu=(season?periodSwitch():'')+choose('metric',metrics.map(k=>[k,labels[k]]),metric,'Chart metric')+(season?'':choose('span',[[8,'8 '+periodUnit()+'s'],[12,'12 '+periodUnit()+'s'],[53,data.range?'Full season':'Full year']],span,'Chart period'));
 return '<section class="panel" id="trendPanel"><div class="between controls">'+chartHeading('trend',season?'Trend':periodTitle()+' trend',units[metric])+'<div class="tools">'+menu+'</div></div><div class="chart"><div class="graph '+(dense?'dense':monthly?'monthly':'')+'">'+g+'</div></div>'+(series.some(x=>x.count>x.coverage[metric])?'<p class="note">Striped bars show partial totals. Gray marks indicate no data.</p>':'')+'</section>'
}
function mix(b){
 const groups=Object.keys(palette).map(k=>({k,d:sum(b.rows.filter(x=>x.kind===k),x=>distance(x.distance_m))})).filter(x=>x.d>0).sort((a,b)=>b.d-a.d);
 let pie=[],legend='',q=0;
 for(let {k,d} of groups){
  let pct=d/b.distance*100,next=q+pct,clr=palette[k],gap=groups.length>1?Math.min(.65,pct/4):0;
  pie.push(clr+' '+q+'% '+(next-gap)+'%,var(--surface) '+(next-gap)+'% '+next+'%'); q=next;
  legend+='<div class="mixrow"><i style="--c:'+clr+'"></i>'+k+'<b>'+measure(d,units.distance,1)+'</b><small>'+fmt(pct)+'%</small></div>'
 }
 return '<section class="panel"><div class="between">'+chartHeading('types','Types')+'<span class="muted">By distance</span></div><div class="pieinfo"><div class="ring" style="background:conic-gradient('+pie.join(',')+')"><div class="center"><b>'+b.count+'</b>'+activityWord(b.count)+'</div></div><div class="legend">'+(legend||'No recorded distance')+'</div></div></section>'
}
const collator=new Intl.Collator('en',{numeric:true,sensitivity:'base'});
const rideName=r=>r.sport==='running'?r.title:r.title.replace(/^Zwift - /,'').replace('Gravel/Unpaved Cycling','Gravel');
function sorted(rows,scope){
 const {key,direction}=sorts[viewKey(scope)];
 const value=r=>key==='title'?rideName(r):key==='skyline'?r.skyline?.peak:key==='pace'?paceSeconds(r):r[key];
 return [...rows].sort((a,b)=>{
  const x=value(a),y=value(b);
  if(x==null||y==null)return Number(x==null)-Number(y==null);
  return (direction==='ascending'?1:-1)*(typeof x==='string'?collator.compare(x,y):x-y);
 });
}
function sortHeaders(scope){
 const grouped=scope==='weeks'||scope==='months'||scope==='biweeks';
 const {key,direction}=sorts[viewKey(scope)];
 return columnsFor(scope).map(([field,label,cls=''])=>{
  if(field==='skyline'&&!wideCharts.matches)return '';
  if(grouped&&field==='start')label=scope==='biweeks'?'Period':scope==='months'?'Month':'Week';
  const active=field===key,tag=grouped?'span':'th';
  const next=active?direction==='ascending'?'descending':'ascending':['title','pace'].includes(field)?'ascending':'descending';
  const sortLabel=field==='skyline'?'peak interval intensity (% of threshold)':label;
  return `<${tag} class="${cls}" ${grouped?'role="columnheader"':'scope="col"'} ${active?'aria-sort="'+direction+'"':''}><button class="sortBy" data-sort="${field}" data-scope="${scope}" data-direction="${next}" title="Sort by ${sortLabel} ${next}">${label}${ic(active?direction:'sort',14)}</button></${tag}>`;
 }).join('');
}
// Draw a path per zone to keep the activity list small even for very fragmented rides.
const zoneColors=['var(--sub)','#0a9c92','#32a948','#e4bc22','#f27a28','#e8395c','#b745bb','#7856d8'];
const intensitySource=type=>['','Power','Heart rate','Pace'][type]||'Intensity';
function rideChart(chart,detail=false){
 if(!chart)return detail?'<p class="note">No interval chart available for this activity.</p>':'<span class="noSky" title="No interval chart available">—</span>';
 const {blocks,total,peak,type,numZones}=chart,scale=Math.max(150,peak*1.04);
 const paths=new Map();
 let x=0;
 for(const {end,intensity,zone} of blocks){
  const next=+(end/total*1000).toFixed(2),y=+(100-intensity/scale*100).toFixed(2);
  const color=zoneColors[Math.min(zone,zoneColors.length-1)];
  paths.set(color,(paths.get(color)||'')+`M${x} 100V${y}H${next}V100Z`);
  x=next;
 }
 const summary=intensitySource(type)+' · '+blocks.length+(blocks.length===1?' interval':' intervals');
 const label=summary+' · Peak '+peak+'% of threshold';
 const svg=`<svg class="skyline" viewBox="0 0 1000 100" preserveAspectRatio="none" role="img" aria-label="${label}">
  ${[...paths].map(([color,d])=>`<path fill="${color}" d="${d}"/>`).join('')}
  <path d="M0 ${100-10000/scale}H1000" stroke="var(--sub)" stroke-opacity=".6" stroke-dasharray="3 4" vector-effect="non-scaling-stroke"/>
 </svg>`;
 if(!detail)return `<span class="miniSky" title="${label}">${svg}</span>`;
 const threshold=['','FTP','threshold HR','threshold pace'][type]||'threshold';
 return `<section class="rideProfile"><div class="between"><h3>${summary}</h3><span class="muted">Peak ${peak}%</span></div>
  <div id="ridePlot" role="slider" aria-label="Activity intervals" tabindex="0" aria-valuemin="1" aria-valuemax="${blocks.length}">${svg}<i></i></div>
  <div id="blockReadout"></div>
  <div class="note">Width shows relative duration. Height shows intensity against ${threshold} (dashed line).${numZones?' Colours show training zones.':''}</div></section>`;
}
function inspectRideChart(chart){
 const plot=$('#ridePlot');
 if(!plot)return;
 const {blocks,total}=chart;
 const cursor=plot.querySelector('i');
 let index;
 function inspect(i){
  if(i===index)return;
  index=i;
  const block=blocks[i],start=i?blocks[i-1].end:0;
  cursor.style.left=start/total*100+'%';
  cursor.style.width=(block.end-start)/total*100+'%';
  const text=`Interval ${i+1} of ${blocks.length} · ${block.intensity}%${block.zone?' · Zone '+block.zone:''}`;
  $('#blockReadout').textContent=text;
  plot.setAttribute('aria-valuenow',i+1);
  plot.setAttribute('aria-valuetext',text);
 }
 plot.onpointermove=plot.onpointerdown=e=>{
  const rect=plot.getBoundingClientRect(),at=(e.clientX-rect.left)/rect.width*total;
  const i=blocks.findIndex(b=>b.end>at);
  inspect(i<0?blocks.length-1:i);
 };
 plot.onkeydown=e=>{
  const target={ArrowRight:index+1,ArrowLeft:index-1,Home:0,End:blocks.length-1}[e.key];
  if(typeof target==='number'){e.preventDefault();inspect(Math.max(0,Math.min(blocks.length-1,target)))}
 };
 inspect(0);
}
wideCharts.onchange=()=>{
 const current=$('#view .rideTable');
 if(current)current.outerHTML=page()==='rides'?table(filtered(),true):table(weekly[week].rows);
};
function table(rows,full=false){
 if(!rows.length)return '<p class="empty">No '+sport+' activities for this '+(full?'filter.':periodUnit()+'.')+'</p>';
 const scope=full?'rides':'weekly';
 let tr=sorted(rows,scope).map(r=>{
  const chart=rideChart(r.skyline);
  let color=palette[r.kind],b=badge(activityIcon(r),[color,color+'19']);
  return '<tr data-id="'+esc(r.id)+'"><td>'+short(r.day)+(data.range?' '+new Date(r.day).getUTCFullYear():'')+'<small>'+r.start_time_local.slice(11,16)+'</small></td><td><button data-ride="'+esc(r.id)+'">'+b+'<div class="name">'+esc(rideName(r))+'<small>'+r.kind+'</small>'+(wideCharts.matches?'':chart)+'</div></button></td>'+(wideCharts.matches?'<td class="skyColumn">'+chart+'</td>':'')+'<td>'+(r.distance_m==null?'—':measure(distance(r.distance_m),units.distance,1))+'</td><td>'+duration(r.moving_time_s,true)+(isRun()?'<small class="paceCompact">'+pace(r)+'</small>':'')+'</td><td class="noMobile">'+measure(elevation(r.elevation_gain_m),units.climb)+'</td><td class="noTablet">'+(isRun()?pace(r):r.average_power_w!=null?fmt(r.average_power_w)+' W':'—')+'</td><td class="noTablet">'+(r.average_hr_bpm!=null?fmt(r.average_hr_bpm)+' bpm':'—')+'</td><td class="noMobile">'+fmt(r.training_load_intervals)+'</td><td class="noMobile">'+ic('next',16)+'</td></tr>'
 }).join('');
 return '<table class="rideTable"><thead><tr>'+sortHeaders(scope)+'<th class="noMobile"></th></tr></thead><tbody>'+tr+'</tbody></table>'
}
function filtered(){
 const term=query.trim().toLowerCase(),month=/^\d{4}-(0[1-9]|1[0-2])$/.test(term);
 const dates=/^(\d{4}-\d\d-\d\d)\.\.(\d{4}-\d\d-\d\d)$/.exec(term);
 return data.rows.filter(r=>(!filter||r.kind===filter)&&(dates?r.day>=day(dates[1])&&r.day<=day(dates[2]):month?r.start_time_local.startsWith(term):[r.title,r.start_time_local,r.id,r.kind].join(' ').toLowerCase().includes(term)))
}
function activities(){
 const kinds=[...new Set(data.rows.map(r=>r.kind))].sort();
 return '<section class="panel tablebox"><div class="between controls"><h2>All activities <span id="matches">'+filtered().length+'</span></h2><div class="tools"><input type="search" aria-label="Search activities" id="search" placeholder="Search activities" value="'+esc(query)+'">'+choose('filter',[['','All types'],...kinds.map(k=>[k,k])],filter,'Activity type')+'</div></div><div id="results">'+table(filtered(),true)+'</div></section>'
}
function periodList(){
 const monthly=seasonPeriod==='monthly',period=periodUnit(seasonPeriod);
 const periods=seasonGroups[seasonPeriod];
 const range=monthly?'Through '+short(Math.min(day(data.asOf),periods.at(-1).end)):seasonPeriod==='biweekly'?'Two weeks · '+weekRange():weekRange();
 let hasPartial=false;
 const scope=monthly?'months':seasonPeriod==='biweekly'?'biweeks':'weeks';
 const rows=sorted(periods,scope).map(b=>{
  const values=metrics.map(k=>{
   const partial=b.coverage[k]>0&&b.coverage[k]<b.count;
   if(partial)hasPartial=true;
   const value=k==='time'?duration(b.time):measure(b[k],units[k],k==='distance'?1:0).trim();
   return `<span title="${labels[k]} · ${b.coverage[k]} of ${b.count} ${activityWord(b.count)}"><small>${labels[k]}</small>${value}${partial?'*':''}</span>`;
  }).join('');
  const label=monthly?b.label:b.label+'<small>'+rangeText(b)+'</small>';
  const target=periodTarget(b,true);
  return `<button class="periodRow" ${target}><strong>${label}</strong><span>${b.count} ${activityWord(b.count)}</span>${values}${ic('next',16)}</button>`;
 }).join('');
 return `<section class="panel tablebox" id="periodList">
  <div class="between"><h2>All ${period.toLowerCase()}s <span>${periods.length}</span></h2><span class="muted">${scopeLabel(selectedYear)} · ${range}</span></div>
  <div class="periodRow periodHead" role="row">${sortHeaders(scope)}</div>
  ${rows}${hasPartial?'<p class="note">* Partial total from activities with recorded data.</p>':''}
 </section>`;
}
// Comparison and Best efforts share the same stroke and legend styles.
function chartLine(path,color,dashed){
 return `<path d="${path}" fill="none" stroke="${color}" stroke-width="2.25" ${dashed?'stroke-dasharray="6 5"':''} stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
}
function chartLineKey(color,dashed){
 return `<svg width="21" height="10" aria-hidden="true">${chartLine('M2 5H19',color,dashed)}</svg>`;
}
function comparisonPanel(){
 const choices=scopeOptions(peerYear,true);
 return `<section class="panel comparison">
  <div class="between controls">${chartHeading('comparison','Comparison')}
   <div class="tools">
    ${choose('compareMetric',comparisonMetrics.map(k=>[k,labels[k]]),compareMetric,'Comparison metric')}
    <label class="choose"><select id="peerYear" aria-label="Comparison season">${choices}</select>${ic('down',15)}</label>
    <button class="control" id="swap" title="Open ${scopeLabel(peerYear)} and compare with ${scopeLabel(selectedYear)}" aria-label="Swap seasons">${ic('swap',17)}</button>
   </div>
  </div>
  <div id="comparison" aria-live="polite"></div></section>`;
}
function compareSeasons(primary,other,k){
 // Keep the month/day cutoff identical even when one year has a leap day.
 const pair=[primary,other];
 if(pair.some(d=>d.range))return compareElapsed(pair,k);
 const cutoff=pair.map(d=>d.year===Number(d.asOf.slice(0,4))?d.asOf.slice(5,10):'12-31').sort()[0];
 const [month,date]=cutoff.split('-').map(Number);
 const lastDay=Math.min(date,...pair.map(d=>new Date(Date.UTC(d.year,month,0)).getUTCDate()));
 const end=pad(month)+'-'+pad(lastDay);
 const months=Array.from({length:month},(_,m)=>new Date(Date.UTC(2000,m,1)).toLocaleString('en-US',{month:'short',timeZone:'UTC'}));
 const series=pair.map(d=>{
  const rows=d.rows.filter(r=>r.start_time_local.slice(5,10)<=end);
  const total=totals(rows);
  const points=months.map((_,i)=>totals(rows.filter(r=>new Date(r.day).getUTCMonth()<=i))[k]);
  return {year:d.year,points,total,partial:k!=='count'&&total.coverage[k]!==total.count};
 });
 return comparisonChart(series,months,k,pair.some(d=>d.unavailable),'Jan 1 – '+months.at(-1)+' '+lastDay,lastDay);
}
function compareElapsed(pair,k){
 const length=Math.min(...pair.map(d=>(Math.min(d.end,day(d.asOf))-d.start)/dayMS+1));
 const stops=Array.from({length:Math.min(10,length)},(_,i)=>Math.round(length*(i+1)/Math.min(10,length)));
 const series=pair.map(d=>{
  const rows=d.rows.filter(r=>r.day<d.start+length*dayMS);
  const total=totals(rows);
  const points=stops.map(n=>totals(rows.filter(r=>r.day<d.start+n*dayMS))[k]);
  return {year:scopeLabel(d.year),points,total,partial:k!=='count'&&total.coverage[k]!==total.count};
 });
 return comparisonChart(series,stops.map(n=>'D'+n),k,pair.some(d=>d.unavailable),'First '+length+(length===1?' day':' days'));
}
function comparisonChart(series,months,k,incomplete,caption,lastDay){
 const month=months.length;
 const [a,b]=series,partial=series.some(s=>s.partial);
 const format=v=>v==null?'—':k==='time'?duration(v):k==='distance'?measure(v,units.distance,1):fmt(v);
 const diff=!incomplete&&!partial&&a.total.count&&b.total[k]>0?(a.total[k]/b.total[k]-1)*100:null;
 const change=incomplete?'Some activity details unavailable':!a.total.count||!b.total.count?'No activities for '+(!a.total.count?a.year:b.year):partial?'Partial data · available values only':diff==null?'No baseline for '+b.year:
  '<span class="delta '+(diff<0?'down':'')+'">'+(Math.abs(diff)<.05?'0%':(diff>0?'+':'−')+fmt(Math.abs(diff),1)+'%')+'</span> vs '+b.year;
 const legend=series.map((s,i)=>`<div class="seasonValue"><span class="series${i}">${chartLineKey('currentColor',i===1)}${s.year}</span><b>${format(s.total[k])}${s.partial?'*':''}</b></div>`).join('');
 const max=Math.max(1,...series.flatMap(s=>s.points));
 const lines=series.map((s,i)=>{
  const points=s.points.map((v,j)=>[(j+1)*1200/month,120-(v??0)/max*114]);
  const path='M0 120 '+points.map(([x,y])=>'L'+x+' '+y).join(' ');
  return `<g class="series${i}">${i?'':'<path d="'+path+' V120 H0 Z" fill="url(#shade)"/>'}
   ${chartLine(path,'currentColor',i===1)}</g>`;
 }).join('');
 const ticks=months.map((m,i)=>{
  const label=lastDay&&i===month-1?m+' '+lastDay:m;
  const tip=label+' · '+series.map(s=>s.year+' '+format(s.points[i])).join(' / ');
  return `<button class="month" aria-label="${tip}"><span>${m}</span><span class="tooltip">${tip}</span></button>`;
 }).join('');
 return `<div class="comparisonGrid">
   <div><p class="muted">${caption} · Cumulative</p>${legend}<p class="muted change">${change}</p></div>
   <div class="trend"><svg viewBox="0 0 1200 120" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="shade" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".16"/><stop offset="1" stop-color="currentColor" stop-opacity=".01"/></linearGradient></defs>
    ${lines}</svg>${ticks}</div>
  </div>`;
}
async function updateComparison(){
 const target=$('#comparison');
 if(!target)return;
 target.innerHTML='<p class="note">Loading the '+scopeLabel(peerYear)+' season…</p>';
 try{
  const other=await seasonData(peerYear);
  if(target.isConnected)target.innerHTML=compareSeasons(data,forSport(other),compareMetric);
 }catch(err){
  target.innerHTML='<p class="note">'+esc(err.message)+' <button class="textlink">Retry comparison</button></p>';
  target.querySelector('button').onclick=updateComparison;
 }
}
function clearRides(){
 autoRefresh.cancel();
 showRefreshTime(null);
 Fitness.reset();
 Insights.reset();
 Planning.reset();
 requests.abort();
 requests=new AbortController();
 markers=[];seasonError='';
 if(isNative(selectedYear)){selectedYear=yearNow;setScopeURL(yearNow)}
 if(isNative(peerYear))peerYear=defaultPeer(selectedYear);
 seasons.clear();
 sport=enabledSports()[0];yearViews={};selectedRide=null;
 data=undefined;weekly=[];seasonGroups={};week=undefined;filter='';query='';loading=false;
 $('#refresh').classList.remove('busy');$('#refresh').disabled=false;
 $('#status').textContent='';$('#source').textContent='';
 if(modal.open)modal.close();
 modal.replaceChildren();
 updateYear();
}
function profilePage(){
 const connected=!!apiKey;
 const {min,max,defaultDays}=ReviewData.comparisonPeriod;
 const field=(id,label,options,selected)=>`<div class="setting"><label for="${id}">${label}</label>${choose(id,options,selected,label)}</div>`;
 $('#status').textContent='';
 $('#source').textContent='TrainLog · Profile and settings';
 view.innerHTML=`
  <section class="hero"><div class="kicker">Profile &amp; settings</div>
   <h1>${connected?'Your profile':'Connect your activities'}</h1>
   ${connected?'':'<p class="intro">Bring your training seasons into TrainLog.</p>'}
   <div class="actions">
    ${connected?`<a class="control row" href="#${returnPage}">${ic('prev',16)} Back to dashboard</a>`:''}
    ${TrainLogPWA.available()?`<button class="control" id="installApp" type="button">${ic('download',16)} Install TrainLog</button>`:''}
   </div>
  </section>
  <form id="settingsForm" autocomplete="off">
   <section class="panel sportSettings" aria-labelledby="sportsHeading">
    <div><h2 id="sportsHeading">Sports</h2>
     <p class="note">Choose which sports appear in the header. Fitness always includes all sports.</p>
     <p id="sportsError" role="alert" hidden>Keep at least one sport enabled.</p></div>
    <div class="sportOptions">${Object.entries(sportNames).map(([id,name])=>
     `<label class="sportToggle">${ic(id==='cycling'?'bike':'run',20)}${name}
       <input type="checkbox" role="switch" name="sports" value="${id}" ${enabledSports().includes(id)?'checked':''}>
     </label>`).join('')}</div>
   </section>
   <section class="panel connection">
    <div class="between"><h2>${badge('key',tones.distance)} Intervals.icu</h2>
    <span class="connectionState ${connected?'saved':''}">${connected?'Key saved':'Not connected'}</span></div>
    <p class="explain">Find your personal key in <a class="textlink" href="https://intervals.icu/settings" target="_blank" rel="noopener noreferrer">Intervals.icu settings ↗</a> under Developer Settings.</p>
    <label for="apiKey">${connected?'Replace API key':'Personal API key'}</label>
    <input id="apiKey" type="password" maxlength="256" placeholder="${connected?'Leave blank to keep your saved key':'Paste your API key'}" autocomplete="off" spellcheck="false" autocapitalize="off" aria-describedby="privacy" ${connected?'':'required'}>
    <p id="privacy" class="note">TrainLog saves the key in this browser’s local storage and sends it only to Intervals.icu. It also stores training, wellness and calendar data for offline use. Anyone with access to this browser profile can read them. Use a trusted device.</p>
    ${connected?`<button id="disconnect" type="button">Remove key and disconnect</button>
    <div class="historyPanel">
     <div class="row"><h3>Offline data</h3>
      <button id="syncInfo" class="icon infoButton" type="button" aria-label="About offline data">${ic('info',16)}</button></div>
     <div class="storageTotal"><strong id="storedSize">…</strong> <span>estimated on this device</span></div>
     <div class="note" id="storedCounts"></div>
     <div class="historyLine"><span id="historyStatus" role="status"></span><strong id="historyPercent"></strong></div>
     <progress id="historyProgress" max="100" aria-label="History sync progress" hidden></progress>
     <div id="historyChanges" class="note" role="status" hidden></div>
     <label class="streamOption"><input id="includeStreams" type="checkbox"> Include sensor streams</label>
     <label class="streamOption" hidden><input id="replaceStreams" type="checkbox"> Re-download even unchanged streams</label>
     <div class="historyActions"><button id="syncAll" type="button" class="control">Sync all</button>
      <button id="clearSync" class="textlink" type="button">Clear saved data</button></div>
    </div>`:''}
   </section>
   <section class="panel preferences">
    <h2>${badge('settings',tones.time)} Preferences</h2>
    <div class="setting"><label for="displayName">Display name</label><input id="displayName" maxlength="36" placeholder="Optional" value="${esc(settings.name)}"></div>
    ${field('distanceUnit','Distance, speed & pace',[['km','Kilometers · km/h'],['mi','Miles · mph']],units.distance)}
    ${field('heightUnit','Elevation',[['m','Meters'],['ft','Feet']],units.climb)}
    ${field('tempUnit','Temperature',[['C','Celsius · °C'],['F','Fahrenheit · °F']],units.temp.slice(1))}
    <div class="setting"><div class="row"><label for="reviewPeriod">Training period</label>
     <button id="reviewInfo" class="icon infoButton" type="button" aria-label="About the training period">${ic('info',16)}</button></div>
     ${choose('reviewPeriod',Object.entries(periodNames),reviewMode(),'Training period')}</div>
    ${field('weekStart','Start of week',weekDays.map(n=>[n,weekdays[n]]),firstDay())}
    <div class="setting">
     <div class="row"><label for="comparisonDays">Comparison period</label>
      <button type="button" class="icon infoButton" id="comparisonInfo" aria-label="About the comparison period">${ic('info',16)}</button></div>
     <div class="comparisonInput"><input type="number" id="comparisonDays" min="${min}" max="${max}" step="1" required inputmode="numeric" aria-describedby="comparisonUnit" value="${ReviewData.comparisonDays(settings.comparisonDays)}"><span id="comparisonUnit">days</span></div>
    </div>
    <div class="setting"><div class="row"><label for="autoRefresh">Auto-refresh</label>
     <button id="autoRefreshInfo" class="icon infoButton" type="button" aria-label="About auto-refresh">${ic('info',16)}</button></div>
     ${choose('autoRefresh',refreshChoices,refreshMinutes(),'Auto-refresh')}</div>

    ${field('appearance','Appearance',[['','System'],['light','Light'],['dark','Dark']],preference||'')}
    <fieldset class="themePicker"><legend>Colour theme</legend>
     <div class="themeChoices">${Object.entries(colourThemes).map(([id,name])=>
      `<label class="themeChoice">
       <input type="radio" name="palette" value="${id}" ${savedPalette()===id?'checked':''}>
       <span class="themeSample" data-palette="${id}" aria-hidden="true"></span>${name}
      </label>`).join('')}</div>
    </fieldset>
   </section>
   <div class="saveRow"><span id="formMessage" role="status"></span>
    <button class="primary" type="submit">${connected?'Save changes':'Connect & save'} ${ic('arrow',17)}</button>
   </div>
  </form>`;
 if($('#installApp'))$('#installApp').onclick=TrainLogPWA.install;
 $('#settingsForm').onsubmit=saveProfile;
 $('#autoRefreshInfo').onclick=()=>show('Auto-refresh','<p>Check for new activities in the selected range every 1, 5 or 10 minutes. The default is 5 minutes. Only changed activity data refreshes your charts and tables. A brief notification confirms the update. Choose Off to refresh manually.</p><p>Checks pause while the tab is hidden, you’re offline, a dialog is open, or you’re in Profile or Planning. An overdue check runs when you return.</p>');
 HistorySync.bind();
 if(connected)$('#syncInfo').onclick=()=>show('Offline data','<p>Sync all downloads activity summaries and charts, wellness readings, calendar entries, seasons and best efforts for all sports. After the first sync, Resync all checks every recorded year for additions, edits and removals, even if an activity kept the same date and ID. Counts compare activities with this device’s saved copy. Keep this tab open. Pause and resume to reuse saved batches.</p><p>Include sensor streams downloads time, power and heart rate for new and changed activities or missing streams. If only raw samples changed, select Re-download even unchanged streams. This makes one request per activity and may take much longer. Original recording files are excluded.</p><p>Storage estimates count the saved keys and data in this browser before database overhead or compression. The API key and app files are excluded.</p><p>TrainLog reuses saved data across pages. The last seven days follow auto-refresh. Older days are checked daily when viewed. Use Refresh to check the selected range now.</p><p>Calendar changes require a connection. Use Clear saved data to remove local records. Opening the dashboard downloads them again. Disconnecting or replacing your key also clears these records.</p>');
 $('#reviewInfo').onclick=()=>show('Training period',`<p>Overview, Insights and Planning group your training by week, two-week block or calendar month. Season starts with the same grouping and lets you change it separately.</p>
  <p>Biweekly means consecutive 14-day blocks starting on your chosen weekday. Periods stop at the season boundary. The first and last months may also be partial.</p>
  <p>Calendar targets count toward the period containing their Monday. Switching the view leaves saved targets unchanged. The comparison period below controls how far back Insights looks.</p>`);
 $('#comparisonInfo').onclick=()=>show('Comparison period',`<p>Choose how many days before the selected training period to use for comparisons in Overview and Insights. The default is ${defaultDays} days. Enter a whole number from ${min} to ${max}.</p>
  <p>This sets the comparison period for best efforts, the aerobic benchmark, time in zones and recovery signals. When there’s no target or plan, TrainLog scales the daily average to the length of the selected training period.</p>
  <p>The previous period, YTD, All time and the Fitness and Fatigue calculations stay the same.</p>`);
 $('#appearance').onchange=previewTheme;
 $('.themePicker').onchange=previewTheme;
 $('.sportOptions').onchange=()=>{
  $('#sportsError').hidden=!!$('#settingsForm input[name="sports"]:checked');
 };
 if(connected)$('#clearSync').onclick=async event=>{
  const button=event.currentTarget;
  button.disabled=true;
  requests.abort();requests=new AbortController();
  seasons.clear();Insights.invalidate();data=undefined;weekly=[];seasonGroups={};showRefreshTime(null);
  const cleared=await TrainingSync.clear();
  if(cleared)HistorySync.reset();
  HistorySync.paint();HistorySync.measure();
  button.disabled=false;
  const message=$('#formMessage');
  if(message){
   message.textContent=cleared?'Saved training data cleared. Your profile is unchanged.':'Could not clear offline data. Clear site data in your browser.';
   message.scrollIntoView({block:'nearest'});
  }
 };
 if(connected)$('#disconnect').onclick=async()=>{
  try{localStorage.removeItem(stateSlot);localStorage.removeItem(keySlot)}catch{
   $('#formMessage').textContent='Cannot remove the key. Clear site data in your browser.';return;
  }
  HistorySync.reset();
  apiKey='';clearRides();
  delete settings.syncId;
  localStorage.setItem(settingsSlot,JSON.stringify(settings));
  const cleared=await TrainingSync.clear();
  render();
  $('#formMessage').textContent=cleared?'Key removed. Activity data cleared.':'Key removed. Clear browser site data to remove offline records.';
 };
}
async function saveProfile(event){
 event.preventDefault();
 const form=event.currentTarget, message=$('#formMessage'), submit=form.querySelector('button[type=submit]');
 if(submit.disabled)return;
 const candidate=$('#apiKey').value.trim();
 const sports=new FormData(form).getAll('sports');
 if(!sports.length){
  $('#sportsError').hidden=false;
  $('#settingsForm input[name="sports"]').focus();
  return;
 }
 if(!candidate&&!apiKey){message.textContent='Enter your API key.';return}
 const nextSettings={sports,palette:form.elements.palette.value,name:$('#displayName').value.trim(),distance:$('#distanceUnit').value,
  climb:$('#heightUnit').value,temp:$('#tempUnit').value,weekStart:Number($('#weekStart').value),
  autoRefresh:Number($('#autoRefresh').value),reviewPeriod:$('#reviewPeriod').value,comparisonDays:$('#comparisonDays').valueAsNumber};
 nextSettings.syncId=(candidate&&candidate!==apiKey)||!settings.syncId?crypto.randomUUID():settings.syncId;
 const theme=$('#appearance').value;
 let verified;
 if(candidate){
  message.textContent='Checking access to your activities…';
  for(const control of form.elements)control.disabled=true;
  try{verified=await readSeason(candidate!==apiKey&&isNative(selectedYear)?yearNow:selectedYear,candidate,requests.signal,true)}
  catch(error){message.textContent=error.message;return}
  finally{for(const control of form.elements)control.disabled=false}
  if(!form.isConnected)return;
 }
 try{
  localStorage.setItem(settingsSlot,JSON.stringify(nextSettings));
  localStorage.setItem('velolog-theme',theme);
  if(verified&&candidate!==apiKey){
   localStorage.removeItem(stateSlot);
   localStorage.setItem(keySlot,candidate);
  }
 }catch{
  message.textContent='Allow local storage in this browser to save your profile.';return;
 }
 if(settings.syncId!==nextSettings.syncId){
  HistorySync.reset();
  if(settings.syncId)await TrainingSync.clear();
  settings.syncId=nextSettings.syncId;
 }
 if(verified){
  $('#apiKey').value='';
  if(candidate!==apiKey)clearRides();
  else seasons.clear();
  apiKey=candidate;
  await verified.seed(requests.signal);
  delete verified.seed;
  if(!await loadSeasons())return;
  if(verified.year===selectedYear&&!verified.range)seasons.set(selectedYear,Promise.resolve(verified));
 }
 if(nextSettings.reviewPeriod!==reviewMode())seasonPeriod=nextSettings.reviewPeriod;
 if(nextSettings.autoRefresh!==refreshMinutes())autoRefresh.cancel();
 settings=nextSettings;preference=theme;updateUnits();applyTheme();
 const keepSport=sports.includes(sport);
 if(!keepSport)sport=sports[0];

 if(data)processYear(verified||data,keepSport);
 updateYear();
 saveState();
 if(route()===returnPage)navigate();
 else location.hash=returnPage;
}
function render(){
 const profile=page()==='profile';
 const fitness=page()==='fitness';
 if(document.body.classList.contains('profilePage'))applyTheme();
 if(profile||fitness||data||page()==='planning')saveState();
 document.body.classList.toggle('planningPage',page()==='planning');
 document.body.classList.toggle('profilePage',profile);
 document.body.classList.toggle('fitnessPage',fitness);
 document.body.classList.toggle('runningPage',isRun()&&!fitness&&!profile);
 if(profile)$('#profile').setAttribute('aria-current','page');
 else $('#profile').removeAttribute('aria-current');
 document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('active',a.hash==='#'+page()));
 if(profile){profilePage();return}
 if(fitness){Fitness.open();return}
 if(page()==='planning'){Planning.open();return}
 if(!data)return;
 showRefreshTime(refreshTimes.get(data.activities));
 const b=weekly[week],season=page()==='season',current=season?totals(data.rows):b;
 const list='<section class="panel tablebox"><div class="between"><h2>'+(isRun()?'Runs':'Rides')+' '+currentLabel().toLowerCase()+' <span>'+b.count+'</span></h2><a href="#rides" class="textlink row">View activities &nbsp;'+ic('arrow',16)+'</a></div>'+table(b.rows)+'<p class="note">'+b.count+(b.count===1?' activity on ':' activities on ')+b.days+' '+(isRun()?'running':'riding')+(b.days===1?' day. ':' days. ')+(b.count>b.days?'Separate activities on the same day count individually.':'')+'</p></section>';
 const review=page()==='weekly'||page()==='insights';
 const section=review?'<div class="reviewUI" id="'+(page()==='weekly'?'weeklyReview':'analysis')+'"></div>':'';
 view.innerHTML=hero()+(page()==='rides'?activities():page()==='insights'?section+list:
  stats(current,season?null:weekly[week-1])+(season?comparisonPanel():section)+'<div class="charts">'+plot()+mix(current)+'</div>'+(season?periodList():list));
 const painted=review?Insights.open(b):season?updateComparison():null;
 for(const button of view.querySelectorAll('.stat .infoButton')){
  button.onclick=()=>explainStat(button.dataset.help,current,weekly[week-1]);
 }
 $('#source').textContent=data.rows.length+' '+sport+(data.rows.length===1?' activity':' activities')+' · Updated '+data.asOf.slice(0,16).replace('T',' ')+' local time';
 if(seasonError)view.insertAdjacentHTML('afterbegin','<p class="note" role="status">Training seasons unavailable. Showing calendar years. Refresh to retry.</p>');
 if(data.unavailable)view.insertAdjacentHTML('beforeend','<p class="note">Excluded '+data.unavailable+' entries with missing activity details.</p>');
 if(data.rows.some(r=>r.durationFlag))view.insertAdjacentHTML('beforeend','<p class="note">Moving times over 24 hours or longer than elapsed time were excluded as unreliable. Check the original activities.</p>');
 if($('#search'))$('#search').oninput=e=>{query=e.target.value;saveState();$('#results').innerHTML=table(filtered(),true);$('#matches').textContent=filtered().length}
 return painted;
}
function show(title,contents){
 modal.innerHTML='<div class="between"><h2 id="modalName">'+esc(title)+'</h2><button class="icon" id="close" aria-label="Close">'+ic('close',22)+'</button></div>'+contents;
 modal.showModal();$('#close').onclick=()=>modal.close()
}
function picker(){
 show('Select '+periodUnit()+' · '+scopeLabel(selectedYear),'<div class="weeks">'+[...weekly].reverse().map(b=>'<button class="'+(b.index===week?'active':'')+'" data-week="'+b.index+'">'+b.label+'<span>'+rangeText(b)+'</span><span>'+measure(b.distance,units.distance,1)+'</span></button>').join('')+'</div>');
 $('.weeks .active')?.scrollIntoView({block:'center'})
}
function detail(r){
 selectedRide=r.id;saveState();
 const pairs=[['Distance',r.distance_m==null?null:measure(distance(r.distance_m),units.distance,2)],['Elevation gain',r.elevation_gain_m==null?null:measure(elevation(r.elevation_gain_m),units.climb)],['Moving time',duration(r.moving_time_s,true)],['Elapsed time',duration(r.elapsed_time_s,true)],r.sport==='running'?['Average pace',pace(r)]:['Average speed',measure(speed(r.average_speed_mps),units.speed,1)],[r.average_temp_c==null&&r.weather_temp_c!=null?'Weather temperature':'Average temperature',measure(temperature(r.average_temp_c??r.weather_temp_c),units.temp,1)],['Average HR',r.average_hr_bpm!=null?fmt(r.average_hr_bpm)+' bpm':null],['Maximum HR',r.max_hr_bpm?fmt(r.max_hr_bpm)+' bpm':null],['Average power',r.average_power_w!=null?fmt(r.average_power_w)+' W':null],['Normalized power',r.weighted_avg_power_w?fmt(r.weighted_avg_power_w)+' W':null],['Cadence',r.average_cadence?fmt(r.average_cadence)+(r.sport==='running'?'':' rpm'):null],['Training load',r.training_load_intervals==null?null:fmt(r.training_load_intervals)+(r.power_load===r.training_load_intervals?' · Power':r.hr_load===r.training_load_intervals?' · HR':'')]];
 const b=weekly.find(b=>r.day>=b.start&&r.day<=b.end);
 const weekButton=b&&enabledSports().includes(r.sport)?'<button class="outline" data-week="'+b.index+'" data-sport="'+r.sport+'">See '+b.label+'</button>':'';
 show(r.title,'<p>'+esc(r.start_time_local.replace('T',' '))+' · '+esc(r.kind)+'</p>'+rideChart(r.skyline,true)+'<div class="details">'+pairs.map(([k,v])=>'<div>'+k+'<b>'+esc(v??'—')+'</b></div>').join('')+'</div><p>'+esc(r.device_name||'')+' · '+esc(r.id)+'</p><div class="between">'+weekButton+'<a class="textlink" target="_blank" rel="noopener" href="https://intervals.icu/activities/'+encodeURIComponent(r.id)+'">Open original activity ↗</a></div>')
 inspectRideChart(r.skyline);
}
function about(){
 show('TrainLog · About the data','<p>Your browser loads activities and daily fitness directly from your connected account. Refresh to fetch the displayed data again. This browser keeps a local copy of training and wellness data, activity details and calendar entries. In Profile, clear your saved data or disconnect to remove the data and your API key.</p><h3>Fitness</h3><p>Fitness (CTL) and fatigue (ATL) include all sports. The lower chart shows form, calculated as fitness minus fatigue before rounding. Select a day to pin its values. Press End to return to the last day.</p><h3>Comparison</h3><p>The header lists calendar years and training seasons. Season comparisons use equal numbers of days from each start. Calendar years use matching dates. Use the arrows to swap the two ranges.</p><h3>Training periods</h3><p>'+periodTitle()+' totals use each activity’s local start date. Periods include only dates in the selected range. Manage shared seasons in Planning. The first visit opens the latest active period for your sport. Your browser remembers the selection for each sport and year.</p><p>Overview, Season and Activities use the sport selected in the header. Each activity in that sport counts once. Simultaneous activities can inflate totals. The Fitness page always includes all sports.</p><h3>Training load</h3><p>Totals use the training load recorded for each activity. Missing measurements stay blank. Partial totals include available records only. Load comparisons require complete coverage in both periods.</p>')
}
function download(){
 const list=page()==='rides'?sorted(filtered(),'rides'):seasonGroups[seasonPeriod];
 const keys=page()==='rides'?['id','start_time_local','name','type','moving_time_s',...(isRun()?['pace_seconds_per_'+units.distance]:[]),'distance_'+units.distance,'elevation_gain_'+units.climb,'training_load_intervals','average_power_w','average_hr_bpm','temperature_'+units.temp.slice(1),'weather_temperature_'+units.temp.slice(1)]:['label','start','end','count','days','distance_'+units.distance,'moving_seconds','climb_'+units.climb,'load','load_coverage'];
 const cell=x=>{let s=String(x??'');return '"'+(typeof x==='string'&&/^\s*[=+@-]/.test(s)&&!/^-[0-9]+(\.[0-9]+)?$/.test(s)?"'":'')+s.replaceAll('"','""')+'"'};
 const rows=list.map(x=>page()==='rides'?[x.id,x.start_time_local,x.name,x.type,x.moving_time_s,...(isRun()?[paceSeconds(x)?.toFixed(1)]:[]),distance(x.distance_m)?.toFixed(3),elevation(x.elevation_gain_m)?.toFixed(1),x.training_load_intervals,x.average_power_w,x.average_hr_bpm,temperature(x.average_temp_c)?.toFixed(1),temperature(x.weather_temp_c)?.toFixed(1)]:[x.label,...[x.start,x.end].map(d=>new Date(d).toISOString().slice(0,10)),x.count,x.days,x.distance?.toFixed(3),x.time,x.climb?.toFixed(1),x.load,x.coverage.load]);
 const url=URL.createObjectURL(new Blob([[keys,...rows].map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download='TrainLog-'+sport+'-'+(page()==='rides'?'activities':page())+'-'+selectedYear+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)
}
document.addEventListener('click',e=>{
 if(!apiKey&&e.target.closest('nav a,.brand')&&$('#apiKey')){
  $('#formMessage').textContent='Enter your API key to open the dashboard.';
  $('#apiKey').focus();
 }
 const button=e.target.closest('button');
 if(button?.disabled)return;
 if(button?.matches('.chartHeading .infoButton')){
  explainChart(button.dataset.help);
 }else if(button?.dataset.sort){
  const {scope,sort:key,direction}=button.dataset;
  sorts[viewKey(scope)]={key,direction};saveState();
  if(scope==='rides')$('#results').innerHTML=table(filtered(),true);
  else if(scope==='weekly')$('#view .rideTable').outerHTML=table(weekly[week].rows);
  else $('#periodList').outerHTML=periodList();
  $('[data-sort="'+key+'"]').focus({preventScroll:true});
 }else if(button?.dataset.period){
  if(seasonPeriod===button.dataset.period)return;
  seasonPeriod=button.dataset.period;
  saveState();
  $('#trendPanel').outerHTML=plot();
  $('#periodList').outerHTML=periodList();
  $('.periodSwitch [aria-pressed="true"]').focus({preventScroll:true});
 }else if(button?.dataset.month||button?.dataset.range){
  query=button.dataset.month||button.dataset.range;filter='';location.hash='rides';
 }else if(button?.dataset.week!=null){
  if(button.dataset.sport&&button.dataset.sport!==sport){
   saveState();
   sport=button.dataset.sport;
   processYear(data,false);
   updateYear();
  }
  week=Number(button.dataset.week);
  if(modal.open)modal.close();
  if(page()!=='weekly'&&page()!=='insights'){location.hash='weekly';window.scrollTo(0,0)}else {render();if(button.classList.contains('col'))window.scrollTo(0,0)}
 }else if(e.target.closest('tr[data-id]'))detail(data.rows.find(r=>r.id===e.target.closest('tr[data-id]').dataset.id));
 else if(button?.id==='pick')picker();
 else if(button?.hasAttribute('data-phase'))Insights.phase();
 else if(button?.id==='currentWeek'){
  const y=(isNative(selectedYear)&&seasonAt(localDay())?.key)||new Date().getFullYear();
  if(!isNative(y)&&!years.includes(y))years.unshift(y);
  refresh(y,true);
 }
 else if(button?.id==='swap')refresh(peerYear);
 else if(button?.id==='csv')download();
});
view.onchange=e=>{
 if(e.target.id==='metric'){
  trendMetrics[page()]=e.target.value;
  saveState();
  $('#trendPanel').outerHTML=plot();
  $('#metric').focus({preventScroll:true});
  return;
 }
 else if(e.target.id==='span')span=Number(e.target.value);
 else if(e.target.id==='filter')filter=e.target.value;
 else if(e.target.id==='peerYear')peerYear=scopeKey(e.target.value);
 else if(e.target.id==='compareMetric')compareMetric=e.target.value;
 else return;
 render()
};
function navigate(){
 autoRefresh.schedule();
 Fitness.stop();
 Planning.stop();
 if(location.protocol==='file:')history.replaceState({velolog:true},'');
 if(route()!=='profile')returnPage=route();
 if(modal.open)modal.close();
 window.scrollTo(0,0);
 if(page()==='profile'){
  if(!apiKey&&$('#settingsForm'))return;
  render();return;
 }
 if($('#settingsForm'))view.replaceChildren();
 render();
 if(page()==='fitness'||page()==='planning')return;
 const y=scopeKey(new URLSearchParams(location.search).get('year'));
 if(location.protocol!=='file:'&&validScope(y)&&selectedYear!==y)refresh(y);
 else if(!data)refresh(selectedYear);
}
window.onhashchange=navigate;
window.addEventListener('pageshow',event=>{
 if(event.persisted)location.reload();
});
window.addEventListener('storage',e=>{
 if(e.key===settingsSlot){
  const next=JSON.parse(e.newValue||'{}');
  if(settings.syncId!==next.syncId)location.reload();
  return;
 }
 if(e.key!==keySlot&&e.key!==null)return;
 apiKey=localStorage.getItem(keySlot)||'';
 clearRides();view.replaceChildren();startApp();
});
$('#refresh').innerHTML=ic('refresh',19);
$('#refresh').onclick=()=>{
 if(!navigator.onLine)return;
 TrainingSync.force();
 if(page()==='fitness'){autoRefresh.cancel();Fitness.open().finally(()=>autoRefresh.schedule(true));return}
 reloadSeasons()
};
$('#info').onclick=about;
modal.onclick=e=>{if(e.target===modal&&!Planning.busy()&&!SeasonEditor.busy()){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientY<r.top||e.clientX>r.right||e.clientY>r.bottom)modal.close()}};
document.addEventListener('visibilitychange',()=>autoRefresh.schedule());
window.addEventListener('online',()=>{
 if(apiKey&&page()!=='profile'&&!modal.open){
  TrainingSync.reconnect();
  if(page()==='fitness')Fitness.open().finally(()=>autoRefresh.schedule(true));
  else reloadSeasons();
 }
 else autoRefresh.schedule();
});
modal.onclose=()=>{autoRefresh.schedule();if(selectedRide&&!modal.open){selectedRide=null;saveState()}};
async function startApp(){
 updateYear();
 if(apiKey&&!await loadSeasons())return;
 navigate();
}
startApp();
