"use strict";
// Native seasons are points in the calendar. The next marker determines the end.
const SeasonBook=(()=>{
 const P=typeof module==='undefined'?PlanDraft:require('./plan.js');
 function build(events){
  const list=events.filter(e=>e.category==='SEASON_START').map(event=>{
   const start=P.startOf(event),id=String(event.id);
   if(!P.dateOK(start)||!/^\d+$/.test(id))throw Error('Invalid season marker. Check the calendar.');
   return {id,key:'s'+id,start,name:event.name||'Season '+start,description:event.description||'',event};
  }).sort((a,b)=>a.start.localeCompare(b.start));
  list.forEach((s,i)=>{
   const next=list[i+1];
   if(next?.start===s.start)throw Error('Multiple seasons start on '+s.start+'. Resolve this in your calendar.');
   s.end=next?P.add(next.start,-1):null;
  });
  return list;
 }
 const signature=list=>JSON.stringify(list.map(s=>P.signature(s.event)));
 const at=(list,date)=>list.findLast(s=>s.start<=date);
 function change(list,draft){
  const {id,remove,start}=draft;
  const old=list.find(s=>s.id===id);
  if((id||remove)&&(!old||!P.canEdit(old.event)))throw Error('This season is missing or protected.');
  if(remove)return {id,remove:true};
  if(!P.dateOK(start)||start<'1900-01-01'||start>'2100-12-31')throw Error('Choose a valid season start.');
  if(list.some(s=>s.id!==id&&s.start===start))throw Error('A season already starts on this date.');
  const name=draft.name.trim(),description=draft.description.trim();
  if(!name||name.length>120)throw Error('Enter a season name of up to 120 characters.');
  const body={name,description,start_date_local:start+'T00:00:00'};
  if(!old)body.category='SEASON_START';
  else if(P.matches({id,body},old.event))throw Error('No changes to save.');
  return {id,body};
 }
 return {build,signature,at,change};
})();
if(typeof module!=='undefined')module.exports=SeasonBook;

