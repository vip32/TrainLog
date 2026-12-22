"use strict";
const Insights=(()=>{
 const R=ReviewData,finite=Number.isFinite;
 const periodDays=()=>R.comparisonDays(settings.comparisonDays);
 const periodLabel=()=>periodDays()+' days';
 const ids=['review','endurance','intensity','performance','recovery'];
 const names=['Training review','Endurance','Intensity','Performance','Recovery'];
 const marks=['calendar','form','zone','load','moon'];
 const blue='var(--blue)',purple='var(--violet)',green='var(--accent)',amber='var(--warm)';
 const colours=['#36b4aa','#44bb84','#e2b047','#f48b52','#e56781'];
 const iso=t=>new Date(t).toISOString().slice(0,10);
 const short=t=>new Date(t).toLocaleDateString('en-GB',{timeZone:'UTC',day:'numeric',month:'short'});
 const signed=(v,n=0)=>v==null?'—':Math.abs(v)<.5*10**-n?fmt(0,n):(v>0?'+':'')+fmt(v,n);
 const sensorLabel={hr:'Heart rate',power:'Power',pace:'Pace'};
 const effortPeriods={get prior(){return periodLabel()},get last(){return lastLabel()},ytd:'YTD',std:'STD',all:'All time'};
 // A refresh or a change of account replaces the season's activity array.
 const recordCache=new WeakMap();
 let section='review',sensors={},effortPeriod='prior',active=null;
 function restore(state){
  section=ids.includes(state?.section)?state.section:'review';
  effortPeriod=Object.hasOwn(effortPeriods,state?.effortPeriod)?state.effortPeriod:'prior';
  sensors={cycling:state?.cycling==='power'?'power':'hr',running:state?.running==='pace'?'pace':'hr'};
 }
 function invalidate(){active?.controller.abort();active=null}
 function reset(){invalidate();restore()}
 function state(){return {section,effortPeriod,...sensors}}
 const dot=c=>`<i class="dot" style="--sw:${c}"></i>`;
 const link=(text,id)=>`<a class="link" data-section="${id}" href="#insights">${text} ${ic('arrow',16)}</a>`;
 const note=t=>`<p class="footnote">${t}</p>`;
 const gap=t=>`<p class="dataGap">${t}</p>`;
 const pill=t=>`<span class="pill">${t}</span>`;
 const info=title=>`<button class="infoButton icon" data-explain="${esc(title)}" aria-label="About ${esc(title)}">${ic('info',16)}</button>`;
 const head=(title,side='',explain=false)=>`<div class="head"><h2>${title}${explain?info(title):''}</h2>${side}</div>`;
 const panel=(title,body,side='',explain=false)=>`<section class="panel">${head(title,side,explain)}${body}</section>`;
 const fig=(x,t='')=>`<div class="figure"><div class="large">${x}</div><b>${t}</b></div>`;
 const detailRow=(t,v)=>`<div class="reading"><span>${t}</span><b>${v}</b></div>`;
 const pair=(a,b)=>`<div class="twin">${a}${b}</div>`;
 const legend=entries=>`<div class="legendRow">${entries.map(([key,v,c])=>`<span class="inline">${dot(c)}${key} <b>${v}</b></span>`).join('')}</div>`;
 const reason=(ico,text,c=green)=>`<div class="reason"><span style="color:${c}">${ic(ico,17)}</span><span>${text}</span></div>`;
 const prog=(title,desc,v,c,plan)=>`<div class="progRow"><div class="between"><b>${title}</b><span>${desc}</span></div><div class="track"><span style="width:${Math.min(100,v)}%;background:${c}"></span>${plan?`<i style="left:${Math.min(100,plan)}%"></i>`:''}</div></div>`;
 const activityButton=(r,text,date='')=>`<button class="dateButton" data-effort="${esc(r.id)}"${date?` aria-label="${esc(text)} on ${date}"`:''}>${text}${ic('next',13)}${date?`<span class="tip" role="tooltip">${date}</span>`:''}</button>`;
 const nav=()=>`<div class="tabs" role="group" aria-label="Insight sections">${ids.map((k,i)=>`<button data-section="${k}" aria-pressed="${k===section}" class="${k===section?'on':''}">${ic(marks[i],17)}${names[i]}</button>`).join('')}</div>`;
 // Keep missing readings as visible gaps. Never draw a drop to zero for missing data.
 function plotLines(lines,w,h,lo,hi,small=false){
  return lines.map(([vs,c,,dashed])=>{
   const step=w/Math.max(1,vs.length-1);
   const coords=vs.map((v,i)=>finite(v)?`${vs.length===1?w/2:step*i},${h-(v-lo)*h/(hi-lo)}`:'');
   const path=coords.map((p,i)=>p?(coords[i-1]?'L':'M')+p:'').join('');
   return chartLine(path,c,dashed)+
     coords.map((p,i)=>!p||small&&i<coords.length-1?'':`<circle cx="${p.split(',')[0]}" cy="${p.split(',')[1]}" r="${dashed?5:small?3:4}" fill="${dashed?'none':c}" stroke="${dashed?c:'var(--surface)'}" stroke-width="${dashed?2:1.5}"/>`).join('');
  }).join('');
 }
 function spark(values,c){
  const vs=values.filter(finite);
  if(vs.length<2)return '';
  return `<svg class="spark" viewBox="-4 -4 98 36" preserveAspectRatio="none" aria-hidden="true">${plotLines([[values,c]],90,28,Math.min(...vs)-.1,Math.max(...vs)+.1,true)}</svg>`;
 }
 function chart(xs,series,precision=0,unit=''){
  const vals=series.flatMap(l=>l[0]).filter(finite);
  if(!vals.length)return gap('No recorded values for this period.');
  const lo=Math.min(...vals),hi=Math.max(...vals),minStep=10**-precision;
  const step=Math.max(minStep,Math.ceil((hi-lo)/3/minStep)*minStep);
  const min=Math.floor(lo/step)*step;
  const ticks=Array.from({length:5},(_,i)=>min+i*step);
  return `<div class="chartArea">${ticks.map((n,i)=>`<span class="tick" style="top:${100-25*i}%">${fmt(n,precision)}</span>`).join('')}<svg viewBox="0 0 500 158" preserveAspectRatio="none" aria-hidden="true">${ticks.map((n,i)=>`<path d="M0 ${158-i*39.5}H500" stroke="var(--line)" stroke-dasharray="4 4"/>`).join('')}${plotLines(series,500,158,min,ticks[4])}</svg>${xs.map((d,i)=>{
   const step=100/Math.max(1,xs.length-1);
   const reading=series.map(([vs,,label,,dates])=>{
    const value=fmt(vs[i],precision)+(unit&&finite(vs[i])?' '+unit:'');
    return label+' '+value+(dates?.[i]?'\n'+dates[i]:'');
   });
   return `<span class="hit${i>=(xs.length/2)?' alignEnd':''}" tabindex="0" aria-label="${d} ${esc(reading.join(', ').replaceAll('\n',' on '))}" style="left:${Math.max(0,step*(i-.5))}%;width:${xs.length===1?100:i&&i<xs.length-1?step:step/2}%"><span class="tip">${d}${reading.map(line=>`<span>${esc(line)}</span>`).join('')}</span></span>`;
  }).join('')}</div><div class="plotlabels" style="${xs.length===1?'justify-content:center':''}">${xs.map(d=>`<span>${d}</span>`).join('')}</div>`;
 }
 function compute(ctx){
  const {b,until,events,wellness,days}=ctx;
  const cal=R.periodCalendar(events,b,sport);
  const byDay=new Map(wellness.filter(r=>r?.id).map(r=>[r.id,r]));
  const readings=days.map(t=>byDay.get(iso(t))||{});
  const now=readings.at(-1),prev=readings.at(-2);
  const clipped=b.clipped,complete=b.end<localDay(),finalDay=b.end===localDay();
  const checkIn=[...wellness].filter(r=>r?.id>=iso(b.start)&&r.id<=iso(until)&&finite(r.fatigue)&&r.fatigue>0)
    .sort((a,b)=>b.id.localeCompare(a.id))[0];
  const missingLoad=data.activities.some(r=>r.day>=b.start&&r.day<=until&&!finite(r.training_load_intervals));
  const decision=R.advice({unit:periodUnit(),complete,clipped,finalDay,missingLoad,ctl:now.ctl,atl:now.atl,prevCtl:prev.ctl,prevAtl:prev.atl,
    count:b.count,coverage:b.coverage.load,phase:cal.phase,unavailable:ctx.failed.length,
    fatigue:checkIn?.fatigue});
  const prior=ctx.rows.filter(r=>r.day<b.start&&r.day>=ctx.windows.prior.from);
  const endurance=R.endurance(b.rows,prior,isRun());
  const sensor=sensors[sport];
  const zones=R.zones(b.rows,sensor);
  const old=R.zones(prior,sensor);
  const target=cal.easy[sensor];
  const change=zones.share!=null&&target?Math.ceil((target*zones.seconds/100-zones.bins[0]-zones.bins[1])/60):null;
  const shares=[zones.share];
  for(let to=b.start;to>ctx.windows.prior.from;){
   const from=Math.max(ctx.windows.prior.from,R.periodBounds(to-dayMS,reviewMode(),firstDay(),data.range&&to>data.start?data:undefined).start);
   shares.unshift(R.zones(prior.filter(r=>r.day>=from&&r.day<to),sensor).share);
   to=from;
  }
  return {...ctx,days,readings,now,prev,cal,decision,prior,endurance,sensor,zones,old,target,change,shares};
 }
 const signal=(id,title,num,sub,vals,c)=>`<a class="signal" ${id==='fitness'?'href="#fitness"':'href="#insights" data-section="'+id+'"'}><span class="topic">${title}${ic('next',14)}</span><div class="sparkwrap"><strong>${num}</strong>${spark(vals,c)}</div><span class="caption">${sub}</span></a>`;
 const output=r=>isRun()?r?.average_speed_mps:r?.average_power_w;
 const outputText=v=>v==null?'—':isRun()?pace({average_speed_mps:v}):fmt(v)+' W';
 function shareText(m){
  if(m.zones.share==null)return 'No recorded zone time';
  if(m.target)return `${m.target}% target · ${m.change>0?m.change+' min short':'met'}`;
  return m.old.share!=null?fmt(m.old.share)+'% over prior '+periodLabel():'No earlier zone time';
 }
 function summary(m){
  const {now,prev,readings,endurance:e,decision,sensor,zones}=m;
  const delta=k=>finite(now[k])&&finite(prev[k])?`<small style="color:${k==='atl'?purple:green}">${signed(now[k]-prev[k])}</small>`:'';
  const form=finite(now.ctl)&&finite(now.atl)?fmt(now.ctl-now.atl):'—';
  const outputDelta=e.change!=null?(isRun()?signed(e.change,1)+'% speed':signed(output(e.current)-e.reference)+' W')+' at similar HR':e.current?'No comparable prior effort':'No qualifying activity';
  return `<section class="panel">${head(periodTitle()+' review',link('View insights','review'))}<div class="signalGrid">
   ${signal('fitness','Fitness',fmt(now.ctl)+delta('ctl'),'All sports · '+(finite(prev.ctl)?fmt(prev.ctl)+(reviewMode()==='weekly'?' a week ago':' at the start'):'No prior reading'),readings.map(r=>r.ctl),blue)}
   ${signal('endurance','Endurance',outputText(output(e.current)),outputDelta,[...e.previous,e.current].map(output),green)}
   ${signal('intensity','Z1–Z2 · '+(sensor==='hr'?'HR':sensorLabel[sensor]),zones.share==null?'—':fmt(zones.share)+'%',shareText(m),m.shares,amber)}
   ${signal('recovery','Fatigue',fmt(now.atl)+delta('atl'),'All sports · Form '+form,readings.map(r=>r.atl),purple)}
  </div><div class="callout">${badge('form',tones.distance)}<div><h3>Next ${periodUnit()} · ${decision.title}</h3><div class="copy">${decision.copy}</div></div>${link('See why','recovery')}</div></section>`;
 }

 function targets({cal,b,failed,prior}){
  if(failed.includes('calendar'))return panel(periodTitle()+' targets',gap('Calendar unavailable. Retry to compare targets and planned workouts.'),pill(sportNames[sport]),true);
  const history=totals(prior);
  const progress=['time','load','distance'].map((k,i)=>{
   const convert=n=>k==='distance'?distance(n):n;
   const target=convert(cal.target[k]),planned=convert(cal.planned[k]);
   const average=prior.length&&history.coverage[k]===prior.length?history[k]*((b.end-b.start)/dayMS+1)/periodDays():null;
   const limit=target||planned||average;
   const actual=b[k];
   const print=v=>v==null?'—':k==='time'?duration(v):k==='distance'?measure(v,units.distance,1):fmt(v);
   const desc=print(actual)+(limit?' / '+print(limit):'');
   const partial=b.coverage[k]!==b.count;
   const coverage=target&&cal.covered[k]<cal.weekCount?cal.covered[k]+' of '+cal.weekCount+' weeks targeted':'';
   const caption=target&&planned?'Planned '+print(planned):!target&&planned?'Planned total':!target&&average?periodTitle()+' average over prior '+periodLabel():'';
   return (limit?prog(labels[k],desc,100*actual/limit,[green,purple,blue][i],planned&&target?100*planned/target:null):
    '<div class="progRow">'+detailRow(labels[k],print(actual))+'</div>')+
    (caption||coverage||partial?`<div class="footnote" style="margin-top:4px">${[caption,coverage,partial?'Partial · '+b.coverage[k]+' of '+b.count:''].filter(Boolean).join(' · ')}</div>`:'');
  }).join('');
  const n=cal.workouts.length;
  const matched=cal.workouts.filter(e=>e.id!=null&&b.rows.some(r=>r.paired!=null&&String(r.paired)===String(e.id))).length;
  return panel(periodTitle()+' targets',`<p class="caption">${esc(cal.phase||cal.plan||'No phase assigned')}</p>${progress}`+
    note([n?`${matched} of ${n} planned workouts linked to activities`:'',Object.keys(cal.target).length?'Bars show progress toward calendar targets.':'No calendar targets found for this sport.'].filter(Boolean).join(' · ')),pill(sportNames[sport]),true);
 }
 function verdict(m){
  const {prev,now,decision,sensor,cal}=m;
  const movement=(key,label)=>finite(prev[key])&&finite(now[key])?`${label} changed from <b>${fmt(prev[key])} to ${fmt(now[key])}</b>.`:`${label} · ${fmt(now[key])} at the end of the period.`;
  return panel('Next '+periodUnit(),`${fig(decision.title)}<p class="copy">${decision.copy}</p><div class="reasons">
   ${reason('fitness',movement('ctl','Fitness'),blue)}
   ${reason('fatigue',movement('atl','Fatigue'),purple)}
   ${reason('zone',`${sensorLabel[sensor]} Z1–Z2 · ${shareText(m)}.`,amber)}
   ${cal.phase?reason('calendar','Phase · '+esc(cal.phase)):''}</div>`+
   (section==='recovery'?link('Back to review','review'):link('Review recovery','recovery')),pill('All sports'),true);
 }
 function fitness({days,readings,now}){
  const form=finite(now.ctl)&&finite(now.atl)?fmt(now.ctl-now.atl):'—';
  return panel('Fitness & fatigue',legend([['Fitness',fmt(now.ctl),blue],['Fatigue',fmt(now.atl),purple],['Form',form,green]])+
   chart(days.map(short),[[readings.map(r=>r.ctl),blue,'Fitness'],[readings.map(r=>r.atl),purple,'Fatigue']])+
   `<div class="under"><a class="link" href="#fitness">Open Fitness ${ic('arrow',16)}</a></div>`,pill('All sports'),true);
 }
 function intensity({sensor,zones,b}){
  const toggle=`<div class="periodSwitch">${['hr',isRun()?'pace':'power'].map(k=>`<button data-sensor="${k}" aria-pressed="${k===sensor}">${sensorLabel[k]}</button>`).join('')}</div>`;
  const rows=zones.bins.map((n,i)=>`<div class="zoneRow"><span>${['Z1 · Recovery','Z2 · Endurance','Z3 · Tempo','Z4 · Threshold','Z5+ · High'][i]}</span><div class="track"><span style="width:${n*100/zones.seconds}%;background:${colours[i]}"></span></div><b>${n<60?n+'s':n<3600?Math.floor(n/60)+'m':duration(n)}</b><small>${fmt(n*100/zones.seconds)}%</small></div>`).join('');
  const body=zones.count?`<div class="slim">${rows}</div>`+note(`${duration(zones.seconds,true)} recorded · ${zones.count} of ${b.count} ${activityWord(b.count)} with ${sensorLabel[sensor].toLowerCase()} zones.`):
   gap(`No ${sensorLabel[sensor].toLowerCase()} zone times were recorded this ${periodUnit()}.`);
  return panel('Time in zones',body+(section==='review'?`<div class="under">${link('Explore intensity','intensity')}</div>`:''),toggle,true);
 }
 function share({cal,zones,old,target,change,sensor}){
  const bar=(n,p,c)=>p!=null?prog(n,fmt(p)+'%',p,c):'';
  return panel('Easy '+(isRun()?'running':'riding'),(zones.share!=null?fig(fmt(zones.share)+'% in Z1–Z2')+
   `<p class="caption">${duration(zones.bins[0]+zones.bins[1])} of ${duration(zones.seconds)} with ${sensorLabel[sensor].toLowerCase()}</p>`:'')+
   bar(currentLabel(),zones.share,green)+bar('Prior '+periodLabel(),old.share,blue)+bar('Target',target,amber)+
   note(cal.mixed[sensor]?'Zone targets vary across weeks. Review individual goals in Planning.':!target?`No ${sensorLabel[sensor].toLowerCase()} distribution target for this ${periodUnit()}. The average describes your past training.`:
    change==null?'No sensor coverage to assess the target.':change>0?`${change} more min in Z1–Z2 would meet your target at the same duration.`:'You met your easy-time target.'),info('Easy time'));
 }
 function hard({b,sensor}){
  const mins=b.rows.map(r=>({r,n:R.zones([r],sensor).bins.slice(2).reduce((s,n)=>s+n,0)})).filter(x=>x.n).sort((a,b)=>b.n-a.n);
  return panel('Time above Z2',mins.length?`<div class="facts">${mins.map(({r,n})=>detailRow(activityButton(r,esc(r.title)),duration(n,true))).join('')}</div>`:gap('No time above Z2 recorded.'),pill(sensorLabel[sensor]));
 }
 function steadyPanel({endurance:e,hours,testing}){
  if(isRun()||e.current.moving_time_s<3600)return '';
  const btn=`<button class="link" data-steady ${testing?'disabled':''}>${testing?'Checking recordings…':hours?'Check again':'Analyse steady hour'} ${ic('arrow',16)}</button>`;
  let content='<p class="caption">Compare the middle 60 minutes using recorded power and heart rate. Each five-minute block needs 90% sensor coverage and power within 10% of the hour average.</p>';
  if(hours){
   const current=hours[0]?.result;
   const matches=current?hours.filter(({result})=>result&&Math.abs(result.hr-current.hr)<=5):[];
   const previous=matches.slice(1);
   const result=!current?(hours[0]?.error?'Could not read the selected recording.':'The selected recording has too many gaps or power variations for a steady hour.'):
    previous.length?signed(current.watts-R.mean(previous.map(h=>h.result.watts)))+' W compared with earlier steady hours within 5 bpm.':'No comparable earlier steady hour within 5 bpm.';
   content+='<div class="steadyResults facts">'+matches.map(({r,result})=>detailRow(activityButton(r,short(r.day)+' · '+esc(r.title)),
    fmt(result.watts)+' W at '+fmt(result.hr)+' bpm<small>HR drift '+signed(result.drift,1)+'%</small>')).join('')+'</div>'+
    note(result+(hours.slice(1).some(h=>h.error)?' Some earlier recordings were unavailable.':''));
  }
  return panel('Steady hour',content,btn,true);
 }
 async function checkHour(root,ctx){
  if(ctx.testing)return;
  const {current,previous}=compute(ctx).endurance;
  ctx.testing=true;draw(root,ctx);
  const hours=[];
  for(const r of [current,...previous.filter(p=>p.moving_time_s>=3600).slice(-5).reverse()]){
   if(ctx!==active)break;
   try{
    const result=R.steadyHour(await Intervals.benchmark(r.id,apiKey,ctx.controller.signal));
    hours.push({r,result});
    if(r===current&&!result)break;
   }catch{
    hours.push({r,error:true});
    if(r===current)break;
   }
  }
  ctx.testing=false;ctx.hours=hours;
  if(ctx===active&&section==='endurance'&&$('#analysis'))draw($('#analysis'),ctx);
 }
 function endurancePanels(m){
  const e=m.endurance;
  if(!e.current)return panel('Aerobic benchmark',gap('No qualifying '+activityWord(1)+' this '+periodUnit()+'. Use at least 30 minutes with heart rate and '+(isRun()?'speed':'power')+' to establish a comparison.'),'',true);
  const rows=[...e.previous.slice(-5),e.current],dates=rows.map(r=>short(r.day));
  const tag=pill(esc(e.current.kind));
  const unit=isRun()?units.speed:'W';
  const label=outputText(output(e.current))+' at '+fmt(e.current.average_hr_bpm)+' bpm';
  const change=e.change==null?'':signed(e.change,1)+'% '+(isRun()?'speed':'power');
  const previous=e.reference?`Previous ${periodLabel()} · ${outputText(e.reference)} average across ${e.previous.length} comparable ${activityWord(e.previous.length)}.`:`No matching effort over the prior ${periodLabel()}. This activity sets a baseline.`;
  const graph=chart(dates,[[rows.map(r=>isRun()?speed(output(r)):output(r)),green,unit]],isRun()?1:0);
  const drift=e.current.drift;
  return pair(panel('Aerobic benchmark',fig(label,change)+`<p class="caption">${previous}</p>`+graph+
   note('Activity averages with similar duration and heart rate. Terrain, temperature and stops can affect the result.'),tag,true),
   panel('Aerobic decoupling',fig(finite(drift)?fmt(drift,1)+'%':'—')+`<p class="caption">Recorded change in output relative to heart rate</p>`+
   chart(dates,[[rows.map(r=>r.drift),blue,'Decoupling %']],1)+note('A lower positive value indicates less drift during steady efforts. Variable terrain and hard intervals can distort comparisons.'),tag,true))+
   steadyPanel(m)+panel('Comparable efforts',`<div class="facts">${rows.reverse().map(r=>detailRow(activityButton(r,short(r.day)+' · '+esc(r.title)),`${outputText(output(r))} · ${fmt(r.average_hr_bpm)} bpm<small>${duration(r.moving_time_s)}</small>`)).join('')}</div>`,pill('Latest '+rows.length));
 }
 function weekend({b}){
  const has=r=>finite(r.training_load_intervals);
  const wk=b.rows.filter(r=>[6,0].includes(new Date(r.day).getUTCDay())&&has(r)).sort((a,b)=>a.day-b.day);
  const load=rows=>rows.reduce((s,r)=>s+r.training_load_intervals,0);
  const all=data.activities.filter(r=>r.day>=b.start&&r.day<=b.end&&has(r));
  const n=load(wk);
  return panel('Weekend load',fig(wk.length?fmt(n):'—',wk.length&&b.load>0?fmt(n*100/b.load)+'% of recorded '+sport+' load':'')+
   `<div class="facts">${wk.map(r=>detailRow(activityButton(r,short(r.day)+' · '+esc(r.title)),fmt(r.training_load_intervals))).join('')}
   ${detailRow('Other '+activityWord(),b.load==null?'—':fmt(b.load-n))}
   ${detailRow(periodTitle()+' load · Cycling and running',all.length?fmt(load(all)):'—')}</div>`+
   note('Includes recorded loads only. Fitness and fatigue reflect all sports.'),pill(sportNames[sport]),true);
 }
 function recovery({b,until,wellness,windows}){
  const pool=wellness.filter(r=>r?.id&&r.id<=iso(until)&&r.id>=iso(windows.prior.from));
  const items=[['sleepSecs','Sleep',''],['restingHR','Resting heart rate','bpm'],['hrv','HRV','ms'],['fatigue','Self-reported fatigue','']];
  return panel('Recovery signals',`<p class="caption">Selected ${periodUnit()} compared with the prior ${periodLabel()}</p><div class="facts">${items.map(([k,label,unit])=>{
   const values=pool.filter(r=>finite(r[k])&&r[k]>0);
   const vals=values.filter(r=>r.id>=iso(b.start));
   const a=R.mean(vals.map(r=>r[k])),p=R.mean(values.filter(r=>r.id<iso(b.start)).map(r=>r[k]));
   const print=n=>k==='sleepSecs'?duration(Math.round(n)):measure(n,unit,k==='fatigue'?1:0);
   return detailRow(label,a==null?'No entries':print(a)+`<small>${vals.length} day${vals.length===1?'':'s'} · ${p==null?'No baseline':'Prior '+print(p)}</small>`);
  }).join('')}</div>`+note('Missing days are excluded. Check how you feel before changing your load.'),info('Recovery signals'));
 }

 function loadRecords(ctx){
  if(ctx.records||ctx.recordRequest)return;
  const season=data.activities,run=ctx.sport==='running';
  const cache=recordCache.get(season)||{};
  recordCache.set(season,cache);
  if(cache[ctx.sport]){ctx.records=cache[ctx.sport];return}
  ctx.recordRequest=Intervals.allTimeEfforts(iso(localDay()),ctx.sport,R.effortSteps(run),apiKey,ctx.controller.signal)
   .then(({curves,rows})=>{
    if(ctx!==active)return;
    ctx.records=cache[ctx.sport]=R.efforts(curves,rows,null,run).map(p=>p.prior);
   }).catch(()=>{ctx.recordError=true}).then(()=>{
    if(ctx===active&&section==='performance'&&effortPeriod==='all'&&$('#analysis'))draw($('#analysis'),ctx);
   });
 }
 async function openEffort(ctx,id){
  const row=ctx.rows.find(r=>r.id===id)||data.rows.find(r=>r.id===id);
  if(row)return detail(row);
  const record=ctx.records?.find(best=>best?.r.id===id);
  if(!record)return;
  const date=record.r.start_time_local.slice(0,10);
  show('Activity','<p id="recordStatus" role="status">Reading activity…</p>');
  const status=$('#recordStatus');
  try{
   const rows=await Intervals.history(date,date,apiKey,ctx.controller.signal);
   if(ctx!==active||!modal.open||!status.isConnected)return;
   const r=rows.find(item=>item.id===id&&item.sport===ctx.sport);
   if(!r)throw Error('Missing activity');
   detail({...r,day:day(r.start_time_local),kind:kind(r),title:r.name||'Activity'});
  }catch{status.textContent='Activity details could not be loaded. Close and select the result to try again.'}
 }
 function performance(m){
  if(!m.b.count)return panel('Best efforts',gap('No '+sport+' activities this '+periodUnit()+'.'));
  if(m.effortError)return panel('Best efforts',warning('Effort curves could not be loaded.'));
  if(!m.curves)return panel('Best efforts',gap('Reading recorded efforts…'));
  if(effortPeriod==='std'&&!m.windows.std)effortPeriod='prior';
  const run=isRun(),label=effortPeriods[effortPeriod];
  const all=effortPeriod==='all',range=m.windows[effortPeriod];
  const rows=all?m.b.rows:m.rows.filter(r=>r.day>=m.b.start||(r.day>=range.from&&r.day<range.to));
  const points=R.efforts(m.curves,rows,m.b.start,run);
  if(all)points.forEach((p,i)=>{p.prior=m.records?.[i]});
  const labels=run?['400 m','1 km','1 mi','3 km','5 km','10 km']:points.map(({at})=>at<60?at+' s':at/60+' min');
  const plotValue=(p,period)=>p[period]?(run?speed(p.at/p[period].value):p[period].value):null;
  const unit=run?units.speed:'W';
  const display=v=>run?Math.floor(v/60)+':'+pad(v%60):fmt(v)+' W';
  const dateFormat=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
  const datesFor=period=>points.map(p=>p[period]?dateFormat.format(day(p[period].r.start_time_local)):'');
  const currentDates=datesFor('current'),priorDates=datesFor('prior');
  const cell=(p,date)=>p?activityButton(p.r,display(p.value),date):'—';
  const records=points.map((p,i)=>{
   const diff=p.current&&p.prior?p.current.value-p.prior.value:null;
   const good=run?diff<0:diff>0;
   return `<tr><td>${labels[i]}</td><td>${cell(p.current,currentDates[i])}</td><td>${cell(p.prior,priorDates[i])}</td><td style="color:${diff==null||!diff?'inherit':good?green:amber}">${diff==null?'—':signed(diff)+(run?' s':' W')}</td></tr>`;
  }).join('');
  const toggle=`<div class="periodSwitch" role="group" aria-label="Compare best efforts with">${Object.entries(effortPeriods).filter(([k])=>k!=='std'||m.windows.std).map(([k,label])=>
   `<button data-effort-period="${k}" aria-pressed="${effortPeriod===k}">${label}</button>`).join('')}</div>`;
  const series=[
   [points.map(p=>plotValue(p,'current')),green,currentLabel(),false,currentDates],
   [points.map(p=>plotValue(p,'prior')),'var(--peer)',label,true,priorDates]
  ];
  const empty={prior:`No recorded efforts in the previous ${periodLabel()}.`,last:'No recorded efforts '+lastLabel().toLowerCase()+'.',ytd:'No earlier efforts this year.',std:'No earlier efforts this season.',all:'No recorded efforts available for this sport.'};
  const key=`<div class="legendRow">${series.map(([,c,label,dashed])=>
   `<span class="inline">${chartLineKey(c,dashed)}${label}</span>`).join('')}</div>`;
  const status=all&&!m.records?(m.recordError?warning('All-time efforts could not be loaded.'):'<p class="footnote" role="status">Reading all-time efforts…</p>'):
   note(points.some(p=>p.prior)?'Select a result to open the activity.':empty[effortPeriod]);
  const table=panel(run?'Time by distance':'Power by duration',`<div class="effortTable"><table><thead><tr><th>Effort</th><th>${currentLabel()}</th><th>${label}</th><th>Change</th></tr></thead><tbody>${records}</tbody></table></div>`+status,toggle);
  const plot=panel('Best efforts',key+chart(labels,series,run?1:0,unit),info('Best efforts'));
  return pair(table,plot);
 }
 function helpText(title){
  return {
  'Steady hour':'On demand, check time, watts and heart rate for this ride and up to five earlier comparable rides. Heart rate drift is the percentage change in average heart rate from the first to the second half of a steady hour. These readings are saved in this browser for reuse.',
  [periodTitle()+' targets']:`Each bar compares the selected sport’s total with its calendar target. A tick marks the planned total when all workouts include that metric. Without a target or plan, the daily average for the preceding ${periodLabel()} is scaled to the length of this ${periodUnit()}. Weekly targets count toward the period containing their Monday. Partial coverage is labelled.`,
  ['Next '+periodUnit()]:'Training guidance only. A complete '+periodUnit()+' and readings at both ends are required. High reported fatigue or form at or below −30 favours recovery. A taper or recovery block stays light. An increase is only considered with non-negative form, stable or rising fitness and stable or falling fatigue. Check your own recovery too.',
  'Fitness & fatigue':periodTitle()+' snapshots of all-sport fitness (CTL) and fatigue (ATL) ending on the last day shown. Form is fitness minus fatigue before rounding. Missing days stay blank.',
  'Time in zones':'Each bar shows the share of recorded zone time from one sensor. Your numbered zones are used with typical training labels. Z5+ includes all higher zones. Overlapping Sweet Spot time and missing samples are excluded.',
  'Easy time':`The proportion of measured time in zones 1 and 2. Compare the same sensor with the prior ${periodLabel()}. A calendar target is used only when explicitly supplied for this sensor.`,
  'Aerobic benchmark':`The latest activity of 30 minutes or more with comparable sessions in the ${periodLabel()} before the selected ${periodUnit()}. Matches require the same activity type, average heart rate within 5 bpm and duration within 25%. Up to five previous results appear in the chart. The reference averages all matches. Without matches, the latest eligible activity is shown alone.`,
  'Aerobic decoupling':'The recorded decoupling percentage compares output relative to heart rate within an activity. It is most useful on steady endurance efforts. Averages alone cannot establish drift.',
  get 'Best efforts'(){
   return `Best recorded ${isRun()?'speed ('+units.speed+')':'power (W)'}. Gaps mean no recorded effort. These values depend on which efforts you attempted.\n\nThe first option compares with the preceding ${periodLabel()}. Change the comparison period in Profile. ${lastLabel()} uses the previous full ${periodUnit()}. YTD starts on January 1. STD (season to date) starts at the native season boundary, when available. Both end the day before the selected ${periodUnit()}.\n\nAll time uses every available result for this sport through today, including the selected ${periodUnit()}.\n\nHover over or focus any result to see its date. Select a table value to open the activity.`;
  },
  'Weekend load':'The Saturday and Sunday loads recorded inside the selected period. The total combines available cycling and running records even when one sport is hidden.',
  'Recovery signals':`Average reported readings for the selected ${periodUnit()} and the preceding ${periodLabel()}. Sleep is time asleep. HRV means heart rate variability. Missing or zero values are excluded.`
  }[title];
 }
 const warning=text=>`<div class="dataWarning" role="status">${text}<button class="link" data-retry>Retry ${ic('refresh',14)}</button></div>`;
 function draw(root,ctx){
  if(!root.isConnected||ctx!==active)return;
  const full=root.id==='analysis';
  const m=compute(ctx);
  const title=m.cal.phase||m.cal.plan;
  const actions=$('.hero .actions');
  actions?.querySelector('.phaseName')?.remove();
  if(actions&&title)actions.insertAdjacentHTML('beforeend',`<button class="control phaseName" data-phase title="${esc(title)}">${esc(title)}</button>`);
  let body;
  if(!full)body=summary(m);
  else if(section==='review')body=pair(targets(m),verdict(m))+pair(fitness(m),intensity(m))+
   panel('Endurance',m.endurance.current?fig(outputText(output(m.endurance.current))+' at '+fmt(m.endurance.current.average_hr_bpm)+' bpm')+
    note(m.endurance.previous.length?`${signed(m.endurance.change,1)}% ${isRun()?'speed':'power'} against comparable activities.`:`No matching effort in the prior ${periodLabel()}.`):note('No qualifying benchmark this '+periodUnit()+'.'),link('View benchmark','endurance'));
  else if(section==='endurance')body=endurancePanels(m);
  else if(section==='intensity')body=pair(intensity(m),share(m))+hard(m);
  else if(section==='recovery')body=pair(verdict(m),weekend(m))+pair(fitness(m),recovery(m));
  else{
   if(m.b.count&&effortPeriod==='all'){
    loadRecords(ctx);
    m.records=ctx.records;
   }
   body=performance(m);
   if(m.b.count&&!ctx.curveRequest){
    ctx.curveRequest=Intervals.efforts(iso(m.curveStart),iso(m.until),isRun(),R.effortSteps(isRun()),apiKey,m.controller.signal)
     .then(result=>{ctx.curves=result||{}},()=>{ctx.effortError=true})
     .then(()=>{if(active===ctx&&section==='performance'&&$('#analysis'))draw($('#analysis'),ctx)});
   }
  }
  root.innerHTML=(full?nav():'')+(ctx.failed.length?warning('Could not load '+ctx.failed.join(' and ')+'. Available readings are shown.'):'')+body;
 }
 function open(b){
  const root=$('.reviewUI');
  const until=Math.min(b.end,localDay());
  if(!active||active.b!==b||active.until!==until||active.sport!==sport){
   invalidate();
   const controller=new AbortController(),signal=controller.signal;
   const windows=R.effortWindows(b.start,b.last,periodDays());
   const season=seasonAt(b.start);
   if(season)windows.std={from:day(season.start),to:b.start};
   const curveStart=Math.min(...Object.values(windows).map(w=>w.from));
   const days=[until];
   while(days.length<6){
    const t=days[0];
    days.unshift(reviewMode()==='weekly'?t-7*dayMS:R.periodBounds(t,reviewMode(),firstDay(),data.range&&t>=data.start?data:undefined).start-dayMS);
   }
   const ctx=active={b,until,days,windows,curveStart,controller,sport,failed:[],rows:data.rows.filter(r=>r.day>=curveStart&&r.day<=until),wellness:[],events:[]};
   const read=(promise,name)=>promise.catch(()=>{ctx.failed.push(name);return []});
   ctx.wellnessFrom=iso(Math.min(windows.prior.from,days[0]));
   const yearStart=data.start;
   const previous=curveStart<yearStart?read(Intervals.history(iso(curveStart),iso(yearStart-1),apiKey,signal),'prior activities'):Promise.resolve([]);
   ctx.ready=Promise.all([
    read(Intervals.recovery(ctx.wellnessFrom,iso(until),apiKey,signal),'wellness'),
    read(Intervals.reviewCalendar(iso(b.start-366*dayMS),iso(b.end+6*dayMS),apiKey,signal),'calendar'),previous
   ]).then(([wellness,events,rows])=>{
    ctx.wellness=wellness;ctx.events=events;
    for(const r of rows)if(r.sport===ctx.sport)ctx.rows.push({...r,day:day(r.start_time_local),kind:kind(r),title:r.name||'Activity'});
   });
  }
  const ctx=active;
  root.innerHTML='<div class="panel muted" role="status">Reading training history…</div>';
  const painted=ctx.ready.then(()=>{draw(root,ctx);return ctx.curveRequest});
  root.onclick=e=>{
   const el=e.target.closest('button,a');
   if(!el)return;
   const d=el.dataset;
   if(d.section){
    section=d.section;saveState();
    if(root.id==='analysis'){
     e.preventDefault();draw(root,ctx);
     if(!el.closest('.tabs'))root.scrollIntoView({block:'start'});
     root.querySelector('.tabs .on').focus({preventScroll:true});
    }
   }else if(d.sensor){
    sensors[sport]=d.sensor;saveState();draw(root,ctx);
    root.querySelector('[aria-pressed=true][data-sensor]').focus({preventScroll:true});
   }else if(d.effortPeriod){
    effortPeriod=d.effortPeriod;saveState();draw(root,ctx);
    root.querySelector('[aria-pressed=true][data-effort-period]').focus({preventScroll:true});
   }else if(d.explain)show(d.explain,helpText(d.explain).split('\n\n').map(text=>'<p>'+esc(text)+'</p>').join(''));
   else if(d.steady!==undefined)checkHour(root,ctx);
   else if(d.retry!==undefined){invalidate();open(b)}
   else if(d.effort)openEffort(ctx,d.effort);
  };
  return painted;
 }
 // A ride may be visible before the daily fitness figures finish updating.
 async function checkRecovery(signal,canApply){
  const ctx=active,root=$('.reviewUI');
  if(!ctx||!root)return false;
  await ctx.ready;
  if(ctx!==active||!canApply())return false;
  const until=Math.min(ctx.b.end,localDay());
  const rows=await Intervals.recovery(ctx.wellnessFrom,iso(until),apiKey,signal);
  if(ctx!==active||!root.isConnected||!canApply())return false;
  if(JSON.stringify(rows)===JSON.stringify(ctx.wellness)&&!ctx.failed.includes('wellness'))return false;
  if(until!==ctx.until){await open(ctx.b);return true}
  ctx.wellness=rows;
  ctx.failed=ctx.failed.filter(name=>name!=='wellness');
  draw(root,ctx);
  return true;
 }
 function phase(){
  if(!active)return;
  const cal=R.calendar(active.events,active.b,sport);
  show(cal.phase||cal.plan,'<p>Calendar entry for '+esc(rangeText(active.b))+'. Training phases are optional. Without a phase the review uses weekly targets, planned workouts and your training history.</p>');
 }
 return {restore,state,reset,invalidate,open,phase,checkRecovery};
})();
