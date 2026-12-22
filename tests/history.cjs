// Use a clean browser and synthetic history. Never use a saved profile.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const entry=new URL(process.argv[2]||'http://127.0.0.1:8764/');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  const context=await browser.newContext({viewport:{width:1180,height:1000},colorScheme:'dark'});
  const page=await context.newPage(),errors=[],reads=[];
  const $=s=>page.locator(s);
  page.on('pageerror',err=>{errors.push(err.message);console.error(err.message)});
  page.setDefaultTimeout(16000);
  await page.clock.setFixedTime(new Date(2026,11,22,10));
  const snap=async label=>{if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/history-'+label+'.png'})};
  const activity=(id,date,type)=>({id,type,name:'Training '+id,start_date_local:date+'T12:15:00',moving_time:1800,distance:25000});
  const all=[activity('first','2008-07-05','Ride'),activity('jog','2019-08-07','Run'),activity('latest','2026-03-05','Ride')];
  let fail=true,watts=100;
  await context.route('https://intervals.icu/**',async route=>{
   const req=route.request(),url=new URL(req.url()),p=url.searchParams;
   const headers={'access-control-allow-origin':'*','access-control-allow-headers':'authorization'};
   if(req.method()==='OPTIONS')return route.fulfill({headers,status:200});
   assert.equal(req.method(),'GET');
   const from=p.get('oldest'),to=p.get('newest'),resource=url.pathname.split('/').pop();
   reads.push([resource,from,to]);
   let json=[];
   if(resource==='activities'){
    if(fail&&from==='2023-01-01')return route.fulfill({headers,status:503,json:[]});
    json=all.filter(r=>r.start_date_local>=from&&r.start_date_local<=to);
   }
   if(resource==='events'&&!p.has('category'))json=[{id:2,category:'NOTE',name:'Old plan',start_date_local:'2008-07-05T00:00:00'}];
   if(resource==='wellness')json=[{id:'2007-05-04',atl:5,ctl:7},{id:'2008-07-05',ctl:18,atl:22},{id:'2026-03-05',atl:12,ctl:10}];
   if(resource==='activity-power-curves')json={secs:[1],curves:[{id:'first',watts:[730]}]};
   if(resource==='activity-pace-curves')json={distances:[400],curves:[{id:'jog',times:[78]}]};
   if(resource==='streams'){
    if(url.pathname.includes('/jog/'))return route.fulfill({headers,status:404,json:{}});
    json=[{type:'watts',data:[watts,200,300]}];
   }
   return route.fulfill({headers,json});
  });
  const waitForText=(selector,part)=>page.waitForFunction(([selector,part])=>document.querySelector(selector)?.innerText.includes(part),[selector,part]);
  await page.goto(new URL('?year=2026#rides',entry).href);
  await $('#apiKey').fill('mock-history-key');
  await $('#settingsForm button[type=submit]').click();await $('#results').waitFor();
  await $('#profile').click();
  await waitForText('#storedCounts','1 activity');
  assert.equal(await $('#includeStreams').isChecked(),false);
  await $('#includeStreams').check();
  await $('#syncAll').click();
  await waitForText('#historyStatus','2025');
  await $('#syncAll').click();
  await waitForText('#syncAll','Resume');
  await $('#syncAll').click();
  await waitForText('#historyStatus','503');
  assert.equal(await $('#historyProgress').isVisible(),true);
  assert.ok(+await $('#historyProgress').getAttribute('value')<100);
  fail=false;
  await page.reload();await waitForText('#syncAll','Resume');
  assert.equal(await $('#includeStreams').isChecked(),true);
  await $('#syncAll').click();
  await waitForText('#historyStatus','2019');
  await $('#syncAll').scrollIntoViewIfNeeded();
  await snap('running');
  await waitForText('#historyStatus','Last full sync');
  await waitForText('#storedCounts','2 streams');
  assert.match(await $('#storedCounts').innerText(),/3 activities/);
  assert.equal(await $('#historyProgress').getAttribute('value'),'100');
  assert.match(await $('#historyStatus').innerText(),/1 unavailable/);
  assert.match(await $('#storedCounts').innerText(),/3 wellness days.*2 streams/);
  assert.match(await $('#storedSize').innerText(),/KiB|MiB/);
  assert.equal(reads.filter(([r,f])=>r==='activities'&&f==='2024-01-01').length,1);
  assert.equal(reads.filter(([r])=>r==='streams').length,3);
  assert.ok(reads.some(([r])=>r==='activity-pace-curves'));
  await page.setViewportSize({width:375,height:844});await $('#syncAll').scrollIntoViewIfNeeded();await snap('phone');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const resync=async()=>{
   assert.equal(await $('#syncAll').innerText(),'Resync all');
   await $('#syncAll').click();
   await waitForText('#historyStatus','Last full sync');
   await $('#historyChanges').waitFor();
  };
  // Same clock, activity ID and date. The new name, load and zone times must still be detected.
  Object.assign(all[0],{name:'Edited in 2008',icu_training_load:71,icu_zone_times:[40,100,480]});
  all.splice(1,1,activity('extra','2020-03-01','Ride'));
  watts=160;
  reads.length=0;
  await resync();
  assert.equal(await $('#historyChanges').innerText(),'1 added · 1 updated · 1 removed');
  assert.equal(reads.filter(([r])=>r==='streams').length,2,'Only the new and edited streams should download');
  await snap('resynced');
  reads.length=0;
  await resync();
  assert.equal(await $('#historyChanges').innerText(),'No activity changes');
  assert.equal(reads.filter(([r])=>r==='streams').length,0);
  // A raw sensor correction without a summary change requires an explicit stream recheck.
  watts=175;
  await $('#replaceStreams').check();await resync();
  assert.equal(reads.filter(([r])=>r==='streams').length,3);
  assert.equal(await $('#replaceStreams').isChecked(),false);
  const count=reads.length;
  await context.setOffline(true);
  await $('nav [href="#rides"]').click();await $('#results').waitFor();
  await $('#year').selectOption('2008');await waitForText('#results','Edited in 2008');
  await page.reload();await waitForText('#results','Edited in 2008');
  const results=await page.evaluate(async()=>{
   const signal=new AbortController().signal;
   const a='2008-07-01',b='2008-07-07';
   const events=await Intervals.reviewCalendar(a,b,apiKey,signal);
   const wellness=await Intervals.recovery(a,b,apiKey,signal);
   const best=await Intervals.efforts(a,b,false,ReviewData.effortSteps(false),apiKey,signal);
   const stream=await Intervals.benchmark('first',apiKey,signal);
   const ride=(await Intervals.history(a,b,apiKey,signal))[0];
   const removed=await Intervals.history('2019-08-01','2019-08-10',apiKey,signal);
   return [events[0].name,wellness[0].ctl,best.curves[0].watts[0],stream[0].data[0],ride.training_load_intervals,ride.power,removed.length];
  });
  assert.deepEqual(results,['Old plan',18,730,175,71,[40,100,480],0]);
  assert.equal(reads.length,count);
  await $('#profile').click();await $('#clearSync').click();
  await waitForText('#storedSize','0 B');
  assert.equal(await $('#historyProgress').isVisible(),false);
  assert.deepEqual(errors,[]);
  console.log('Passed history discovery, edited rides, additions, removals, unchanged resync, forced stream refresh, pause and retry, year reuse, sensor gaps, progress, size, mobile layout, offline 2008 activity, calendar, wellness, curve, stream and clear.');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
