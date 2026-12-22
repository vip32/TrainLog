"use strict";
const Planning=(()=>{
 const P=PlanDraft;
 const iso=t=>new Date(t).toISOString().slice(0,10);
 const current=()=>P.monday(iso(localDay()));
 const pretty=(date,year=false)=>new Date(date).toLocaleDateString('en-GB',{timeZone:'UTC',day:'numeric',month:'short',year:year?'numeric':undefined});
 const span=(a,b)=>pretty(a,a.slice(0,4)!==b.slice(0,4))+' – '+pretty(b,true);
 const phases=['Base','Build','Peak','Taper','Recovery','Maintenance','Transition','Race','Preparation'];
 const weekNo=date=>{
  const thursday=P.add(date,3);
  const first=P.monday(thursday.slice(0,4)+'-01-04');
  return pad(1+Math.round((Date.parse(date)-Date.parse(first))/604800000));
 };
 const typeName=()=>isRun()?'Pace':'Power';
 const second=()=>isRun()?'pace':'power';
 const easyLabel=goals=>[goals.hr?'HR '+goals.hr+'%':'',goals[second()]?typeName()+' '+goals[second()]+'%':''].filter(Boolean).join(' · ');
 const dist=v=>v?measure(distance(v),units.distance,1):'—';
 const goalsText=v=>[v.time?duration(v.time):'',v.load?fmt(v.load)+' load':'',v.distance?dist(v.distance):''].filter(Boolean).join(' · ');
 const dateLimits=()=>({min:'2012-01-01',max:(yearNow+10)+'-12-31'});
 let anchor=null,session=null,saving=false;
 function restore(state){
  anchor=P.dateOK(state?.start)&&state.start>=dateLimits().min&&state.start<=dateLimits().max?state.start:null;
 }
 function state(){return {start:anchor}}
 function stop(){session?.controller.abort();session=null}
 function reset(){stop();anchor=null}
 const windowLabel=()=>({weekly:'12 weeks',biweekly:'6 periods',monthly:'3 months'})[reviewMode()];
 function planningWindow(date){
  if(reviewMode()==='weekly'){
   const from=P.monday(date);
   return {from,to:P.add(from,83),previous:P.add(from,-84),groups:[]};
  }
  const groups=[],count=reviewMode()==='monthly'?3:6;
  const bounds=t=>{
   const s=seasonAt(t);
   const range=isNative(selectedYear)&&s?{start:day(s.start),end:s.end?day(s.end):Infinity}:undefined;
   return ReviewData.periodBounds(t,reviewMode(),firstDay(),range);
  };
  let next=Date.parse(date),previous=bounds(next).start;
  for(let i=0;i<count;i++){
   const group=bounds(next);
   groups.push(group);
   next=group.end+dayMS;
   previous=bounds(previous-dayMS).start;
  }
  return {from:iso(groups[0].start),to:iso(groups.at(-1).end),previous:iso(previous),groups};
 }
 function header(from,to){
  return `<section class="hero smallHero"><div class="kicker">${sportNames[sport]} · ${span(from,to)}</div>
   <h1>Planning</h1><div class="actions">
   <div class="arrows"><button class="control" data-shift="-84" aria-label="Previous ${windowLabel()}">${ic('prev',17)}</button><button class="control" data-shift="84" aria-label="Next ${windowLabel()}">${ic('next',17)}</button></div>
   <button class="control" data-today>${ic('calendar',16)} ${currentLabel()}</button>
   <input type="date" aria-label="First date of planning window" class="control" id="planAnchor" value="${from}" min="${dateLimits().min}" max="${dateLimits().max}"></div></section>`;
 }
 function phaseTag(name){
  const tone=/^recovery|^taper/i.test(name)?'rest':/^build|^race|^peak/i.test(name)?'effort':'base';
  return `<span class="planTag ${tone}">${esc(name)}</span>`;
 }
 function phaseList(ctx){
  const {blocks,from,to}=ctx;
  const visible=blocks.filter(b=>b.start<=to&&b.end>=from);
  return `<section id="phases" class="panel">
   <div class="between"><h2>Training phases</h2><button class="primary" id="addPhase">${ic('calendar',16)} Add phase</button></div>
   ${visible.length?'<div class="phaseList">'+visible.map(block=>{
    const {name,start,end,event,easy,values}=block;
    const canEdit=event.category==='NOTE'&&event.sport===sport&&P.canEdit(event);
    const text=[goalsText(values),easyLabel(easy)].filter(Boolean).join(' · ');
    return `<div class="phaseItem"><div>${phaseTag(name)}<div class="planHint">${span(start,end)}</div></div>
     <div class="planDefaults">${esc(text||'No default targets')}</div>
     ${canEdit?`<button class="outline" data-edit-phase="${esc(event.id)}">Edit</button>`:'<span class="planHint">Calendar · View only</span>'}</div>`;
   }).join('')+'</div>':'<p class="planHint emptyPhases">No phases in this window. Set targets on their own or add a training block.</p>'}
  </section>`;
 }
 function weekRows(ctx,dates){
  const weeks=dates.map(start=>{
   const end=P.add(start,6);
   const cal=ReviewData.calendar(ctx.events,{start:Date.parse(start),end:Date.parse(end)},sport);
   const targets=P.weekly(ctx.events,start,sport);
   const notes=P.zoneNotes(ctx.events,start,sport);
   const locked=targets.length>1||notes.length>1||[...targets,...notes].some(t=>!P.canEdit(t));
   return {start,end,cal,locked};
  });
  const peak=Math.max(1,...weeks.map(w=>w.cal.target.load||0));
  const rows=weeks.map(({start,end,cal,locked})=>{
   const t=cal.target;
   const existing=P.weekly(ctx.events,start,sport).length||P.zoneNotes(ctx.events,start,sport).length;
   const now=start===current();
   const goals=easyLabel(cal.easy);
   return `<tr class="${now?'planNow':''}">
    <td><b>W${weekNo(start)}</b>${now?' <span class="thisWeek">Now</span>':''}<small>${pretty(start)} – ${pretty(end)}</small></td>
    <td>${cal.phase?phaseTag(cal.phase):'—'}</td>
    <td data-label="Time">${t.time?duration(t.time):'—'}</td>
    <td data-label="Load"><div class="planLoad">${t.load?`<span><i style="width:${100*t.load/peak}%"></i></span>${fmt(t.load)}`:'—'}</div></td>
    <td data-label="Distance">${dist(t.distance)}</td><td data-label="Z1–Z2">${esc(goals||'—')}</td>
    <td><div class="planTools">${existing&&!locked?`<button class="icon" data-copy-week="${start}" title="Copy targets to another week" aria-label="Copy targets from ${start}">${ic('copy',16)}</button>`:''}
    <button class="textlink" data-edit-week="${start}" ${locked?'disabled title="Multiple or protected targets. Check the source calendar."':''}>${locked?'Locked':existing?'Edit':'Set targets'}</button></div></td></tr>`;
  }).join('');
  return `<div class="planScroll"><table><thead><tr><th>Week</th><th>Phase</th><th>Time</th><th>Load</th><th>Distance</th><th>Z1–Z2</th><th>Actions</th></tr></thead><tbody>${rows}</tbody></table></div>`;
 }
 function weeklyTable(ctx){
  const grouped=ctx.groups.length>0;
  const body=grouped?ctx.groups.map((group,i)=>{
   const dates=ReviewData.mondays(group.start,group.end).map(iso);
   const cal=ReviewData.periodCalendar(ctx.events,group,sport);
   const assigned=dates.filter(date=>P.weekly(ctx.events,date,sport).length).length;
   const title=reviewMode()==='monthly'?new Date(group.start).toLocaleDateString('en-GB',{timeZone:'UTC',month:'long',year:'numeric'}):span(iso(group.start),iso(group.end));
   return `<div class="planGroup"><div class="between"><div><h3>${title}</h3>
    <div class="planHint">${dates.length?assigned+' of '+dates.length+' weeks targeted':'No Monday in this partial period'}</div></div>
    ${assigned?`<strong>${esc(goalsText(cal.target))}</strong>`:dates.length?`<button class="outline" data-edit-period="${i}">Set totals</button>`:''}</div>
    ${dates.length?weekRows(ctx,dates):''}</div>`;
  }).join(''):weekRows(ctx,Array.from({length:12},(_,i)=>P.add(ctx.from,7*i)));
  return `<section class="panel tablebox planTable"><div class="between"><h2>${periodTitle()} targets</h2><button class="textlink" id="planHelp">${ic('info',16)} How it works</button></div>
   <div class="planHint">Monday – Sunday · ${sportNames[sport]}${grouped?' · Each week counts toward the '+periodUnit()+' containing its Monday. Edit individual weeks below.':firstDay()!==1?' · Your dashboard uses the week containing each Monday.':''}</div>
   ${body}</section>`;
 }
 async function read(ctx,live=false){
  return Intervals.reviewCalendar(P.add(ctx.from,-366),P.add(ctx.to,366),apiKey,ctx.controller.signal,true,live);
 }
 async function open(message=''){
  stop();
  const ctx=session={controller:new AbortController(),...planningWindow(anchor||iso(localDay()))};
  const {from,to}=ctx;
  $('#source').textContent='Planning · '+sportNames[sport];
  $('#status').textContent='';
  view.innerHTML=header(from,to)+SeasonEditor.panel()+'<p class="loading" role="status">Reading calendar…</p>';
  SeasonEditor.bind();
  const move=date=>{
   const {min,max}=dateLimits();
   if(!P.dateOK(date))return;
   anchor=date<min?min:date>max?max:date;
   if(planningWindow(anchor).from===planningWindow(iso(localDay())).from)anchor=null;
   saveState();open();
  };
  $('#planAnchor').onchange=e=>move(e.target.value);
  for(const el of view.querySelectorAll('[data-shift]'))el.onclick=()=>move(Number(el.dataset.shift)<0?ctx.previous:P.add(to,1));
  $('[data-today]').onclick=()=>move(iso(localDay()));
  try{
   ctx.events=await read(ctx);
   if(ctx!==session)return;
   if(!seasonError)recordRefresh();
   ctx.blocks=P.phases(ctx.events,sport);
   $('.planningPage #view .loading').remove();
   view.insertAdjacentHTML('beforeend',(message?`<div id="planNotice" role="status">${esc(message)}</div>`:'')+phaseList(ctx)+weeklyTable(ctx));
   $('#addPhase').onclick=()=>editor(ctx,{kind:'phase',start:from});
   $('#planHelp').onclick=()=>show('Planning',`<p>Phases are optional. ${ctx.groups.length?'For an empty period, Set totals divides your goal across the Mondays in the period. ':''} Edit individual weeks to adjust the split or add zone goals. Set a weekly goal independently or fill the weeks of a phase. Targets are stored for the selected sport. A week belongs to the phase containing its Monday when applying defaults.</p><p>Copying and phase defaults skip weeks with existing targets. Edit a single week to override it. Weekly zone goals take precedence over phase goals.</p><p>Saved changes update your calendar after you approve a preview. Linked plans and shared or locked phases are view only. Workouts stay unchanged.</p>`);
   for(const el of view.querySelectorAll('[data-edit-period]'))el.onclick=()=>{
    const group=ctx.groups[Number(el.dataset.editPeriod)];
    editor(ctx,{kind:'period',start:iso(group.start),end:iso(group.end),count:ReviewData.mondays(group.start,group.end).length});
   };
   for(const el of view.querySelectorAll('[data-edit-phase]'))el.onclick=()=>editor(ctx,{kind:'phase',block:ctx.blocks.find(b=>String(b.event.id)===el.dataset.editPhase)});
   for(const el of view.querySelectorAll('[data-edit-week]'))el.onclick=()=>editor(ctx,{kind:'week',start:el.dataset.editWeek});
   for(const el of view.querySelectorAll('[data-copy-week]'))el.onclick=()=>editor(ctx,{kind:'week',start:el.dataset.copyWeek,copy:true});
  }catch(err){
   if(ctx!==session)return;
   const status=$('#view .loading');
   status.className='error';status.innerHTML=esc(err.message)+' <button id="planRetry">Retry</button>';
   $('#planRetry').onclick=()=>open();
  }
 }
 const numberInput=(id,label,v,max,step=1)=>`<label>${label}<input type="number" id="${id}" min="0" max="${max}" step="${step}" inputmode="${step===1?'numeric':'decimal'}" placeholder="—" value="${v||''}"></label>`;
 const dateInput=(id,label,v,min,max,locked=false)=>`<label>${label}<input type="date" id="${id}" required value="${v}" min="${min}" max="${max}" ${locked?'readonly':''}></label>`;
 function editor(ctx,options,previous){
  const {kind,block,copy}=options,isPhase=kind==='phase',isPeriod=kind==='period';
  const baseStart=block?.start||options.start;
  const old=!isPhase&&P.weekly(ctx.events,baseStart,sport)[0];
  const defaults=ctx.blocks.find(p=>p.start<=baseStart&&p.end>=baseStart);
  const note=P.zoneNotes(ctx.events,baseStart,sport)[0];
  const values=previous?.values||(isPeriod?{}:block?.values||(old?P.values(old):defaults?.values))||{};
  const easy=previous?.easy||block?.easy||(note?ReviewData.annotation(note).easy:{});
  const start=previous?.start||(copy?P.add(baseStart,7):baseStart);
  const title=isPeriod?'Set '+periodTitle().toLowerCase()+' totals':isPhase?(block?'Edit phase':'Add phase'):copy?'Copy weekly targets':old||note?'Edit weekly targets':'Set weekly targets';
  const min=block?P.add(ctx.from,-366):ctx.from;
  const max=P.add(ctx.to,365);
  const lock=!!(!isPhase&&!copy&&(old||note));
  const dateFields=isPeriod?`<b>${span(start,options.end)}</b>`:isPhase?
   dateInput('planStart','First day',start,min,ctx.to)+dateInput('planEnd','Last day',previous?.end||block?.end||(ctx.groups.length?iso(ctx.groups[0].end):P.add(start,27)),min,max):
   dateInput('planStart','Week of Monday',start,min,ctx.to<start?start:ctx.to,lock)+numberInput('repeatWeeks','Number of weeks',previous?.weeks||1,52);
  const label=previous?.name||block?.name||'Base';
  const placeholder=values.time?String(Math.floor(values.time%3600/60)):'';
  const fill=previous?previous.apply:!block;
  show(title,`<form id="planForm">
   <div class="planContext">${ic(isRun()?'run':'bike',17)} ${sportNames[sport]}${copy?' · From '+pretty(baseStart,true):''}</div>
   ${isPhase?`<label>Phase name<input id="phaseName" list="phaseOptions" maxlength="60" required value="${esc(label)}" autocomplete="off"></label>
    <datalist id="phaseOptions">${phases.map(n=>`<option value="${n}"></option>`).join('')}</datalist>`:''}
   <div class="planFields">${dateFields}</div>
   ${isPeriod?`<div class="planHint">Totals will be divided evenly across ${options.count} weekly calendar entries. You can adjust individual weeks after saving.</div>`:!isPhase?`<div class="planHint">${lock?'The first week will be updated. ':''}Additional weeks keep existing targets.</div>`:''}
   <h3>${isPeriod?'Period totals':isPhase?'Weekly defaults · Optional':'Weekly targets'}</h3>
   <div class="planFields goals">${numberInput('goalHours','Hours',Math.floor((values.time||0)/3600),isPeriod?168*options.count:168)}
   ${numberInput('goalMinutes','Minutes',placeholder,59)}
   ${numberInput('goalLoad','Load',values.load,2147483647)}
   ${numberInput('goalDistance','Distance ('+units.distance+')',values.distance?+distance(values.distance).toFixed(3):'',100000,'any')}</div>
   ${isPhase?`<label class="applyLine"><input id="applyDefaults" type="checkbox" ${fill?'checked':''}>Apply to weeks without targets</label>
    <div class="planHint">Applies to Mondays in this phase. Changing dates leaves previous weekly targets intact.</div>`:''}
   ${isPeriod?'':`<h3>Time in Z1–Z2 · Optional</h3>
   <div class="planFields">${numberInput('goalHR','Heart rate (%)',easy.hr,100)}${numberInput('goalSecondary',typeName()+' (%)',easy[second()],100)}</div>
   <div class="planHint">${isPhase?'Weekly zone overrides take priority.':'Leave empty to follow the phase.'}</div>`}
   <div id="planError" role="alert"></div>
   <div class="planButtons"><button type="button" class="outline" id="cancelPlan">Cancel</button><button class="primary" id="previewPlan" type="submit">Preview changes ${ic('arrow',16)}</button></div>
   </form>`);
  const num=id=>Number($('#'+id).value);
  if(!isPhase&&!isPeriod){
   const date=$('#planStart');
   date.onchange=()=>{if(P.dateOK(date.value))date.value=P.monday(date.value)};
   $('#repeatWeeks').min='1';$('#repeatWeeks').required=true;
  }
  $('#cancelPlan').onclick=()=>modal.close();
  $('#planForm').onsubmit=e=>{
   e.preventDefault();
   const v={load:num('goalLoad'),time:num('goalHours')*3600+num('goalMinutes')*60,
    distance:Math.round(num('goalDistance')*(units.distance==='mi'?1609.344:1000))};
   // Preserve the original precision when editing unrelated fields.
   const unchanged=id=>$('#'+id).value===$('#'+id).defaultValue;
   if(values.time&&unchanged('goalHours')&&unchanged('goalMinutes'))v.time=values.time;
   if(values.distance&&unchanged('goalDistance'))v.distance=values.distance;
   const goals={};
   if(!isPeriod&&num('goalHR'))goals.hr=num('goalHR');
   if(!isPeriod&&num('goalSecondary'))goals[second()]=num('goalSecondary');
   const draft={kind,sport,start:isPeriod?start:$('#planStart').value,values:v,easy:goals};
   if(isPeriod)draft.end=options.end;
   else if(isPhase)Object.assign(draft,{name:$('#phaseName').value.trim(),id:block?.event.id,end:$('#planEnd').value,apply:$('#applyDefaults').checked});
   else Object.assign(draft,{id:copy?null:old?.id,weeks:num('repeatWeeks'),copy:!!copy});
   try{
    const proposal=P.preview(draft,ctx.events);
    if(!proposal.changes.length)throw Error('No changes to save. Existing targets are preserved.');
    review(ctx,options,draft,proposal);
   }catch(err){$('#planError').textContent=err.message}
  };
 }

 function review(ctx,options,draft,proposal){
  const {changes,skipped}=proposal;
  const rows=changes.map(change=>{
   const {body,category,id}=change;
   const before=ctx.events.find(e=>e.id===id);
   const target=category==='TARGET',block=target?null:P.phase(body);
   const start=P.startOf(body)||P.startOf(before);
   const summary=target?goalsText(P.values(body)):block?
    [block.name,goalsText(block.values),easyLabel(block.easy)].filter(Boolean).join(' · '):
    easyLabel(ReviewData.annotation(body).easy)||'Inherit phase goals';
   const old=before&&(target?goalsText(P.values(before)):[P.phase(before)?.name,easyLabel(ReviewData.annotation(before).easy)].filter(Boolean).join(' · '));
   return `<div class="planChange"><div class="between"><b>${id?'Update':'Add'} · ${change.label}</b><span>${block?span(start,block.end):pretty(start,true)}</span></div>
    ${old?`<div class="planHint">Previously ${esc(old)}</div>`:''}<div>${esc(summary)}</div></div>`;
  }).join('');
  show('Review changes',`<div class="planPreview"><div class="planContext">${ic(isRun()?'run':'bike',17)} ${sportNames[sport]} · ${changes.length} calendar ${changes.length===1?'entry':'entries'}</div>
   <div class="planChanges">${rows}</div>
   ${skipped.length?`<p class="planHint">Skipped existing targets for ${skipped.map(v=>pretty(v,true)).join(', ')}.</p>`:''}
   <p class="planHint">Saving writes these changes to your calendar. Individual workouts stay unchanged.</p>
   <div role="status" id="planProgress"></div>
   <div class="planButtons"><button id="backPlan" class="outline">Back</button><button id="confirmPlan" class="primary">Save to calendar</button></div></div>`);
  modal.scrollTop=0;
  $('#backPlan').onclick=()=>editor(ctx,options,draft);
  $('#confirmPlan').onclick=()=>commit(ctx,draft,proposal);
 }
 async function commit(ctx,draft,proposal){
  if(ctx!==session||saving||sport!==draft.sport)return;
  saving=true;
  const progress=$('#planProgress'),buttons=modal.querySelectorAll('button');
  buttons.forEach(el=>el.disabled=true);
  const prevent=e=>e.preventDefault();
  modal.addEventListener('cancel',prevent);
  let done=0,attempted=false;
  try{
   progress.textContent='Checking for calendar changes…';
   const fresh=await read(ctx,true);
   if(ctx!==session)return;
   const checked=P.preview(draft,fresh);
   if(JSON.stringify(checked)!==JSON.stringify(proposal))throw Error('The calendar changed after preview. Refresh and review again.');
   for(const change of checked.changes){
    if(session!==ctx||!modal.open)break;
    progress.textContent='Saving and verifying '+(done+1)+' of '+checked.changes.length+'…';
    attempted=true;
    await Intervals.writePlanEvent(change,apiKey,ctx.controller.signal);
    done++;
   }
   if(ctx===session){
    modal.close();
    if(draft.start>ctx.to||draft.end&&draft.end<ctx.from)anchor=draft.start;
    saveState();
    await open(done+' calendar '+(done===1?'entry':'entries')+' saved and verified.'+(proposal.skipped.length?' Existing weekly targets were preserved.':''));
   }
  }catch(err){
   if(ctx!==session)return;
   const message=done?done+' of '+proposal.changes.length+' entries verified. ':
    attempted?'Save not verified. ':'No changes saved. ';
   progress.innerHTML='<div id="planFailure" role="alert">'+esc(message+err.message)+' Refresh the calendar before trying again.</div>';
   const actions=$('.planPreview .planButtons');
   actions.innerHTML='<button class="primary" id="reloadPlan">Refresh calendar</button>';
   $('#reloadPlan').onclick=()=>{modal.close();open()};
   $('#close').disabled=false;
  }finally{
   buttons.forEach(el=>el.disabled=false);
   modal.removeEventListener('cancel',prevent);
   if(attempted)Insights.invalidate();
   saving=false;
  }
 }
 return {open,restore,state,stop,reset,busy:()=>saving};
})();
