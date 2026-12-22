// Every request is intercepted. Only synthetic athletes and markers are used.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const S=require('../seasons.js');
const R=require('../analysis.js');
const stamp=d=>d+'T00:00:00';
const marker=(id,start,name)=>({id,category:'SEASON_START',start_date_local:stamp(start),name,description:''});
const events=[marker(10,'2024-09-10','First'),marker(11,'2025-11-07','Winter <Base>'),marker(12,'2026-03-03','Spring & Summer'),marker(13,'2027-01-02','Future')];
const list=S.build(events);
assert.equal(list[1].end,'2026-03-02');
assert.equal(list.at(-1).end,null);
assert.throws(()=>S.change(list,{start:list[1].start}),/already/);
assert.throws(()=>S.change(S.build([{...events[0],athlete_cannot_edit:true}]),{id:'10',remove:true}),/protected/);
const b=R.periodBounds(Date.parse('2026-01-01'),'weekly',1,{start:Date.parse(list[1].start),end:Date.parse(list[1].end)});
assert.equal(b.start,Date.parse('2025-12-29'));
assert.equal(b.end,Date.parse('2026-01-04'));
const rows=['2025-11-06','2025-11-07','2025-12-18','2025-12-30','2026-01-02','2026-02-01','2026-03-02','2026-03-03','2026-12-20'].map((d,i)=>({id:'i'+i,name:'Ride '+i,type:'Ride',distance:10000,moving_time:1500,icu_training_load:30,start_date_local:stamp(d)}));
const entry=process.argv[2]||pathToFileURL(path.resolve(__dirname,'../index.html')).href;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
 const page=await browser.newPage({viewport:{width:1370,height:1000},colorScheme:'dark'});
 const errors=[],writes=[],ranges=[];
 let fail=false;
 const $=s=>page.locator(s),click=s=>$(s).click();
 const snap=async n=>{if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/native-'+n+'.png'})};
 page.setDefaultTimeout(4500);
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
 await page.clock.setFixedTime(new Date(2026,11,22,12));
 await page.route('https://intervals.icu/**',async route=>{
  const req=route.request(),url=new URL(req.url()),method=req.method();
  const headers={'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,POST,PUT,DELETE,OPTIONS'};
  if(method==='OPTIONS')return route.fulfill({headers,status:200});
  const p=url.pathname.split('/').pop(),params=url.searchParams;
  let json=[];
  if(method!=='GET'){
   writes.push(method);
   if(method==='POST'){
    assert.equal(req.postDataJSON().category,'SEASON_START');
    json={...req.postDataJSON(),id:31};events.push(json);
   }else{
    assert.equal(p,'31');
    if(method==='PUT')json=Object.assign(events.at(-1),req.postDataJSON());
    else if(method==='DELETE'){events.pop();return route.fulfill({headers,status:204})}
   }
  }else if(p==='events'&&params.get('category')==='SEASON_START'){
   if(fail)return route.fulfill({status:403,headers,json:{}});
   json=events;
  }else if(p==='activities'){
   ranges.push([params.get('oldest'),params.get('newest')]);json=rows;
  }else if(p==='activity-power-curves'){
   json={secs:[1],curves:rows.map((r,i)=>({id:r.id,watts:[i===2?980:i===0?1100:600+i]}))};
  }
  await route.fulfill({headers,json});
 });
 await page.goto(entry);
 await $('#apiKey').fill('mock-browser-key');await click('.primary');await $('#weeklyReview').waitFor();
 assert.equal(await $('#year option[value=s13]').count(),0);
 await $('#year').selectOption('s11');
 await $('#year:not([disabled])').waitFor();
 await $('nav [href="#season"]').click();
 await $('.comparisonGrid').waitFor();
 assert.equal(await $('#year').inputValue(),'s11');
 assert.equal(await $('#peerYear').inputValue(),'s10');
 assert.ok(ranges.some(([a,b])=>a==='2025-11-07'&&b==='2025-12-31T23:59:59'));
 assert.match(await $('.comparisonGrid').innerText(),/First 116 days/);
 assert.match(await $('h1').innerText(),/Winter <Base>/);
 assert.match(await $('.stats').innerText(),/60\.0\s*km/);
 await click('[data-period="monthly"]');
 assert.equal(await $('#periodList button.periodRow').count(),5);
 await snap('comparison');
 await click('#swap');await page.getByText('First in review').waitFor();
 await click('#swap');await page.getByText('Winter <Base> in review').waitFor();
 await click('nav [href="#rides"]');assert.equal(await $('#matches').innerText(),'6');
 await page.reload();await $('#matches').waitFor();assert.equal(await $('#year').inputValue(),'s11');
 await click('nav [href="#insights"]');
 await click('.tabs [data-section="performance"]');await click('[data-effort-period="std"]');
 const first=$('.effortTable tbody tr').first();
 await first.locator('button').first().waitFor();
 assert.match(await first.innerText(),/980 W/);
 await click('[data-effort-period="ytd"]');assert.match(await first.innerText(),/605 W/);
 await click('[data-effort-period="std"]');await page.reload();await first.waitFor();
 assert.equal(await $('[data-effort-period="std"]').getAttribute('aria-pressed'),'true');
 for(const width of [320,375,720,1051,1221,1370]){
  await page.setViewportSize({width,height:960});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.querySelector('.account').getBoundingClientRect().right<=innerWidth),'header overflow '+width);
  if(width===375)await snap('phone');
 }
 await click('nav [href="#planning"]');await click('#seasonManager summary');await snap('planning');
 await click('#addSeason');await $('#seasonName').fill('Build');await $('#seasonStart').fill('2027-01-02');await click('#previewSeason');
 assert.match(await $('#planError').innerText(),/already/);
 await $('#seasonStart').fill('2027-05-01');await click('#previewSeason');
 assert.deepEqual(writes,[]);await click('#saveSeason');await $('#dialog').waitFor({state:'hidden'});await $('#planNotice').waitFor();
 await click('#seasonManager summary');await click('[data-edit-season="31"]');
 await $('#seasonStart').fill('2027-05-03');await $('#seasonName').fill('Updated');
 await click('#previewSeason');events[0].updated='changed';await click('#saveSeason');await $('#reloadSeasons').waitFor();
 assert.deepEqual(writes,['POST']);await click('#reloadSeasons');
 await click('#seasonManager summary');await click('[data-edit-season="31"]');await $('#seasonName').fill('Updated');await click('#previewSeason');await click('#saveSeason');await $('#dialog').waitFor({state:'hidden'});await $('#planNotice').waitFor();
 assert.equal(events.at(-1).name,'Updated');
 await click('#seasonManager summary');await click('[data-edit-season="31"]');await click('#removeSeason');await click('#saveSeason');await $('#dialog').waitFor({state:'hidden'});await $('#planNotice').waitFor();
 assert.deepEqual(writes,['POST','PUT','DELETE']);
 await click('#seasonManager summary');await click('[data-open-season="s12"]');await page.getByText('Spring & Summer in review').waitFor();
 fail=true;await click('#refresh');await page.getByText('2026 in review').waitFor();
 assert.equal(await $('#year').inputValue(),'2026');
 assert.deepEqual(errors,[]);
 console.log('Passed native season CRUD, conflicts, cross-year totals, comparisons, STD, persistence and fallback.');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
