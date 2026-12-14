const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');
const next=()=>new Promise(r=>setImmediate(r));
const device='b'.repeat(64),id='11111111-1111-1111-1111-111111111111';
async function desk(t,{platform='android',connected=true,pages=2,shop='alpha',status='none',paymentStatus='paid'}={}){
  const dom=new JSDOM(fs.readFileSync('operator.html','utf8'),{url:'https://example.test/operator.html?shop='+shop,runScripts:'outside-only'});
  const w=dom.window,d=w.document,events=[];
  t.after(()=>w.close());
  w.setInterval=()=>0;
  Object.defineProperty(w.navigator,'userAgent',{value:platform==='android'?'Android TheeskapoooShop/4':'Browser'});
  w.ShopContext={id:shop,external:true};
  w.KitswAuth={current:async()=>({uid:'owner',email:'o@example.test',emailVerified:true})};
  const files=[{name:'notes.pdf',settings:{...require('../print-core.js').defaults,pages,colour:'colour',sides:'double'}}];
  w.prompt=(name,data)=>{
    assert.equal(name,'THEESKAPOOO_SHOP_V4');
    const msg=JSON.parse(data);assert.equal(msg.shop,shop);
    if(msg.op!=='info')events.push(msg);
    return JSON.stringify({ok:true,device:connected?device:''});
  };
  w.OrderService={
    printDevices:async()=>({devices:connected?[{device,label:'Front desk',platform}]:[]}),
    me:async()=>({isOperator:true}),configuration:async()=>({paymentMode:'self_declared'}),shop:async()=>({acceptingOrders:true}),
    operatorOrders:async()=>({orders:[{id,uid:'guest',status:'accepted',paymentStatus,files,quoteAmountPaise:500}]}),
    pairDevice:async()=>({shop,code:'c'.repeat(20)}),
    mobilePrint:async(...args)=>{
      events.push(args);status='issued';
      return {id,index:0,device,shop,platform,ticket:'a'.repeat(64)};
    },
    printStatus:async()=>({state:status}),cancelPrint:async()=>({state:status='cancelled'}),
    printPreviewPdf:async(...args)=>{events.push(args);return new Blob(['sample']);}
  };
  const dialog=d.querySelector('#print-preview');
  dialog.showModal=()=>{dialog.open=true;};
  dialog.close=()=>{dialog.open=false;dialog.onclose();};
  w.URL.createObjectURL=()=> 'blob:private-test';
  w.URL.revokeObjectURL=()=>{};
  w.eval(fs.readFileSync('print-core.js','utf8'));w.eval(fs.readFileSync('operator.js','utf8'));await next();
  d.querySelector('.queue-ticket').click();await next();
  const $=q=>d.querySelector(q);
  return {w,d,events,$,print:$('.print-action .primary-action'),update:value=>{status=value;w.dispatchEvent(new w.Event('print-update'));}};
}
test('one button, one physical tap arm, one Android ticket even when tapped twice',async t=>{
  const {w,d,events,print,$,update}=await desk(t);
  assert.equal(print.textContent,'Print');
  assert.equal(d.querySelectorAll('.operator-file button:not([hidden])').length,1);
  assert.equal($('.operator-file select'),null);
  assert.doesNotMatch($('.operator-file').textContent,/Kyocera|canon|helper|download|Prepare for/i);
  print.click();print.click();await next();
  assert.equal(events[0].op,'arm');assert.deepEqual(events[1],[id,0,'system',true,device,false]);
  assert.equal(events[2].op,'print');assert.equal(events.length,3);
  assert.ok(!d.body.textContent.includes('a'.repeat(64)));
  assert.equal($('.print-action .quiet').hidden,false);
  update('uncertain');await next();assert.ok(print.disabled);
  assert.match($('.print-action output').textContent,/Unconfirmed/);
  assert.ok($('.print-action .quiet').hidden);
});
test('connect phone keeps the pairing code off the screen',async t=>{
  const {events,d,$,print}=await desk(t,{connected:false});
  print.click();await next();assert.equal(events.length,0);
  assert.ok($('#print-devices').open);$('#connect-phone').click();await next();
  assert.deepEqual(events.map(e=>e.op),['arm','pair']);
  assert.ok(!d.body.textContent.includes('c'.repeat(20)));
});
test('PC is chosen once in setup, sends to the registered device and supports withdrawal',async t=>{
  const {w,events,$,print}=await desk(t,{platform:'windows'});
  const picker=$('#print-destination');picker.value=device;picker.dispatchEvent(new w.Event('change'));await next();
  print.click();await next();
  assert.deepEqual(events,[[id,0,'system',true,device,false]]);
  assert.ok(print.disabled);$('.print-action .quiet').click();await next();
  assert.ok(!print.disabled);
  w.OrderService.printDevices=async()=>({devices:[]});
  await $('#refresh-devices').onclick();print.click();await next();
  assert.ok($('#print-devices').open);assert.equal(events.length,1);
});
test('browser prints a prepared PDF without guessing which PC to use',async t=>{
  const {print,events,w,$}=await desk(t,{platform:'windows'});
  let revoked=[];
  w.URL.revokeObjectURL=url=>revoked.push(url);
  w.open=()=>assert.fail('No popups');
  print.click();await next();assert.equal(events.length,1);
  assert.deepEqual(events[0].slice(0,3),[id,0,'notes.pdf']);
  assert.ok($('#print-preview').open);
  assert.match($('#print-preview [data-settings]').textContent,/Colour · Double-sided, flip on long edge/);
  assert.equal($('#print-preview iframe').src,'blob:private-test');
  $('#print-preview [data-close]').click();assert.ok(!$('#print-preview').open);
  assert.equal($('#print-preview iframe'),null);
  assert.deepEqual(revoked,['blob:private-test']);
  assert.ok(!$('#print-preview a').hasAttribute('href'));
});
test('preview failures stay visible, and returning to the order allows a fresh request',async t=>{
  const {print,w,$}=await desk(t,{platform:'windows'});
  const load=w.OrderService.printPreviewPdf;
  w.OrderService.printPreviewPdf=async()=>{throw Error('Document integrity check failed.');};
  print.click();await next();
  assert.ok($('#print-preview').open);
  assert.match($('#print-preview [role=status]').textContent,/integrity check failed/);
  assert.equal($('#print-preview iframe'),null);assert.ok($('#print-preview a').hidden);
  $('#print-preview [data-close]').click();
  w.OrderService.printPreviewPdf=load;
  Object.defineProperty(w.navigator,'pdfViewerEnabled',{value:false});
  print.click();await next();
  assert.ok($('#print-preview').open);assert.equal($('#print-preview iframe'),null);
  assert.equal($('#print-preview a').href,'blob:private-test');assert.ok(!$('#print-preview a').hidden);
  $('#print-preview [data-close]').click();
});
test('closing while loading aborts the request and a late result cannot show a document',async t=>{
  const {print,w,$}=await desk(t,{platform:'windows'});
  let finish,signal;
  w.OrderService.printPreviewPdf=(id,index,name,s)=>new Promise(resolve=>{signal=s;finish=resolve;});
  print.click();assert.ok($('#print-preview').open);
  $('#print-preview [data-close]').click();assert.ok(signal.aborted);
  finish(new Blob(['sample']));await next();
  assert.equal($('#print-preview iframe'),null);assert.ok(!print.disabled);
});
test('large jobs require extra confirmation, unpaid orders have no Print action',async t=>{
  const {print,w,events}=await desk(t,{pages:101});
  w.confirm=()=>false;print.click();await next();assert.deepEqual(events.map(e=>e.op),['arm']);events.length=0;
  w.confirm=()=>true;print.click();await next();assert.equal(events[1].at(-1),true);
  const unpaid=await desk(t,{paymentStatus:'unpaid'});assert.equal(unpaid.print,null);
});
test('already released jobs cannot be printed again after reload',async t=>{
  const {events,print}=await desk(t,{status:'submitted'});assert.ok(print.disabled);print.click();assert.deepEqual(events,[]);
});
