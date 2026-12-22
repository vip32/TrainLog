// Run against the Docker host. Temporary Chromium context and synthetic activity data.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const entry=new URL(process.argv[2]||'http://127.0.0.1:8764/');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  const context=await browser.newContext({viewport:{width:390,height:844},colorScheme:'dark'});
  const page=await context.newPage(),errors=[],writes=[];
  page.setDefaultTimeout(7500);
  page.on('pageerror',err=>{errors.push(err.message);console.error(err.message)});
  page.on('console',m=>{if(/Content Security Policy/i.test(m.text()))errors.push(m.text())});
  const $=s=>page.locator(s);
  const snap=async label=>{if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/pwa-'+label+'.png'})};
  const key='synthetic-pwa-key',activity='Synthetic PWA ride';
  let reads=0;
  await context.route('https://intervals.icu/**',async route=>{
   const request=route.request(),url=new URL(request.url());
   const headers={'access-control-allow-origin':'*','access-control-allow-headers':'authorization'};
   if(request.method()==='OPTIONS')return route.fulfill({headers,status:200});
   if(request.method()!=='GET')writes.push(request.method());
   reads++;
   const json=url.pathname.endsWith('/activities')?[{id:'pwa1',type:'Ride',name:activity,start_date_local:'2025-03-05T13:00:00',moving_time:3600,distance:25000}]:[];
   return route.fulfill({headers,json});
  });
  const doc=await page.goto(new URL('?year=2025#rides',entry).href);
  assert.equal(doc.status(),200);
  await page.waitForFunction(()=>navigator.serviceWorker?.controller);
  const session=await context.newCDPSession(page);
  const manifest=await session.send('Page.getAppManifest');
  assert.deepEqual(manifest.errors,[]);
  const config=JSON.parse(manifest.data);
  assert.equal(config.display,'standalone');
  assert.equal(new URL(config.start_url,manifest.url).href,entry.href);
  assert.equal(config.short_name,'TrainLog');
  for(const name of ['icon-192.png','icon-512.png','maskable-512.png','apple-touch-icon.png']){
   const expected=name==='apple-touch-icon.png'?180:name==='icon-192.png'?192:512;
   const size=await page.evaluate(async src=>{
    const img=new Image();img.src=src;await img.decode();return [img.naturalWidth,img.naturalHeight];
   },name);
   assert.deepEqual(size,[expected,expected]);
  }
  const install=await session.send('Page.getInstallabilityErrors');
  assert.deepEqual(install.installabilityErrors,[]);
  await session.detach();
  assert.ok(await $('#installApp').isVisible());
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await snap('profile');
  await page.evaluate(()=>{
   const e=new Event('beforeinstallprompt',{cancelable:true});
   e.prompt=async()=>{window.promptCount=(window.promptCount||0)+1;return {outcome:'dismissed'}};
   window.dispatchEvent(e);
  });
  await $('#installApp').click();
  assert.equal(await page.evaluate(()=>window.promptCount),1);
  await page.evaluate(()=>window.dispatchEvent(new Event('appinstalled')));
  assert.equal(await $('#installApp').count(),0);
  await $('#apiKey').fill(key);
  await $('#settingsForm button[type=submit]').click();
  await $('#results').waitFor();
  assert.match(await $('#results').innerText(),/Synthetic PWA ride/);
  const initial=reads;
  await context.setOffline(true);
  await $('#offlineBanner').waitFor();
  assert.match(await $('#results').innerText(),/Synthetic PWA ride/);
  const offlineDoc=await page.reload({waitUntil:'domcontentloaded'});
  assert.ok(offlineDoc.fromServiceWorker());
  await $('#results').waitFor();
  assert.ok(page.url().endsWith('?year=2025#rides'));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.match(await $('#results').innerText(),/Synthetic PWA ride/);
  assert.equal(reads,initial);
  await snap('offline');
  await Promise.all([page.waitForResponse(r=>r.url().includes('/events?')),context.setOffline(false)]);
  await $('#refresh:not([disabled])').waitFor();
  assert.match(await $('#results').innerText(),/Synthetic PWA ride/);
  assert.ok(reads>initial);
  assert.equal(await $('#offlineBanner').isVisible(),false);
  assert.deepEqual(writes,[]);
  const cache=await page.evaluate(async()=>{
   const keys=await caches.keys(),files=[];
   for(const name of keys){
    const store=await caches.open(name);
    for(const request of await store.keys()){
     const response=await store.match(request);
     files.push({url:request.url,auth:request.headers.has('authorization'),leak:/synthetic-pwa-key|Synthetic PWA ride/.test(await response.text())});
    }
   }
   return files;
  });
  assert.ok(cache.some(f=>f.url.endsWith('/index.html')));
  assert.ok(cache.some(f=>f.url.endsWith('/app.js')));
  assert.ok(cache.every(f=>!f.auth&&!f.leak&&new URL(f.url).origin===entry.origin&&!new URL(f.url).search));
  assert.deepEqual(errors,[]);
  console.log('Passed Chromium installability, icons, install prompt, offline deep link, reconnect and cache isolation ('+cache.length+' static files).');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
