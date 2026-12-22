// Simulated time and intercepted responses only. No account data or writes.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const entry=process.argv[2]||pathToFileURL(path.resolve(__dirname,'../index.html')).href;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  const page=await browser.newPage({viewport:{width:1370,height:940},colorScheme:'dark'});
  page.setDefaultTimeout(4500);
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  const $=s=>page.locator(s),click=s=>$(s).click();
  await page.clock.install({time:new Date(2026,11,22,10)});
  await page.clock.pauseAt(new Date(2026,11,22,11));
  const advance=async ms=>{await page.clock.fastForward(ms);await page.waitForTimeout(100)};
  const minute=60000,notice=$('#refreshNotice');
  const ride=(id,d)=>({id,type:'Ride',name:'Morning '+id,start_date_local:'2026-12-'+d+'T10:00:00',distance:10000,moving_time:1800,icu_training_load:30});
  const rows=[ride('a',20)];
  let checks=0,full=0,fail=false,ctl=20;
  await page.route('https://intervals.icu/**',async route=>{
   const req=route.request(),url=new URL(req.url()),p=url.pathname.split('/').pop();
   const headers={'access-control-allow-origin':'*','access-control-allow-headers':'authorization'};
   if(req.method()==='OPTIONS')return route.fulfill({headers,status:200});
   assert.equal(req.method(),'GET');
   let json=[];
   if(p==='activities'){
    const fields=url.searchParams.get('fields').split(',');
    assert.ok(fields.includes('skyline_chart_bytes'));
    if(url.searchParams.get('oldest').endsWith('-01-01'))full++;
    else{
     checks++;
     if(fail)return route.fulfill({headers,status:503,json:[]});
    }
    const a=url.searchParams.get('oldest'),b=url.searchParams.get('newest');
    json=rows.filter(r=>r.start_date_local>=a&&r.start_date_local<=b)
     .map(r=>Object.fromEntries(fields.map(k=>[k,r[k]])));
   }
   if(p==='wellness')json=[{id:'2026-12-22',ctl,atl:26}];
   return route.fulfill({headers,json});
  });
  const settings=async minutes=>{
   await click('#profile');
   await $('#autoRefresh').selectOption(String(minutes));
   await click('#settingsForm button[type=submit]');
   await $('#settingsForm').waitFor({state:'detached'});
  };
  const unchanged=async selector=>{
   const before=await $(selector).first().elementHandle();
   await advance(minute);
   assert.ok(await before.evaluate(el=>el.isConnected),selector+' changed on an idle check');
   assert.equal(await notice.textContent(),'');
  };
  await page.goto(entry);
  assert.equal(await $('#autoRefresh').inputValue(),'5');
  await $('#autoRefresh').selectOption('1');
  await $('#apiKey').fill('fake-refresh-key');
  await click('.primary');
  await $('#weeklyReview .signal').first().waitFor();
  const refreshTitle=()=>$('#refresh').getAttribute('title');
  assert.match(await refreshTitle(),/Last refresh · 22 Dec 2026, 11:00:00/);
  await unchanged('#trendPanel');
  assert.match(await refreshTitle(),/11:01:00/);
  assert.match(await $('#refresh').getAttribute('aria-description'),/11:01:00/);
  assert.equal(checks,1);assert.equal(full,1);
  rows.push(ride('b',22),ride('c',22));
  await advance(minute);
  await notice.waitFor();
  assert.equal(await notice.innerText(),'New data loaded');
  assert.match(await refreshTitle(),/11:02:00/);
  assert.match(await $('.stats').innerText(),/20\.0\s*km/);
  assert.equal(await $('.rideTable tbody tr').count(),2);
  assert.match(await $('#trendPanel .col.active').getAttribute('aria-label'),/20\.0/);
  if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/refresh-notice.png'});
  await advance(3100);assert.equal(await notice.innerText(),'');
  ctl=22;await advance(minute);await notice.waitFor();
  assert.match(await $('#weeklyReview .signal').first().innerText(),/22/);
  await advance(3100);await unchanged('#weeklyReview .signal');
  await click('nav [href="#rides"]');await $('#search').fill('Morning');
  rows.push(ride('d',22));await advance(minute);
  await notice.waitFor();
  assert.equal(await $('#matches').innerText(),'4');
  assert.equal(await $('#search').inputValue(),'Morning');
  assert.ok(await $('#search').evaluate(el=>document.activeElement===el));
  await advance(3100);await unchanged('#results');
  await click('[data-ride="b"]');
  const before=checks;rows.push(ride('e',22));await advance(minute);
  assert.equal(checks,before);assert.ok(await $('#dialog').isVisible());
  await click('#close');await $('#dialog').waitFor({state:'hidden'});await advance(100);await advance(1);await notice.waitFor();
  assert.equal(await $('#matches').innerText(),'5');
  const lastGood=await refreshTitle();
  await advance(3100);fail=true;await advance(minute);
  await $('#autoError').waitFor();assert.equal(await notice.innerText(),'');
  assert.equal(await refreshTitle(),lastGood);
  fail=false;await advance(minute);assert.equal(await $('#autoError').count(),0);
  assert.notEqual(await refreshTitle(),lastGood);
  await click('nav [href="#season"]');await $('.comparisonGrid').waitFor();
  await unchanged('#periodList');
  rows.push({...ride('previous',20),start_date_local:'2025-01-02T10:00:00'});
  await unchanged('#periodList');
  // Historical records are reconciled on demand or daily.
  await click('#refresh');await $('#refresh:not([disabled])').waitFor();await $('.comparisonGrid').waitFor();
  assert.match(await $('.comparisonGrid').innerText(),/10\.0\s*km/);
  await advance(3100);
  rows[0].distance=14000;await advance(minute);await notice.waitFor();
  assert.match(await $('.stats').innerText(),/54\.0\s*km/);
  await advance(3100);await click('nav [href="#fitness"]');await $('#fitPlot').waitFor();
  await unchanged('#fitPlot');
  ctl=28;await advance(minute);await notice.waitFor();
  assert.equal(await $('#ctl').innerText(),'28');
  await click('nav [href="#planning"]');await $('#addPhase').waitFor();
  const paused=checks;await advance(2*minute);assert.equal(checks,paused);
  await click('nav [href="#weekly"]');await $('#weeklyReview .signal').first().waitFor();
  await settings(10);await page.reload();await $('#weeklyReview .signal').first().waitFor();
  const ten=checks;await advance(9*minute);assert.equal(checks,ten);
  await advance(minute);assert.equal(checks,ten+1);
  await settings(0);const off=checks;await advance(20*minute);assert.equal(checks,off);
  const oldTime=await refreshTitle();
  await click('#refresh');await $('#refresh:not([disabled])').waitFor();
  assert.notEqual(await refreshTitle(),oldTime);
  await click('#profile');assert.equal(await $('#autoRefresh').inputValue(),'0');
  await click('#disconnect');await advance(20*minute);assert.equal(checks,off);
  assert.deepEqual(errors,[]);
  console.log('Passed auto-refresh timing, unchanged DOM, updated totals, charts and tables, notification, Fitness, focus, pauses, failures and Off.');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
