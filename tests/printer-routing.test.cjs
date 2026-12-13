const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {JSDOM}=require('jsdom');
test('operator routing uses printed sides, allows override, and keeps automation collapsed and manual printing visible',async()=>{
 const dom=new JSDOM(fs.readFileSync('operator.html','utf8'),{url:'https://example.test/operator.html',runScripts:'outside-only'}),w=dom.window;
 w.setInterval=()=>0;Object.defineProperty(w.navigator,'userAgent',{value:'Android'});
 const defaults=require('../print-core.js').defaults;
 const files=[{name:'large.pdf',settings:{...defaults,pages:80,layout:4}},{name:'small.pdf',settings:{...defaults,pages:30,range:'1-5'}},{name:'colour.pdf',settings:{...defaults,colour:'colour',sides:'double'}}];
 let submitted;
 w.KitswAuth={current:async()=>({uid:'operator',email:'operator@kitsw.ac.in',emailVerified:true})};
 w.OrderService={printDevices:async()=>({devices:[{device:'b'.repeat(64),label:'Counter phone',platform:'android'}]}),me:async()=>({isOperator:true}),configuration:async()=>({paymentMode:'self_declared'}),shop:async()=>({acceptingOrders:true}),operatorOrders:async()=>({orders:[{id:'11111111-1111-1111-1111-111111111111',uid:'student',status:'accepted',paymentStatus:'paid',files,quoteAmountPaise:12500}]}),mobilePrint:async(id,index,printer)=>{submitted={index,printer};return{id,index,ticket:'a'.repeat(64)};}};
 try{
  w.eval(fs.readFileSync('print-core.js','utf8'));w.eval(fs.readFileSync('operator.js','utf8'));await new Promise(r=>setImmediate(r));
  const cards=[...w.document.querySelectorAll('.operator-file')];assert.equal(cards[0].querySelector('select').value,'kyocera-new');assert.equal(cards[1].querySelector('select').value,'kyocera-old');assert.equal(cards[2].querySelector('select').value,'canon');
  assert.equal(cards[0].querySelector('.automation-options').open,false);assert.equal(cards[0].querySelector('.manual-print-options').tagName,'SECTION');
  const choice=cards[0].querySelector('select');choice.value='kyocera-old';choice.dispatchEvent(new w.Event('change'));
  [...cards[0].querySelectorAll('button')].find(b=>b.textContent==='Print with Android helper').click();await new Promise(r=>setImmediate(r));assert.deepEqual(submitted,{index:0,printer:'kyocera-old'});
  assert.ok([...cards[2].querySelectorAll('button')].some(b=>b.disabled&&b.textContent.includes('Colour duplex')));
 }finally{w.close();}
});

test('a paired external Windows shop can request, inspect and withdraw one file without campus routing',async()=>{
 const dom=new JSDOM(fs.readFileSync('operator.html','utf8'),{url:'https://example.test/operator.html?shop=alpha',runScripts:'outside-only'}),w=dom.window;
 const device='b'.repeat(64),id='11111111-1111-1111-1111-111111111111';
 w.setInterval=()=>0;w.ShopContext={id:'alpha',external:true};
 w.KitswAuth={current:async()=>({uid:'owner',email:'o@example.com',emailVerified:true})};
 let state='none',sent;
 const files=[{name:'p.pdf',settings:{...require('../print-core.js').defaults}}];
 w.OrderService={printDevices:async()=>({devices:[{device,label:'Counter PC',platform:'windows'}]}),me:async()=>({isOperator:true}),configuration:async()=>({paymentMode:'self_declared'}),shop:async()=>({acceptingOrders:true}),operatorOrders:async()=>({orders:[{id,uid:'guest',status:'accepted',paymentStatus:'paid',files,quoteAmountPaise:500}]}),mobilePrint:async(...args)=>{sent=args;state='issued';return {id,index:0,device,platform:'windows'};},printStatus:async()=>({state}),cancelPrint:async()=>({state:state='cancelled'})};
 try{
  const tick=()=>new Promise(r=>setImmediate(r));
  w.eval(fs.readFileSync('print-core.js','utf8'));w.eval(fs.readFileSync('operator.js','utf8'));await tick();
  const panel=w.document.querySelector('.automation-options');
  assert.ok(panel);assert.doesNotMatch(panel.textContent,/Kyocera|3212i/i);
  const [send,check,cancel]=panel.querySelectorAll('button');
  assert.equal(send.textContent,'Send to Windows bridge');send.click();await tick();
  assert.deepEqual(sent,[id,0,'system',true,device,false]);assert.equal(cancel.hidden,false);
  check.click();await tick();assert.match(panel.textContent,/Waiting for device/);
  cancel.click();await tick();assert.equal(state,'cancelled');assert.equal(cancel.hidden,true);
  state='uncertain';check.click();await tick();assert.equal(send.disabled,true);
 }finally{w.close();}
});
