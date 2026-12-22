// Isolated calendar. Never issue real API writes during these tests.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const entry=process.argv[2]||pathToFileURL(path.resolve(__dirname,'../index.html')).href;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  const page=await browser.newPage({viewport:{width:1370,height:1010},colorScheme:'dark'});
  page.setDefaultTimeout(4000);
  const errors=[],writes=[],verified=[];
  let reject=false,badRead=false,count=50,rejectAt=-1;
  const stamp=d=>d+'T00:00:00';
  const events=[{id:1,category:'TARGET',type:'Ride',name:'Weekly',start_date_local:stamp('2026-12-28'),load_target:280,description:'Keep me'},
   {id:2,category:'WORKOUT',type:'Ride',name:'Workout',start_date_local:stamp('2026-12-29'),moving_time:5400}];
  const $=s=>page.locator(s);
  const click=s=>$(s).click();
  const snap=async n=>{if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/plan-'+n+'.png'})};
  page.on('pageerror',err=>errors.push(err.message));
  await page.clock.setFixedTime(new Date(2026,11,22,12));
  await page.route('https://intervals.icu/**',async route=>{
   const req=route.request(),url=new URL(req.url()),method=req.method();
   const headers={'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,POST,PUT,OPTIONS'};
   if(method==='OPTIONS')return route.fulfill({headers,status:200});
   assert.ok(req.headers().authorization);
   let json=[];
   const parts=url.pathname.split('/'),id=Number(parts.at(-1)),found=events.find(e=>e.id===id);
   if(method==='GET'&&found){verified.push(id);json=badRead?{...found,load_target:999}:found}
   else if(method==='GET'&&parts.at(-1)==='events')json=events;
   else if(method!=='GET'){
    assert.match(url.pathname,/^\/api\/v1\/athlete\/0\/events(\/\d+)?$/);
    const body=req.postDataJSON();
    assert.ok(['NOTE','TARGET'].includes(body.category||found?.category));assert.notEqual(id,2);
    writes.push({method,body});
    if(reject||writes.length===rejectAt)return route.fulfill({status:403,headers,json:{}});
    if(method==='POST'){json={id:++count,...body};events.push(json)}
    else {assert.equal(method,'PUT');json=Object.assign(found,body)}
   }
   await route.fulfill({headers,json});
  });
  await page.goto(entry);
  await $('#apiKey').fill('mock-browser-key');await click('.primary');await $('#weeklyReview').waitFor();
  await click('nav [href="#planning"]');
  await $('#addPhase').waitFor();
  await snap('empty');
  await click('#addPhase');await $('#phaseName').fill('Base');
  await $('#planStart').fill('2026-12-21');await $('#planEnd').fill('2027-01-10');
  await $('#goalLoad').fill('320');await $('#goalHours').fill('7');await $('#goalMinutes').fill('30');
  await $('#goalHR').fill('80');await $('#goalDistance').fill('180');
  await $('#applyDefaults').check();await snap('edit');
  await click('#previewPlan');await $('#confirmPlan').waitFor();
  assert.equal(writes.length,0);assert.match(await $('#dialog').innerText(),/skip|preserv|unchanged/i);
  await snap('preview');await click('#confirmPlan');await $('#planNotice').waitFor();
  assert.equal(writes.length,3);assert.equal(verified.length,3);
  assert.equal(writes[1].body.time_target,27000);assert.equal(writes[1].body.distance_target,180000);
  assert.equal(events[0].load_target,280);await snap('saved');
  await page.reload();await $('[data-edit-phase]').first().waitFor();
  await click('[data-edit-phase]');await $('#phaseName').fill('Base 2');await click('#previewPlan');await click('#confirmPlan');await $('#planNotice').waitFor();
  assert.equal(writes.at(-1).method,'PUT');assert.match(await $('#phases').innerText(),/Base 2/);
  const edit='[data-edit-week="2026-12-28"]';
  await click(edit);await $('#goalLoad').fill('330');await click('#previewPlan');
  events[0].load_target=295;await click('#confirmPlan');await $('#planFailure').waitFor();
  assert.equal(writes.length,4);await click('#close');await click('#refresh');await $(edit).waitFor();
  await click(edit);await $('#goalLoad').fill('330');await click('#previewPlan');await click('#confirmPlan');await $('#planNotice').waitFor();
  assert.equal(events[0].load_target,330);assert.equal(events[0].description,'Keep me');
  await click('nav [href="#insights"]');await $('#analysis .zoneRow, #analysis .dataGap').first().waitFor();assert.match(await $('#analysis').innerText(),/Base 2/);
  await click('nav [href="#planning"]');await $('#addPhase').waitFor();
  await click('[data-copy-week="2026-12-21"]');await $('#repeatWeeks').fill('4');
  await click('#previewPlan');await $('#confirmPlan').waitFor();
  assert.match(await $('#dialog').innerText(),/Skipped existing targets/);
  await click('#backPlan');await click('#previewPlan');
  rejectAt=writes.length+2;
  await click('#confirmPlan');await $('#planFailure').waitFor();
  assert.match(await $('#planFailure').innerText(),/1 of 2 entries verified/);
  await click('#reloadPlan');await $('#addPhase').waitFor();
  assert.equal(events.filter(e=>e.start_date_local===stamp('2027-01-11')).length,1);
  assert.equal(events.filter(e=>e.start_date_local===stamp('2027-01-18')).length,0);
  await $('#sport').selectOption('running');await $('#addPhase').waitFor();
  assert.doesNotMatch(await $('#phases').innerText(),/Base 2/);
  await click('#theme');
  for(const width of [320,375,390,701,901,1051,1130,1221,1280]){
   await page.setViewportSize({width,height:900});
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.querySelector('.account').getBoundingClientRect().right<=innerWidth),'header overflow '+width);
   if(width===390){await page.waitForTimeout(200);await snap('mobile')}
  }
  await page.setViewportSize({width:375,height:876});
  await click(edit);await $('#goalLoad').fill('42');await $('#goalSecondary').fill('75');
  await snap('mobile-edit');await click('#previewPlan');reject=true;await click('#confirmPlan');
  await $('#planFailure').waitFor();assert.match(await $('#dialog').innerText(),/denied/i);
  await click('#close');reject=false;badRead=true;
  await click(edit);await $('#goalLoad').fill('45');await click('#previewPlan');await click('#confirmPlan');
  await $('#planFailure').waitFor();assert.match(await $('#dialog').innerText(),/verif/i);
  assert.equal(events.find(e=>e.type==='Run').load_target,45);
  await click('#close');badRead=false;
  const before=writes.length;
  await click('#profile');await $('#reviewPeriod').selectOption('monthly');
  await click('#settingsForm button[type=submit]');await click('[data-today]');
  await $('.planGroup').first().waitFor();
  assert.equal(await $('.planGroup').count(),3);
  assert.equal(await $('#planAnchor').inputValue(),'2026-12-01');
  assert.equal(await $('.planGroup').first().locator('tbody tr').count(),4);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await snap('monthly-mobile');
  await page.setViewportSize({width:1370,height:1010});
  await snap('monthly');
  await click('[data-edit-period="1"]');
  await $('#goalLoad').fill('701');await $('#goalHours').fill('20');
  await click('#previewPlan');await $('#confirmPlan').waitFor();
  assert.equal(await $('.planChange').count(),4);
  await click('#backPlan');assert.equal(await $('#goalLoad').inputValue(),'701');
  await click('#previewPlan');assert.equal(writes.length,before);
  await click('#confirmPlan');await $('#planNotice').waitFor();
  assert.equal(writes.length,before+4);
  assert.match(await $('.planGroup').nth(1).innerText(),/701 load/);
  await click('[data-shift="84"]');await $('.planGroup').first().waitFor();
  assert.equal(await $('#planAnchor').inputValue(),'2027-03-01');
  await click('[data-shift="-84"]');await $('.planGroup').first().waitFor();
  assert.equal(await $('#planAnchor').inputValue(),'2026-12-01');
  await click('#profile');await $('#reviewPeriod').selectOption('biweekly');
  await click('#settingsForm button[type=submit]');await click('[data-today]');
  await $('.planGroup').first().waitFor();
  assert.equal(await $('.planGroup').count(),6);
  assert.equal(await $('#planAnchor').inputValue(),'2026-12-14');
  assert.equal(await $('.planGroup').first().locator('tbody tr').count(),2);
  assert.equal(writes.length,before+4);
  assert.deepEqual(errors,[]);
  console.log('Passed calendar creation, previews, skips, update, conflict detection, denial, read-back failure, sports and layout.');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
