'use strict';
const Fitness=(()=>{
 const ranges={'7':'7 days','30':'30 days','42':'42 days','90':'90 days','6m':'6 months','1y':'1 year',custom:'Custom'};
 const zones=[
  {label:'Transition',min:20,color:'var(--transition)',detail:'Above +20',meaning:'A substantial drop in recent load.'},
  {label:'Fresh',min:5,color:'var(--ctl)',detail:'+5 to +20',meaning:'Recent load is lighter, as during a taper.'},
  {label:'Grey zone',min:-10,color:'var(--sub)',detail:'−10 to +5',meaning:'Recent load is close to your usual level.'},
  {label:'Optimal',min:-30,color:'var(--optimal)',detail:'−30 to −10',meaning:'Recent load is higher, typical of a build phase.'},
  {label:'High risk',min:-Infinity,color:'var(--risk)',detail:'Below −30',meaning:'Recent load is well above your usual level.'}
 ];
 const zone=v=>v==null?null:zones.find(z=>v>z.min||(v===-30&&z.min===-30));
 const iso=t=>new Date(t).toISOString().slice(0,10);
 const date=t=>short(t)+', '+new Date(t).getUTCFullYear();
 const valid=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(day(s))&&iso(day(s))===s&&s>='1900-01-01'&&day(s)<=localDay();
 let period='30',from,to,pin,request,observer,hoverTimer,snapshot;
 function restore(saved){
  if(saved&&Object.hasOwn(ranges,saved.period)&&typeof saved.period==='string'){
   if(saved.period==='custom'&&(!valid(saved.from)||!valid(saved.to)||saved.from>saved.to))return;
   period=saved.period;
   if(period==='custom'){from=saved.from;to=saved.to}
   if(valid(saved.pin))pin=saved.pin;
  }
 }
 function bounds(){
  if(period==='custom')return [day(from),day(to)];
  const end=localDay();
  if(period==='6m'||period==='1y'){
   const d=new Date(end),year=d.getUTCFullYear(),month=d.getUTCMonth()-(period==='6m'?6:12);
   const last=new Date(Date.UTC(year,month+1,0)).getUTCDate();
   return [Date.UTC(year,month,Math.min(last,d.getUTCDate())+1),end];
  }
  return [end-(Number(period)-1)*dayMS,end];
 }
 function picker(start,end){
  const field=(id,label,time)=>`<label>${label}<input type="date" id="${id}" value="${iso(time)}" min="1900-01-01" max="${iso(localDay())}" required></label>`;
  show('Date range',`<form id="fitnessDates">${field('fitFrom','From',start)}${field('fitTo','Through',end)}<button class="primary">Apply range</button></form>`);
  const first=$('#fitFrom'),last=$('#fitTo');
  last.min=first.value;
  first.oninput=()=>last.min=first.value;
  $('#fitnessDates').onsubmit=e=>{
   e.preventDefault();
   from=first.value;to=last.value;period='custom';pin=null;
   modal.close();open();
  };
 }
 function explain(key,row){
  const {ctl,atl,form,time}=row;
  const current=zone(form);
  const bands=()=>`<dl class="formBands">${zones.map(z=>
   `<dt style="color:${z.color}">${z.label}</dt><dd><b>${z.detail}</b> · ${z.meaning}</dd>`).join('')}</dl>`;
  const fitness='Fitness (CTL) is the 42-day exponentially weighted average of your daily training load across all sports. Recent days count more than older ones.';
  const fatigue='Fatigue (ATL) is the 7-day exponentially weighted average of your daily training load. It rises after hard sessions and falls more quickly than fitness on easy days.';
  const balance='Form is fitness minus fatigue. A negative value means you’ve trained harder recently than your longer-term average. A positive value means your recent load is lighter.';
  if(key==='chart'){
   show('How to read the fitness chart',`<div class="fitnessHelp">
    <p><strong style="color:var(--ctl)">Blue line</strong> · ${fitness}</p>
    <p><strong style="color:var(--atl)">Purple line</strong> · ${fatigue}</p>
    <p><strong>Lower chart</strong> · ${balance}</p>
    ${bands()}
    <p>Dots mark days with recorded activities. Hover or tap to see each activity’s load and the change in fatigue since the previous day. The change reflects all sports and recent training, so it can’t be attributed to one ride alone.</p>
    <p>The cards show the last day of the range. Gaps mean a reading is missing. Hollow dots below the chart mark activities on days without a fatigue reading.</p></div>`);
   return;
  }
  const [label,value,description]={
   fitness:['Fitness',fmt(ctl),`<p>${fitness}</p><p>Chronic training load (CTL) tracks how much training you’ve sustained over time. A rising line means your usual workload is increasing.</p>`],
   fatigue:['Fatigue',fmt(atl),`<p>${fatigue}</p><p>Acute training load (ATL) reflects recent training stress. Compare it with fitness to see whether you’ve been doing more or less than usual.</p>`],
   form:['Form',fmt(form),`<p>${balance}</p><p>Fitness ${fmt(ctl)} · Fatigue ${fmt(atl)}</p><p>TrainLog calculates form before rounding the displayed numbers. Both readings are required.</p>`],
   zone:['Form zone',current?.label||'—',`<p>The coloured bands group your form score by how far recent load differs from your usual training load. ${current?'Your form is '+fmt(form)+'.':'This day has no form score.'}</p>${bands()}<p>These bands describe training load. They can’t tell you how recovered you feel.</p>`]
  }[key];
  show(label,`<div class="fitnessHelp"><p><strong>${date(time)} · ${value==='—'?'No reading':value}</strong></p>${description}</div>`);
 }
 function cards(row,end){
  const {ctl,atl,form}=row||{},z=zone(form);
  const items=[
   ['fitness','Fitness',fmt(ctl),'42-day load · CTL','var(--ctl)'],
   ['fatigue','Fatigue',fmt(atl),'7-day load · ATL','var(--atl)'],
   ['form','Form',fmt(form),'Fitness − fatigue',z?.color],
   ['zone','Form zone',z?.label||'—',z?.detail||'No form data',z?.color]
  ];
  return `<section class="stats" aria-label="Metrics on ${date(end)}">`+items.map(([icon,label,value,note,color='var(--sub)'])=>
   `<div class="stat"><div class="label">${badge(icon,[color,'color-mix(in srgb,'+color+' 12%,transparent)'])}${label}${infoButton(icon,label)}</div>
    <div class="value" ${icon==='zone'?'style="color:'+color+'"':''}>${value}</div><div class="muted">${note}</div></div>`).join('')+'</section>';
 }
 function stop(){
  clearTimeout(hoverTimer);
  request?.abort();observer?.disconnect();
  request=observer=snapshot=null;
 }
 async function changedData(signal){
  const current=snapshot;
  if(!current)return;
  const [start,end]=bounds();
  const [records,changed]=await Promise.all([
   Intervals.fitness(iso(start-dayMS),iso(end),apiKey,signal),
   current.rows&&Intervals.activitiesChanged(iso(start),iso(end),current.rows,apiKey,signal,true)
  ]);
  if(current!==snapshot)return;
  const same=records.size===current.records?.size&&[...records].every(([d,v])=>{
   const old=current.records.get(d);
   return old&&old.ctl===v.ctl&&old.atl===v.atl;
  });
  if(!changed&&same&&current.rows&&current.end===end)return null;
  const activities=await Intervals.fitnessActivities(iso(start),iso(end),apiKey,signal);
  return current===snapshot?{records,activities}:undefined;
 }
 async function open(preloaded){
  stop();
  const [start,end]=bounds(),count=(end-start)/dayMS+1;
  if(pin&&(day(pin)<start||day(pin)>end))pin=null;
  saveState();
  $('#status').textContent='';
  $('#source').textContent='Daily wellness · All sports';
  view.innerHTML=`<section class="hero"><div class="kicker">All sports · ${count} ${count===1?'day':'days'}</div>
   <h1>Fitness</h1><div class="actions"><button id="fitRange" class="control">${ic('calendar',16)} ${date(start)} – ${date(end)} ${ic('down',14)}</button></div></section>
   <section class="panel" id="fitnessPanel"><div class="between"><div class="row"><h2>Training load</h2>${infoButton('chart','the fitness chart')}</div>
    <div class="periodSwitch" role="group" aria-label="Fitness range">${Object.entries(ranges).map(([id,label])=>
     `<button data-fitness-range="${id}" aria-pressed="${period===id}">${label}</button>`).join('')}</div></div>
    <div id="fitBody"><p class="empty" role="status">Loading fitness data…</p></div></section>`;
  $('#fitRange').onclick=()=>picker(start,end);
  $('#fitnessPanel .infoButton').onclick=()=>explain('chart',{});
  $('#fitnessPanel .periodSwitch').onclick=e=>{
   const choice=e.target.dataset.fitnessRange;
   if(choice==='custom')picker(start,end);
   else if(choice&&choice!==period){period=choice;pin=null;open()}
  };
  const controller=request=new AbortController();
  const body=$('#fitBody');
  const activityRequest=preloaded?.activities??Intervals.fitnessActivities(iso(start),iso(end),apiKey,controller.signal).catch(()=>null);
  let records;
  try{
   // Fetch the prior day's ATL to calculate the first visible change.
   records=preloaded?.records??await Intervals.fitness(iso(start-dayMS),iso(end),apiKey,controller.signal);
  }
  catch(error){
   if(controller.signal.aborted)return;
   snapshot={end};
   body.innerHTML=`<div class="error">${esc(error.message)} <button>Retry</button> <a href="#profile">Open profile</a></div>`;
   body.querySelector('button').onclick=open;
   return;
  }
  if(controller.signal.aborted)return;
  const days=Array.from({length:count},(_,i)=>{
   const time=start+i*dayMS;
   const current=records.get(iso(time)),previous=records.get(iso(time-dayMS))?.atl;
   const delta=previous!=null&&current?.atl!=null?current.atl-previous:null;
   return {time,...current,delta,activities:[]};
  });
  if(!days.some(d=>d.ctl!=null||d.atl!=null)){
   const activities=await activityRequest;
   if(controller.signal.aborted)return;
   snapshot={end,records,rows:activities&&[...activities.values()].flat()};
   if(activities)recordRefresh();
   body.innerHTML='<p class="empty">No fitness or fatigue values for this range. Try another date range.</p>';
   return;
  }
  $('#fitnessPanel').insertAdjacentHTML('beforebegin',cards(days.at(-1),end));
  for(const button of view.querySelectorAll('.stat .infoButton')){
   button.onclick=()=>explain(button.dataset.help,days.at(-1));
  }
  body.innerHTML=`<div class="fitReadout"><strong id="fitDate"></strong>
   <span style="--series:var(--ctl)">Fitness <b id="ctl"></b></span>
   <span style="--series:var(--atl)">Fatigue <b id="atl"></b></span>
   <span id="formSeries">Form <b id="form"></b></span><strong id="fitZone"></strong></div>
   <div class="fitCanvas"><div id="fitPlot" role="slider" aria-label="Day on fitness chart" tabindex="0" aria-valuemin="0" aria-valuemax="${count-1}" aria-controls="activityTip"></div>
    <div id="activityTip" role="group" aria-label="Activities on selected day" hidden></div></div>
   <div class="zoneKey">${zones.map(z=>`<span style="--series:${z.color}">${z.label}</span>`).join('')}</div>
   <p class="note"><span id="activityStatus">Loading activity details…</span> Select a day to pin it or use the arrow keys. The cards show ${date(end)}.</p>`;
  const plot=$('#fitPlot');
  observer=new ResizeObserver(()=>draw(plot,days));
  observer.observe(plot);
  const activities=await activityRequest;
  if(controller.signal.aborted)return;
  snapshot={end,records,rows:activities&&[...activities.values()].flat()};
  if(activities)recordRefresh();
  $('#activityStatus').textContent=!activities?'Activity details unavailable. Refresh to retry.':
   activities.size?'Hover or tap a dot, then select an activity to open its details.':'No recorded activities found for these dates.';
  if(activities?.size){
   for(const d of days)d.activities=activities.get(iso(d.time))||[];
   draw(plot,days);
  }
  if(selectedRide&&!modal.open){
   const saved=activities?.get(pin)?.find(r=>r.id===selectedRide);
   if(saved)openActivity(saved);
   else {selectedRide=null;saveState()}
  }
 }
 function openActivity(r){
  const type=r.sport?kind(r):r.type;
  detail({...r,day:day(r.start_time_local),title:r.name||type,kind:type});
 }
 function activityDetails(d){
  const rows=d.activities;
  const known=rows.filter(r=>r.training_load_intervals!=null);
  const total=known.length?fmt(sum(known,r=>r.training_load_intervals)):'—';
  const change=d.delta==null?'':` <b>${d.delta>=.05?'+':''}${fmt(Math.abs(d.delta)<.05?0:d.delta,1)}</b> vs prior day`;
  return `<div class="tipTitle"><strong>${date(d.time)}</strong><strong>${known.length&&known.length<rows.length?'Partial load':'Load'} ${total}</strong></div>
   <div class="tipFatigue">Fatigue ${fmt(d.atl,1)}${change}</div>`+rows.map((r,i)=>{
    const type=r.sport?kind(r):r.type;
    const details=[r.start_time_local.slice(11,16),type];
    if(r.distance_m!=null)details.push(measure(distance(r.distance_m),units.distance,1));
    if(r.moving_time_s!=null)details.push(duration(r.moving_time_s,true));
    return `<button type="button" class="tipActivity" data-row="${i}" aria-haspopup="dialog" aria-controls="dialog">
     ${ic(activityIcon(r),17)}
     <span><strong>${esc(r.name||type)}</strong><small>${esc(details.join(' · '))}</small></span>
     <b>${r.training_load_intervals==null?'—':fmt(r.training_load_intervals)}</b>${ic('next',14)}</button>`;
   }).join('');
 }
 function draw(plot,days){
  clearTimeout(hoverTimer);
  const w=plot.clientWidth,last=days.length-1;
  if(w<80)return;
  const compact=w<620,left=34,right=w-(compact?12:90),top=14,bottom=194,band=222,base=354;
  const x=i=>last?left+i*(right-left)/last:(left+right)/2;
  let peak=0,low=-40,high=30;
  for(const d of days){
   peak=Math.max(peak,d.ctl??0,d.atl??0);
   low=Math.min(low,Math.floor((d.form??0)/10)*10-3);
   high=Math.max(high,Math.ceil((d.form??0)/10)*10+3);
  }
  const step=Math.max(1,Math.ceil(peak/20)*5);
  const load=v=>bottom-v*(bottom-top)/(4*step),balance=v=>band+(high-v)*(base-band)/(high-low);
  const text=(x,y,label,anchor='end',fill='var(--sub)')=>`<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${fill}">${label}</text>`;
  let grid='',bands='',stops='';
  for(let i=0;i<=4;i++){
   const y=load(i*step);
   grid+=`<path d="M${left} ${y}H${right}" stroke="var(--line)" stroke-dasharray="3 4"/>`+text(left-8,y+4,step*i);
  }
  let y=band,prevLabel=-Infinity;
  const showLabels=!compact&&(base-band)*10/(high-low)>=14;
  for(const {label,min,color} of zones){
   const next=balance(Math.max(low,min));
   bands+=`<rect x="${left}" y="${y}" width="${right-left}" height="${next-y}" fill="${color}" opacity=".14"/>`;
   if(showLabels)bands+=text(right+10,(next+y)/2+4,label,'start',color);
   if(min>low&&next-prevLabel>=14){bands+=text(left-8,next+4,min);prevLabel=next}
   for(const pos of [y,next])stops+=`<stop offset="${(pos-band)/(base-band)}" stop-color="${color}"/>`;
   y=next;
  }
  $('.zoneKey').hidden=showLabels;
  const ticks=Math.min(last,Math.max(1,Math.floor((right-left)/80)));
  for(let t=0;t<=ticks;t++){
   const i=ticks?Math.round(t*last/ticks):0;
   grid+=text(x(i),377,short(days[i].time),!last?'middle':i===last?'end':i===0?'start':'middle');
  }
  // Start a new path after each missing reading, including separate fills for CTL.
  function series(key,scale,color){
   let path='',area='',dots='',start;
   days.forEach((d,i)=>{
    if(d[key]==null)return;
    const px=x(i).toFixed(2),py=scale(d[key]).toFixed(2);
    if(days[i-1]?.[key]==null)start=i;
    const segment=(start===i?'M':'L')+px+' '+py;
    path+=segment;
    if(key==='ctl')area+=segment;
    if(days[i+1]?.[key]==null){
     if(start===i)dots+=`<circle cx="${px}" cy="${py}" r="3" fill="${color}"/>`;
     if(key==='ctl')area+=`V${bottom}H${x(start)}Z`;
    }
   });
   return (area?`<path d="${area}" fill="url(#fitShade)"/>`:'')+`<path d="${path}" fill="none" stroke="${color}" stroke-width="${key==='atl'?1.8:2.4}" stroke-linejoin="round"/>${dots}`;
  }
  const radius=Math.max(1.7,Math.min(4.5,(right-left)/Math.max(1,last)*.34));
  const markers=days.map((d,i)=>{
   if(!d.activities.length)return '';
   const missing=d.atl==null;
   return `<circle class="activityPoint" data-index="${i}" cx="${x(i)}" cy="${missing?208:load(d.atl)}" r="${radius}"
    fill="${missing?'var(--surface)':'var(--atl)'}" stroke="${missing?'var(--atl)':'var(--surface)'}" stroke-width="${radius>3?1.6:1}"/>`;
  }).join('');
  plot.innerHTML=`<svg width="100%" height="386" aria-hidden="true"><defs>
   <linearGradient id="fitShade" x2="0" y2="1"><stop stop-color="var(--ctl)" stop-opacity=".24"/><stop offset="1" stop-color="var(--ctl)" stop-opacity=".02"/></linearGradient>
   <linearGradient id="zones" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${band}" y2="${base}">${stops}</linearGradient>
   </defs>${grid}${bands}${series('ctl',load,'var(--ctl)')}${series('atl',load,'var(--atl)')}${series('form',balance,'url(#zones)')}
   ${markers}<g id="fitCursor" pointer-events="none"><path d="M0 ${top}V${base}" stroke="var(--sub)" opacity=".7"/>${['ctl','atl','form'].map(k=>`<circle id="${k}Dot" r="4" stroke="var(--surface)" stroke-width="2"/>`).join('')}</g></svg>`;
  const pinned=()=>pin?(day(pin)-days[0].time)/dayMS:last;
  const tip=$('#activityTip');
  let index,showing;
  function inspect(i,showTip=true){
   clearTimeout(hoverTimer);
   if(i===index&&showTip===showing)return;
   showing=showTip;
   index=i;
   const d=days[i],z=zone(d.form),color=z?.color||'var(--sub)';
   tip.hidden=!showTip||!d.activities.length;
   if(!tip.hidden){
    tip.innerHTML=activityDetails(d);
    const px=x(i),py=d.atl==null?208:load(d.atl);
    const width=tip.offsetWidth,height=tip.offsetHeight;
    const side=px+width+14<=w?px+14:px>=width+14?px-width-14:null;
    tip.style.left=(side??Math.max(0,Math.min(w-width,px-width/2)))+'px';
    tip.style.top=Math.max(0,Math.min(386-height,side==null?bottom+12:py-height/2))+'px';
    tip.classList.toggle('belowPlot',height>330);
   }
   $('#fitCursor').setAttribute('transform','translate('+x(i)+' 0)');
   $('#fitDate').textContent=date(d.time);
   $('#fitZone').textContent=z?.label||'';
   $('#formSeries').style.setProperty('--series',color);
   $('#fitZone').style.color=color;
   for(const k of ['ctl','atl','form']){
    $('#'+k).textContent=fmt(d[k]);
    const dot=$('#'+k+'Dot');
    dot.style.display=d[k]==null?'none':'';
    dot.setAttribute('cy',k==='form'?balance(d[k]??0):load(d[k]??0));
    dot.setAttribute('fill',k==='form'?color:'var(--'+k+')');
   }
   plot.setAttribute('aria-valuenow',i);
   plot.setAttribute('aria-valuetext',`${date(d.time)}, Fitness ${fmt(d.ctl)}, Fatigue ${fmt(d.atl)}, Form ${fmt(d.form)}, ${z?.label||''}`+(tip.hidden?'':', '+tip.innerText));
  }
  const position=e=>e.target.dataset.index!=null?Number(e.target.dataset.index):Math.min(last,Math.max(0,Math.round((e.clientX-plot.getBoundingClientRect().left-left)*last/(right-left))));
  const select=i=>{pin=iso(days[i].time);inspect(i);saveState()};
  // Give the pointer time to cross neighbouring dates on its way into the popup.
  plot.onpointermove=e=>{
   if(modal.open||e.pointerType==='touch')return;
   const i=position(e);
   clearTimeout(hoverTimer);
   if(tip.hidden||e.target.dataset.index!=null)inspect(i);
   else if(i!==index)hoverTimer=setTimeout(()=>inspect(i),220);
  };
  tip.onpointerenter=tip.onfocusin=()=>clearTimeout(hoverTimer);
  plot.parentElement.onpointerleave=()=>{
   if(!modal.open&&!tip.contains(document.activeElement))inspect(pinned(),!!pin);
  };
  tip.onclick=e=>{
   const button=e.target.closest('button[data-row]');
   if(!button)return;
   select(index);
   openActivity(days[index].activities[Number(button.dataset.row)]);
  };
  function clearPin(){pin=null;inspect(last,false);saveState()}
  tip.onkeydown=e=>{
   if(e.key==='Escape'){plot.focus({preventScroll:true});clearPin()}
  };
  plot.onclick=e=>{
   const i=position(e);
   if(pin===iso(days[i].time))clearPin();
   else select(i);
  };
  plot.onkeydown=e=>{
   if(e.key==='Escape'){clearPin();return}
   const target={ArrowRight:index+1,ArrowLeft:index-1,Home:0,End:last}[e.key];
   if(typeof target==='number'){e.preventDefault();select(Math.max(0,Math.min(last,target)))}
  };
  inspect(pinned(),!!pin);
 }
 return {restore,changedData,state:()=>({period,from,to,pin}),open,stop,reset(){stop();period='30';from=to=pin=null}};
})();
