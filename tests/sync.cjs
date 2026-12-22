// Standalone IndexedDB checks against the hosted SPA. Only synthetic requests.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const entry=new URL(process.argv[2]||'http://127.0.0.1:8764/');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  const context=await browser.newContext(),page=await context.newPage();
  const $=s=>page.locator(s),errors=[],requests=[];
  page.setDefaultTimeout(5000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.clock.install({time:new Date(2026,11,22,10)});
  await page.clock.pauseAt(new Date(2026,11,22,11));
  const activity=(id,date)=>({id,type:'Ride',name:id,start_date_local:date+'T12:00:00',moving_time:1800,distance:20000});
  const rows=[activity('Early ride','2026-03-01'),activity('Evening ride','2026-12-22')];
  let fail=false;
  await context.route('https://intervals.icu/**',async route=>{
   const req=route.request(),url=new URL(req.url()),params=url.searchParams;
   const headers={'access-control-allow-origin':'*','access-control-allow-headers':'authorization'};
   if(req.method()==='OPTIONS')return route.fulfill({headers,status:200});
   assert.equal(req.method(),'GET');
   const from=params.get('oldest'),to=params.get('newest'),resource=url.pathname.split('/').pop();
   requests.push([resource,from,to?.slice(0,10)]);
   if(fail)return route.fulfill({headers,status:503,json:[]});
   const data=req.headers().authorization===('Basic '+Buffer.from('API_KEY:private-test-B').toString('base64'))?
    [activity('Second profile','2026-10-10')]:rows;
   const json=resource==='activities'?data.filter(r=>r.start_date_local>=from&&r.start_date_local<=to):[];
   return route.fulfill({headers,json});
  });
  const stored=()=>page.evaluate(async()=>{
   const db=await new Promise((ok,no)=>{
    const req=indexedDB.open('trainlog-sync');
    req.onsuccess=()=>ok(req.result);req.onerror=no;
   });
   const result=[];
   for(const name of db.objectStoreNames){
    const store=db.transaction(name).objectStore(name);
    result.push(...await new Promise(ok=>{
     const req=store.getAll();req.onsuccess=()=>ok(req.result);
    }));
   }
   db.close();return JSON.stringify(result);
  });
  const connect=async suffix=>{
   await $('#apiKey').fill('private-test-'+suffix);
   await $('#settingsForm button[type=submit]').click();
   await $('#results').waitFor();
  };
  await page.goto(new URL('?year=2026#rides',entry).href);
  await connect('A');
  assert.match(await stored(),/Early ride/);
  assert.doesNotMatch(await stored(),/private-test/);
  requests.length=0;
  await page.reload();await $('#results').waitFor();
  assert.equal(requests.length,0);
  await $('nav [href="#fitness"]').click();
  await $('#fitBody .empty:not(:has(button))').waitFor();
  await page.getByText('No fitness or fatigue values',{exact:false}).waitFor();
  assert.deepEqual(requests.map(r=>r[0]),['wellness']);
  await $('nav [href="#rides"]').click();await $('#results').waitFor();
  requests.length=0;
  rows.pop();rows.push(activity('Replacement ride','2026-12-21'));
  await page.clock.fastForward(300000);await $('#refreshNotice').waitFor();
  assert.deepEqual(requests,[['activities','2026-12-16','2026-12-22']]);
  assert.match(await $('#results').innerText(),/Replacement ride/);
  assert.doesNotMatch(await stored(),/Evening ride/);
  fail=true;
  await page.clock.fastForward(300000);await $('#autoError').waitFor();
  assert.match(await stored(),/Replacement ride/);
  fail=false;
  rows[0].name='Corrected in March';
  await $('#refresh').click();await page.getByText('Corrected in March').first().waitFor();
  await $('#profile').click();await connect('B');
  assert.match(await $('#results').innerText(),/Second profile/);
  assert.doesNotMatch(await stored(),/Replacement ride|Corrected in March|private-test/);
  await $('#profile').click();await $('#clearSync').click();
  await $('#clearSync:not([disabled])').waitFor();
  assert.equal(await stored(),'[]');
  await $('nav [href="#rides"]').click();await $('#results').waitFor();
  assert.match(await stored(),/Second profile/);
  await $('#profile').click();await $('#disconnect').click();
  await $('#disconnect').waitFor({state:'detached'});
  assert.equal(await stored(),'[]');
  assert.deepEqual(errors,[]);
  console.log('Passed offline store reuse, shared Fitness activities, seven-day reconciliation, deletion, recovery, manual sync, account replacement, clear and disconnect.');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
