const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const entry=process.argv[2]||pathToFileURL(path.resolve(__dirname,'../index.html')).href;
(async()=>{
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try{
 const page=await browser.newPage({viewport:{width:1370,height:1040},colorScheme:'dark'});
 const errors=[],calls=[];
 let fail=false,failActivities=false,failRecords=false,historyReads=0;
 let expectedOldest='2026-11-02';
 const $=s=>page.locator(s);
 const snap=async n=>{if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/live-ui-'+n+'.png'})};
 page.setDefaultTimeout(4000);
 page.on('pageerror',e=>errors.push(e.message));
 await page.clock.setFixedTime(new Date(2026,11,22,12));
 const stamp=d=>d+'T12:00:00';
 function ride(id,d,type,w,h,mins,load,dist,name){
  return {id,type,name,icu_average_watts:w,start_date_local:stamp(d),average_heartrate:h,moving_time:mins*60,
    elapsed_time:mins*60,total_elevation_gain:460,distance:dist*1000,average_speed:dist*1000/(mins*60),
    icu_training_load:load,decoupling:2.8,icu_hr_zone_times:[8,66,14,9,3].map(n=>n*mins*.6),icu_zone_times:w?[{id:'Z1',secs:600},{id:'Z2',secs:mins*40},{id:'Z3',secs:mins*20-600}]:null};
 }
 const rides=[ride('a','2026-12-20','GravelRide',null,137,138,102,60.1,'Gravel'),
  ride('b','2026-12-19','Ride',158,141,155,110,76.4,'Winter hills'),
  ride('c','2026-12-17','VirtualRide',181,149,67,78,32.6,'Threshold'),
  ride('d','2026-12-15','VirtualRide',164,135,80,50,35.5,'Benchmark'),
  ride('e','2026-12-13','VirtualRide',155,135,80,50,32,'Earlier'),
  ride('early','2026-11-02','VirtualRide',145,135,80,50,30,'Six weeks ago'),
  ride('outside','2026-11-01','VirtualRide',110,135,80,50,26,'Outside baseline'),
  ride('g','2026-11-02','Ride',190,155,25,30,11,'Older sprint'),
  ride('h','2026-11-01','Ride',177,135,25,30,11,'Autumn sprint'),
  ride('i','2026-01-01','Run',null,148,30,24,5,'New Year run'),
  ride('f','2026-12-16','Run',null,140,30,24,5,'Running')];
 const oldRides=[ride('j','2008-07-05','Ride',175,145,115,113,60,'Summer ride'),
  ride('k','2011-02-19','Run',null,148,30,24,5,'Winter run'),
  {...ride('l','2016-05-01','Ride',230,140,75,60,44,'Ignored power'),icu_ignore_power:true}];
 const events=[{category:'TARGET',type:'Ride',load_target:360,time_target:28800},
 {category:'PLAN',type:'Ride',name:'Base 2',description:'HR Z1-Z2: 80%'},
 {category:'WORKOUT',type:'Ride',moving_time:27000,icu_training_load:346}].map((e,i)=>({...e,id:i+1,start_date_local:stamp('2026-12-14')}));
 await page.route('https://intervals.icu/**',async route=>{
  const req=route.request(),url=new URL(req.url()),p=url.pathname.split('/').pop();
  const headers={'access-control-allow-origin':'*','access-control-allow-headers':'authorization'};
  if(req.method()==='OPTIONS')return route.fulfill({headers,status:200});
  assert.equal(req.method(),'GET');assert.ok(req.headers().authorization);calls.push(p);
  let json;
  if(p==='activities'){
   if(failActivities)return route.fulfill({headers,status:503,json:[]});
   const oldest=url.searchParams.get('oldest');
   if(oldest==='1900-01-01'){
    historyReads++;
    if(failRecords)return route.fulfill({headers,status:503,json:[]});
    assert.doesNotMatch(url.searchParams.get('fields'),/skyline|zone_times/);
    json=[...oldRides,...rides];
   }else if(oldest<'2026-01-01')json=oldRides;
   else json=rides;
  }
  else if(p==='streams'){
   assert.equal(url.searchParams.get('types'),'time,watts,heartrate');
   json=['time','watts','heartrate'].map((type,j)=>({type,data:Array.from({length:4800},(_,i)=>j===0?i:j===1?164:i<2400?133:137)}));
  }
  else if(p==='wellness'){
   if(url.searchParams.get('newest')==='2026-12-20')assert.equal(url.searchParams.get('oldest'),expectedOldest);
   json=Array.from({length:50},(_,i)=>({id:new Date(Date.UTC(2026,11,20-i)).toISOString().slice(0,10),ctl:36-i*.29,atl:i?37+6*Math.sin(i):50,hrv:46+i/8,restingHR:i>=35?81:51,sleepSecs:25920}));
  }
  else if(p==='events'){
   if(fail)return route.fulfill({headers,status:503,json:[]});
   json=events;
  }else if(p==='activity-power-curves'&&url.searchParams.get('oldest')==='2008-07-05'){
   assert.equal(url.searchParams.get('newest'),'2026-12-22T23:59:59');
   json={secs:[1,5,30,60,300,1200,3600],curves:[{id:'j',watts:[1265,970,506,361,272,228,165]},{id:'b',watts:[1012,828,506,361,272,228,188]},{id:'k',watts:[1550]},{id:'l',watts:[1820]}]};
  }else if(p==='activity-pace-curves'&&url.searchParams.get('oldest')==='2011-02-19'){
   json={distances:[400,1000,1609,3000,5000],curves:[{id:'k',times:[92,260,470,960,1690]},{id:'j',times:[67]}]};
  }else if(p==='activity-power-curves'){
   assert.equal(url.searchParams.get('oldest'),'2026-01-01');
   assert.equal(url.searchParams.get('secs'),'1,5,30,60,300,1200,3600');
   json={secs:[1,5,30,60,300,1200,3600],curves:[{id:'b',watts:[1012,828,506,361,272,228,188]},{id:'e',watts:[976,857,493,369,268,221,180]},{id:'g',watts:[1045,905,505,370,270,220,null]},{id:'h',watts:[1130,957,506,375,275,225,null]}]};
  }
  else if(p==='activity-pace-curves')json={distances:[400,1000,1609,3000,5000],curves:[{id:'f',times:[108,280,490,990,1740]},{id:'i',times:[103,270,485,970,1700]}]};
  else throw Error('Unexpected '+p);
  await route.fulfill({headers,json});
 });
 await page.goto(entry);
 await $('#apiKey').fill('mock-browser-key');
 await $('.primary').click();
 await $('#weeklyReview .signal').first().waitFor();
 assert.match(await $('#weeklyReview').innerText(),/74%/);
 assert.match(await $('#weeklyReview').innerText(),/164/);
 assert.match(await $('#weeklyReview').innerText(),/Maintain load/);
 assert.equal(await $('#weeklyReview .signal').first().getAttribute('href'),'#fitness');
 await snap('overview');
 await $('#weeklyReview [href="#insights"]').first().click();
 await $('#analysis .zoneRow').first().waitFor();
 assert.match(await $('#analysis').innerText(),/360/);
 assert.match(await $('#analysis').innerText(),/Base 2/);
 assert.match(await $('#analysis').innerText(),/12\.2\s*km\s*Weekly average over prior 42 days/);
 await snap('review');
 await $('.tabs [data-section="endurance"]').click();
 assert.match(await $('#analysis').innerText(),/155/);
 assert.match(await $('#analysis').innerText(),/Previous 42 days · 150 W average across 2/);
 await $('[data-explain="Aerobic benchmark"]').click();
 assert.match(await $('#dialog').innerText(),/42 days before the selected week/);
 await $('#close').click();
 assert.ok(!calls.includes('streams'));
 await $('[data-steady]').click();
 await $('#analysis .steadyResults').waitFor();
 assert.match(await $('.steadyResults').innerText(),/3\.0%/);
 await snap('endurance');
 await $('.tabs [data-section="intensity"]').click();
 assert.match(await $('#analysis').innerText(),/Prior 42 days/);
 await $('[data-sensor="power"]').click();
 assert.match(await $('#analysis').innerText(),/3 of 4/);
 await page.reload();await $('#analysis .zoneRow').first().waitFor();
 assert.equal(await $('[data-sensor="power"]').getAttribute('aria-pressed'),'true');
 await $('.tabs [data-section="performance"]').click();
 await $('#analysis [data-effort]').first().waitFor();
 assert.match(await $('#analysis').innerText(),/828/);
 const firstEffort=$('.effortTable tbody tr').first();
 assert.deepEqual(await $('#analysis .twin h2').allTextContents(),['Power by duration','Best efforts']);
 const fiveSeconds=$('.effortTable tbody tr').nth(1);
 const durations=['1 s','5 s','30 s','1 min','5 min','20 min','60 min'];
 assert.deepEqual(await $('#analysis .plotlabels span').allTextContents(),durations);
 assert.deepEqual(await $('.effortTable tbody td:first-child').allTextContents(),durations);
 const checkDates=async(current,comparison)=>{
  const buttons=firstEffort.locator('button[data-effort]');
  for(const [index,date] of [current,comparison].entries()){
   if(!date)continue;
   await buttons.nth(index).hover();
   const tip=buttons.nth(index).locator('[role="tooltip"]');
   await tip.waitFor();
   assert.equal(await tip.innerText(),date);
  }
  const point=$('#analysis .hit').first();
  await point.hover();
  const values=await point.locator('.tip>span').allInnerTexts();
  assert.ok(values[0].endsWith(current));
  if(comparison)assert.ok(values[1].endsWith(comparison));
  else assert.match(values[1],/—$/);
 };
 assert.equal(await $('#analysis .hit').first().getAttribute('aria-label'),'1 s This week 1,012 W on 19 Dec 2026, 42 days 1,045 W on 2 Nov 2026');
 await checkDates('19 Dec 2026','2 Nov 2026');
 await snap('effort-dates');
 const lastWeek=$('[data-effort-period="last"]');
 const priorBest=$('[data-effort-period="prior"]');
 const ytd=$('[data-effort-period="ytd"]');
 const allTime=$('[data-effort-period="all"]');
 assert.deepEqual(await $('[data-effort-period]').allTextContents(),['42 days','Last week','YTD','All time']);
 assert.doesNotMatch(await $('#analysis').innerText(),/Gaps mean/);
 await $('[data-explain="Best efforts"]').click();
 assert.match(await $('#dialog').innerText(),/Best recorded power \(W\).*Gaps mean/);
 await $('#close').click();
 assert.equal(await priorBest.getAttribute('aria-pressed'),'true');
 assert.match(await firstEffort.innerText(),/1,045 W\s+-33 W/);
 assert.match(await fiveSeconds.innerText(),/905 W\s+-77 W/);
 const requests=calls.length;
 await ytd.click();
 await checkDates('19 Dec 2026','1 Nov 2026');
 assert.match(await firstEffort.innerText(),/1,130 W\s+-118 W/);
 assert.match(await fiveSeconds.innerText(),/957 W\s+-129 W/);
 assert.match(await $('#analysis .legendRow').innerText(),/YTD/);
 assert.equal(await $('.effortTable th').nth(2).innerText(),'YTD');
 await firstEffort.locator('[data-effort="h"]').click();
 assert.match(await $('#dialog').innerText(),/Autumn sprint/);
 await $('#close').click();
 await lastWeek.click();
 await checkDates('19 Dec 2026','13 Dec 2026');
 assert.match(await firstEffort.innerText(),/976 W\s+\+36 W/);
 assert.match(await fiveSeconds.innerText(),/857 W\s+-29 W/);
 assert.match(await $('#analysis .legendRow').innerText(),/Last week/);
 assert.equal(await $('.effortTable th').nth(2).innerText(),'Last week');
 await snap('last-week');
 await firstEffort.locator('[data-effort="e"]').click();
 assert.match(await $('#dialog').innerText(),/Earlier/);
 await $('#close').click();
 await priorBest.click();
 assert.match(await firstEffort.innerText(),/1,045 W\s+-33 W/);
 await lastWeek.click();
 assert.equal(calls.length,requests);
 await page.reload();
 await $('#analysis [data-effort]').first().waitFor();
 assert.equal(await lastWeek.getAttribute('aria-pressed'),'true');
 assert.match(await firstEffort.innerText(),/976 W\s+\+36 W/);
 await $('#analysis [data-effort]').first().click();
 assert.match(await $('#dialog').innerText(),/Winter hills/);
 await $('#close').click();
 assert.equal(historyReads,0);
 failRecords=true;await allTime.click();
 await $('#analysis [data-retry]').waitFor();
 await lastWeek.click();
 assert.match(await firstEffort.innerText(),/976 W/);
 failRecords=false;await allTime.click();await $('#analysis [data-retry]').click();
 const record=firstEffort.locator('[data-effort="j"]');
 await record.waitFor();
 await checkDates('19 Dec 2026','5 Jul 2008');
 assert.match(await firstEffort.innerText(),/1,265 W\s+-253 W/);
 assert.match(await $('.effortTable tbody tr').last().innerText(),/188 W\s+0 W/);
 assert.match(await $('#analysis .legendRow').innerText(),/All time/);
 await record.hover();
 await record.locator('[role="tooltip"]').waitFor();
 assert.equal(await record.locator('.tip').innerText(),'5 Jul 2008');
 await $('#analysis .hit').first().hover();
 assert.match(await $('#analysis .hit .tip').first().innerText(),/5 Jul 2008/);
 await $('#analysis .hit').last().focus();
 assert.match(await $('#analysis .hit .tip').last().innerText(),/19 Dec 2026/);
 await record.hover();
 await snap('all-time');
 await record.click();
 await $('#dialog').getByText('Summer ride').waitFor();
 await $('#close').click();
 await lastWeek.click();await allTime.click();await record.waitFor();
 assert.equal(historyReads,2);
 await page.reload();await record.waitFor();
 assert.equal(await allTime.getAttribute('aria-pressed'),'true');
 await $('#profile').click();
 assert.equal(await $('#comparisonDays').inputValue(),'42');
 await $('#comparisonInfo').click();
 assert.match(await $('#dialog').innerText(),/default is 42 days/);
 await $('#close').click();
 await $('#comparisonDays').fill('30');
 await snap('comparison-settings');
 await page.setViewportSize({width:320,height:900});
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 if(process.env.SHOTS)await $('.preferences').screenshot({path:process.env.SHOTS+'/comparison-mobile.png'});
 await page.setViewportSize({width:1370,height:1040});
 expectedOldest='2026-11-14';
 await $('#settingsForm button[type=submit]').click();
 await record.waitFor();
 assert.equal(await allTime.getAttribute('aria-pressed'),'true');
 assert.equal(await priorBest.innerText(),'30 days');
 await priorBest.click();
 await checkDates('19 Dec 2026','13 Dec 2026');
 assert.match(await firstEffort.innerText(),/976 W\s+\+36 W/);
 assert.equal(await $('.effortTable th').nth(2).innerText(),'30 days');
 assert.match(await $('#analysis .legendRow').innerText(),/30 days/);
 await snap('comparison-30');
 await page.reload();
 await priorBest.waitFor();
 assert.equal(await priorBest.innerText(),'30 days');
 assert.equal(await priorBest.getAttribute('aria-pressed'),'true');
 await $('.tabs [data-section="review"]').click();
 assert.match(await $('#analysis').innerText(),/7\.5\s*km\s*Weekly average over prior 30 days/);
 await $('.tabs [data-section="endurance"]').click();
 assert.match(await $('#analysis').innerText(),/Previous 30 days · 155 W/);
 await $('[data-explain="Aerobic benchmark"]').click();
 assert.match(await $('#dialog').innerText(),/30 days before the selected week/);
 await $('#close').click();
 await $('.tabs [data-section="recovery"]').click();
 assert.match(await $('#analysis').innerText(),/prior 30 days/);
 await $('#profile').click();
 assert.equal(await $('#comparisonDays').inputValue(),'30');
 await $('#comparisonDays').fill('42');
 expectedOldest='2026-11-02';
 await $('#settingsForm button[type=submit]').click();
 await $('.tabs [data-section="performance"]').click();
 await lastWeek.click();
 await $('.tabs [data-section="recovery"]').click();assert.match(await $('#analysis').innerText(),/212/);
 assert.match(await $('#analysis').innerText(),/Prior 61 bpm/);
 await $('#theme').click();
 for(const width of [320,390,701,926,1060,1280]){
  await page.setViewportSize({width,height:930});
  for(const id of ['review','endurance','intensity','performance','recovery']){
   await $('.tabs [data-section="'+id+'"]').click();
   await $('#analysis .panel').first().waitFor();
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow '+width+' '+id);
   if(id==='performance'&&width===320){
    const current=firstEffort.locator('button').first();
    await current.hover();
    const tooltip=await current.locator('.tip').boundingBox();
    const table=await $('.effortTable').boundingBox();
    assert.ok(tooltip.x>=table.x&&tooltip.y>=table.y,'current effort date clipped');
    await snap('phone-effort-date');
   }
   if(width===390)await snap('phone-'+id);
  }
 }
 await $('#sport').selectOption('running');
 await $('.tabs [data-section="performance"]').click();
 await $('#analysis [data-effort]').first().waitFor();
 assert.match(await $('#analysis').innerText(),/29:00|29m/);
 await allTime.click();
 await firstEffort.locator('[data-effort="k"]').waitFor();
 assert.match(await firstEffort.innerText(),/1:32\s+\+16 s/);
 await checkDates('16 Dec 2026','19 Feb 2011');
 await firstEffort.locator('[data-effort="k"]').focus();
 assert.equal(await firstEffort.locator('[data-effort="k"] [role="tooltip"]').innerText(),'19 Feb 2011');
 await $('[data-explain="Best efforts"]').click();
 assert.match(await $('#dialog').innerText(),/Best recorded speed/);
 await $('#close').click();await lastWeek.click();
 assert.match(await $('#analysis').innerText(),/No recorded efforts last week/);
 await checkDates('16 Dec 2026',null);
 assert.equal(await firstEffort.locator('td').nth(2).innerText(),'—');
 await priorBest.click();
 assert.match(await $('#analysis').innerText(),/No recorded efforts in the previous 42 days/);
 await ytd.click();
 await checkDates('16 Dec 2026','1 Jan 2026');
 assert.match(await firstEffort.innerText(),/1:43\s+\+5 s/);
 await page.reload();
 await $('#analysis [data-effort]').first().waitFor();
 assert.equal(await ytd.getAttribute('aria-pressed'),'true');
 assert.match(await firstEffort.innerText(),/1:43\s+\+5 s/);
 await $('.tabs [data-section="review"]').click();
 assert.doesNotMatch(await $('#analysis').innerText(),/Base 2/);
 failActivities=true;await $('#refresh').click();await $('#retry').waitFor();
 await $('.tabs [data-section="intensity"]').click();await $('#analysis .zoneRow').first().waitFor();
 failActivities=false;
 await $('#sport').selectOption('cycling');
 await $('#view .hero [aria-label="Previous week"]').click();
 await $('#analysis .panel').first().waitFor();assert.equal(await page.evaluate(()=>location.hash),'#insights');
 assert.doesNotMatch(await $('#analysis').innerText(),/Base 2/);
 fail=true;await $('#refresh').click();await $('#analysis [data-retry]').first().waitFor();
 assert.ok(calls.includes('activity-power-curves'));
 fail=false;
 async function period(mode){
  await $('#profile').click();
  await $('#reviewPeriod').selectOption(mode);
  await $('#settingsForm button[type=submit]').click();
 }
 await period('monthly');
 await $('#currentWeek').click();
 await $('.tabs [data-section="review"]').click();
 await $('#analysis .zoneRow').first().waitFor();
 assert.match(await $('#analysis').innerText(),/Monthly targets/);
 assert.match(await $('#analysis').innerText(),/1 of 4 weeks targeted/);
 assert.match(await $('#analysis').innerText(),/Next month/);
 await $('.tabs [data-section="performance"]').click();
 await lastWeek.click();
 await $('#analysis [data-effort]').first().waitFor();
 assert.equal(await lastWeek.textContent(),'Last month');
 await checkDates('19 Dec 2026','1 Nov 2026');
 await $('nav [href="#weekly"]').click();
 await $('#weeklyReview .signal').first().waitFor();
 assert.match(await $('#view').innerText(),/Monthly review/);
 assert.match(await $('#view').innerText(),/Rides this month\s+5/);
 await page.reload();
 await $('#weeklyReview .signal').first().waitFor();
 assert.match(await $('#pick').innerText(),/Select month/);
 await snap('monthly');
 await $('[aria-label="Previous month"]').click();
 assert.match(await $('.hero h1').innerText(),/November 1/);
 await $('#currentWeek').click();
 await $('nav [href="#season"]').click();
 assert.equal(await $('.periodSwitch [aria-pressed=true]').textContent(),'Monthly');
 assert.equal(await $('#periodList button.periodRow').count(),12);
 await period('biweekly');
 await $('#periodList').waitFor();
 assert.equal(await $('.periodSwitch [aria-pressed=true]').textContent(),'Biweekly');
 await page.setViewportSize({width:320,height:900});
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Biweekly season overflow');
 await snap('biweekly-season');
 await $('nav [href="#weekly"]').click();
 await $('#weeklyReview .signal').first().waitFor();
 assert.match(await $('#view').innerText(),/Rides these 2 weeks\s+4/);
 assert.match(await $('.hero h1').innerText(),/December 14 – 27/);
 await $('nav [href="#insights"]').click();
 await $('#analysis [data-effort]').first().waitFor();
 assert.equal(await lastWeek.textContent(),'Last 2 weeks');
 await checkDates('19 Dec 2026','13 Dec 2026');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Biweekly performance overflow');
 await snap('biweekly-performance');
 assert.deepEqual(errors,[]);
 console.log('Passed Overview, Insights, calendar, sensors, curves, navigation, responsiveness and unavailable events.');
}finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