const SeasonEditor=(()=>{
 let busy=false;
 const pretty=d=>d?new Date(d).toLocaleDateString('en-GB',{timeZone:'UTC',day:'numeric',month:'short',year:'numeric'}):'Open end';
 const dates=s=>pretty(s.start)+' – '+pretty(s.end);
 function panel(){
  const current=seasonAt(localDay());
  return `<section class="panel" id="seasonManager">
   <div class="between"><h2>Seasons</h2>${seasonError?'<button class="outline" id="retrySeasons">Retry</button>':'<button class="primary" id="addSeason">Add season</button>'}</div>
   ${seasonError?'<p class="planHint" role="alert">Seasons unavailable. '+esc(seasonError)+'</p>':
   `<div class="planHint">Shared across sports. A new season ends the previous one the day before it starts.</div>
    ${markers.length?`<details><summary>${current?esc(current.name)+' · '+dates(current):'No active season'} <span>All seasons (${markers.length})</span></summary>
     <div class="seasonEntries">${[...markers].reverse().map(s=>`<div class="between seasonEntry"><div>
      <b>${esc(s.name)}</b>${s===current?' <span class="thisWeek">Current</span>':day(s.start)>localDay()?' <span class="planTag">Upcoming</span>':''}
      <div class="planHint">${dates(s)}</div>${s.description?'<div class="seasonDesc">'+esc(s.description)+'</div>':''}</div>
      <div class="planTools">${day(s.start)<=localDay()?`<button class="textlink" data-open-season="${s.key}">View</button>`:''}
      ${PlanDraft.canEdit(s.event)?`<button class="outline" data-edit-season="${s.id}">Edit</button>`:'View only'}</div></div>`).join('')}</div>
    </details>`:'<p class="planHint">Add your first season to compare training across calendar years.</p>'}`}
  </section>`;
 }
 function bind(){
  const root=$('#seasonManager');
  root.onclick=e=>{
   const btn=e.target.closest('button');
   if(!btn||busy)return;
   if(btn.id==='retrySeasons')reloadSeasons();
   if(btn.id==='addSeason')editor(markers);
   if(btn.dataset.editSeason)editor(markers,markers.find(s=>s.id===btn.dataset.editSeason));
   if(btn.dataset.openSeason)openSeason(btn.dataset.openSeason);
  };
 }
 function editor(list,old,draft=old){
  show(old?'Edit season':'Add season',`<form id="planForm">
   <label>Season name<input required maxlength="120" id="seasonName" placeholder="Spring racing" value="${esc(draft?.name||'')}"></label>
   <label>First day<input type="date" id="seasonStart" min="1900-01-01" max="2100-12-31" required value="${draft?.start||''}"></label>
   <label>Description (optional)<textarea id="seasonDescription" rows="3">${esc(draft?.description||'')}</textarea></label>
   <div class="planHint">The next season sets the end date. Activities, phases and targets keep their dates.</div>
   <div id="planError" role="alert"></div>
   <div class="planButtons">${old?'<button type="button" class="textlink" id="removeSeason">Delete season</button>':''}
   <button class="primary" type="submit" id="previewSeason">Preview changes</button></div></form>`);
  const preview=remove=>{
   const input={id:old?.id,remove,name:$('#seasonName').value,start:$('#seasonStart').value,description:$('#seasonDescription').value};
   try{
    const {body}=SeasonBook.change(list,input);
    const events=list.filter(s=>s!==old).map(s=>s.event);
    if(!remove)events.push({...body,category:'SEASON_START',id:old?.id||0});
    const result=SeasonBook.build(events);
    const affected=result.filter(s=>s.id===(old?.id||'0')||s.end!==list.find(x=>x.id===s.id)?.end);
    const line=s=>'<p><b>'+esc(s.name)+'</b><br>'+dates(s)+'</p>';
    show(remove?'Delete season?':'Review season',`<div class="planPreview">
     ${old?'<div>'+(remove?'Remove from calendar':'Before')+line(old)+'</div>':''}
     ${affected.length?'<div>After saving'+affected.map(line).join('')+'</div>':''}
     ${!remove&&body.description?'<div class="seasonDesc">'+esc(body.description)+'</div>':''}
     <div class="planHint">This changes season boundaries for all sports. Activities, workouts, phases and targets stay in place.</div>
     <div id="planProgress" role="status"></div>
     <div class="planButtons"><button id="backSeason" class="outline">Back</button>
     <button class="primary" id="saveSeason">${remove?'Delete season':'Save to calendar'}</button></div></div>`);
    $('#backSeason').onclick=()=>editor(list,old,input);
    $('#saveSeason').onclick=()=>save(list,input);
   }catch(err){$('#planError').textContent=err.message}
  };
  $('#planForm').onsubmit=e=>{e.preventDefault();preview(false)};
  if(old)$('#removeSeason').onclick=()=>preview(true);
 }
 async function save(list,draft){
  if(busy||list!==markers)return;
  busy=true;
  const session=requests;
  const cancel=e=>e.preventDefault();
  modal.addEventListener('cancel',cancel);
  modal.querySelectorAll('button').forEach(b=>b.disabled=true);
  const progress=$('#planProgress');
  progress.textContent='Checking and saving seasons…';
  try{
   const updated=await Intervals.saveSeason(list,draft,apiKey,session.signal);
   if(session!==requests)return;
   installSeasons(updated);
   modal.close();
   await Planning.open('Season '+(draft.remove?'deleted':'saved')+' and verified.');
  }catch(err){
   if(session!==requests)return;
   progress.textContent=err.message+' Refresh before trying again.';
   $('#close').disabled=false;
   $('.planPreview .planButtons').innerHTML='<button class="primary" id="reloadSeasons">Refresh seasons</button>';
   $('#reloadSeasons').onclick=()=>{modal.close();reloadSeasons()};
  }finally{busy=false;modal.removeEventListener('cancel',cancel)}
 }
 return {panel,bind,busy:()=>busy};
})();
