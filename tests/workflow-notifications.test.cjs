const {test}=require('node:test');
const assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const fs=require('node:fs');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('device notifications require opt-in and use the installed service worker',async()=>{
 const dom=new JSDOM('<div class="user-menu"></div>',{url:'https://example.test',runScripts:'outside-only'});const w=dom.window;
 let requested=0,shown=[];
 Object.defineProperty(w,'isSecureContext',{value:true});
 w.Notification={permission:'default',requestPermission:async()=>{requested++;w.Notification.permission='granted';return 'granted';}};
 Object.defineProperty(w.navigator,'serviceWorker',{value:{getRegistration:async()=>({active:true,showNotification:async(...args)=>shown.push(args)})}});
 try{
  w.eval(fs.readFileSync('pwa.js','utf8'));
  await w.AppNotifications.notify('New order','Open the shop','new','operator.html');assert.equal(shown.length,0);assert.equal(requested,0);
  w.document.querySelector('#notification-alerts').click();await tick();assert.equal(requested,1);
  await w.AppNotifications.notify('New order','Open the shop','new','operator.html');assert.equal(shown.length,1);assert.equal(shown[0][1].data.page,'operator.html');
  w.document.querySelector('#notification-alerts').click();await tick();
  await w.AppNotifications.notify('New order','Open the shop','new');assert.equal(shown.length,1);
 }finally{w.close();}
});
test('prepared preview checks the shop, session, type and PDF boundaries without opening a tab',async t=>{
 const dom=new JSDOM('',{url:'https://example.test',runScripts:'outside-only'}),w=dom.window;
 t.after(()=>w.close());
 let calls=[],response;
 w.ShopContext={api:path=>path+'&shop=studio'};
 w.KitswAuth={current:async()=>({emailVerified:true,getIdToken:async()=> 'test-token'})};
 w.fetch=async(url,options)=>{calls.push({url,options});return response;};
 w.eval(fs.readFileSync('order-service.js','utf8'));
 const signal=new AbortController().signal;
 const load=(name='notes.pdf')=>w.OrderService.printPreviewPdf('order',0,name,signal);
 const pdf=Buffer.from('%PDF-1.7\n...\n%%EOF\n');
 const pdfResponse=body=>new Response(body,{headers:{'content-type':'application/pdf'}});
 for(const ext of ['pdf','png']){
  response=pdfResponse(pdf);
  assert.equal(await (await load('order.'+ext)).text(),pdf.toString());
  const {url,options}=calls.at(-1);
  assert.equal(url,'/api/operator/orders/order/files/0?prepared=1&shop=studio');
  assert.equal(options.headers.Authorization,'Bearer test-token');
  assert.equal(options.cache,'no-store');
  assert.equal(options.signal,signal);
 }
 await assert.rejects(load('notes.docx'),/usual application/);assert.equal(calls.length,2);
 for(response of [new Response('<html>'),pdfResponse(''),pdfResponse('bad%%EOF'),pdfResponse('%PDF-truncated')]){
   await assert.rejects(load(),/incomplete or invalid/);
 }
 response=new Response('{}',{status:401});await assert.rejects(load(),/Sign in/);
 response=new Response(JSON.stringify({error:'Payment is required.'}),{status:409});
 await assert.rejects(load(),/Payment is required/);
});
