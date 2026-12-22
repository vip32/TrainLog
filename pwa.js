'use strict';
const TrainLogPWA=(()=>{
 const hosted=window.isSecureContext&&['https:','http:'].includes(location.protocol);
 const standalone=matchMedia('(display-mode: standalone)');
 let offer,installed=false;
 function available(){
  return hosted&&!installed&&!standalone.matches&&!navigator.standalone;
 }
 window.addEventListener('beforeinstallprompt',event=>{
  if(!available())return;
  event.preventDefault();
  offer=event;
 });
 window.addEventListener('appinstalled',()=>{
  installed=true;
  offer=null;
  document.querySelector('#installApp')?.remove();
 });
 async function install(){
  if(!available())return;
  if(offer){
   const prompt=offer;
   offer=null;
   try{await prompt.prompt();return}catch{/* Browser no longer permits this prompt. */}
  }
  show('Install TrainLog',`<p>Open this page in the browser you use for training.</p>
   <h3>iPhone or iPad</h3><p>In Safari, tap Share, choose Add to Home Screen, then tap Add.</p>
   <h3>Android</h3><p>In Chrome, open the menu and choose Add to Home screen or Install app.</p>
   <h3>Desktop</h3><p>Look for the install icon in the address bar or the install option in your browser’s menu.</p>
   <p>You’ll need a connection to load activities and save calendar changes.</p>`);
 }
 function connection(){
  document.querySelector('#offlineBanner').hidden=navigator.onLine;
 }
 window.addEventListener('offline',connection);
 window.addEventListener('online',connection);
 connection();
 if(hosted&&'serviceWorker' in navigator){
  navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(()=>{
   console.warn('TrainLog could not enable offline startup.');
  });
 }
 return {available,install};
})();
