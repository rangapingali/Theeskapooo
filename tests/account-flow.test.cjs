const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {JSDOM}=require('jsdom');
const tick=()=>new Promise(r=>setTimeout(r,20));

function accountPage(name,mode,user,api){
 const dom=new JSDOM(fs.readFileSync(name+'.html','utf8'),{url:'https://app.example.test/'+name+'.html',runScripts:'outside-only'});
 const w=dom.window;
 user={...user,getIdToken:async()=> 'token'};
 w.KitswAuth={current:async()=>user,login:async()=>user,register:async()=>({user,verificationSent:true}),refresh:async()=>user,resend:async()=>{},reset:async()=>{},logout:async()=>{}};
 w.AbortSignal={timeout:()=>undefined};
 w.fetch=async path=>({ok:true,json:async()=>api(path)});
 return {dom,w};
}

test('shop account routing separates registration, approval and QR screens',async()=>{
 const cases=[
  {shops:[],href:'shop-register.html'},
  {shops:[{status:'pending',name:'Pending Shop'}],href:'shop-status.html'},
  {shops:[{status:'active',name:'Active Shop',id:'active-shop'}],href:'shop-home.html'}
 ];
 for(const item of cases){
  const {dom,w}=accountPage('shop-login','shop',{email:'owner@example.test',emailVerified:true},()=>({shops:item.shops}));
  try{w.eval(fs.readFileSync('account-auth.js','utf8'));await tick();assert.equal(w.document.getElementById('continue-account').getAttribute('href'),item.href);if(item.href==='shop-home.html')assert.equal(w.document.querySelector('#owner-desks a').getAttribute('href'),'operator.html?shop=active-shop');}finally{dom.window.close();}
 }
});

test('admin and KITSW account pages use separate server role checks',async()=>{
 for(const [name,mode,response,target] of [
  ['admin-login','admin',{isAdmin:true,isOperator:false},'admin.html'],
  ['kitsw-login','kitsw',{isAdmin:false,isOperator:true},'operator.html']
 ]){
  const {dom,w}=accountPage(name,mode,{email:'staff@example.test',emailVerified:true},()=>response);
  try{w.eval(fs.readFileSync('account-auth.js','utf8'));await tick();assert.equal(w.document.getElementById('continue-account').getAttribute('href'),target);}finally{dom.window.close();}
 }
});

test('KITSW login rejects an unassigned email through the server role check',async()=>{
 const {dom,w}=accountPage('kitsw-login','kitsw',{email:'other@example.test',emailVerified:true},()=>({isAdmin:false,isOperator:false}));
 try{w.eval(fs.readFileSync('account-auth.js','utf8'));await tick();assert.equal(w.document.getElementById('continue-account').hidden,true);assert.match(w.document.getElementById('auth-status').textContent,/not assigned/);}finally{dom.window.close();}
});

test('shop owner QR page renders only the authenticated account shops',async()=>{
 const dom=new JSDOM(fs.readFileSync('shop-home.html','utf8'),{url:'https://app.example.test/shop-home.html',runScripts:'outside-only'});
 const w=dom.window;
 w.KitswAuth={current:async()=>({email:'owner@example.test',emailVerified:true,getIdToken:async()=> 'token'})};
 w.AbortSignal={timeout:()=>undefined};
 w.fetch=async path=>{
  if(path==='\/api\/my-shops')return {ok:true,json:async()=>({shops:[{id:'owned-shop',name:'Owned Shop',status:'active'}]})};
  if(path==='\/api\/shop-qr\/owned-shop')return {ok:true,json:async()=>({link:'https://app.example.test/dashboard.html?shop=owned-shop',qr:'data:image/png;base64,owned'})};
  throw Error('Unexpected request '+path);
 };
 try{w.eval(fs.readFileSync('shop-home.js','utf8'));await tick();const list=w.document.getElementById('shop-home-list');assert.equal(list.children.length,1);assert.equal(list.textContent.includes('Owned Shop'),true);assert.equal(list.querySelector('img').src,'data:image/png;base64,owned');assert.equal(w.document.getElementById('shop-home-status').textContent,'');}finally{dom.window.close();}
});

test('admin shop review page requires the server-admin role and renders only review controls',async()=>{
 const dom=new JSDOM(fs.readFileSync('admin-shops.html','utf8'),{url:'https://app.example.test/admin-shops.html',runScripts:'outside-only'});
 const w=dom.window;
 w.KitswAuth={current:async()=>({email:'admin@example.test',emailVerified:true,getIdToken:async()=> 'token'})};
 w.AbortSignal={timeout:()=>undefined};
 w.fetch=async path=>{
  if(path==='\/api\/me')return {ok:true,json:async()=>({isAdmin:true,isOperator:false})};
  if(path==='\/api\/admin\/shops')return {ok:true,json:async()=>({shops:[{id:'pending-shop',name:'Pending Shop',status:'pending',ownerName:'Owner',ownerEmail:'owner@example.test',phone:'9876543210',address:'KITSW Road',city:'Warangal',state:'Telangana',pincode:'506015',open:'09:00',close:'17:30',closedDays:[],rates:{bw:5,colour:10,priority:8},upiId:'owner@bank',payeeName:'Owner',version:1}]})};
  throw Error('Unexpected request '+path);
 };
 try{w.eval(fs.readFileSync('admin-shops.js','utf8'));await tick();const list=w.document.getElementById('admin-shops-list');assert.equal(list.children.length,1);assert.equal(list.textContent.includes('Pending Shop'),true);assert.equal(list.querySelector('button').textContent,'Approve shop');assert.equal(w.document.getElementById('admin-shops-status').textContent,'');}finally{dom.window.close();}
});

test('shop and KITSW account pages allow general emails while administrator login keeps configured policy',async()=>{
 const context={window:{KITSW_FIREBASE_CONFIG:{},location:{pathname:'/shop-signup.html'}}};
 vm.runInNewContext(fs.readFileSync('auth-service.js','utf8'),context);
 await assert.rejects(context.window.KitswAuth.register('owner@example.test','x'),{code:'app/not-configured'});
 const kitsw={window:{KITSW_FIREBASE_CONFIG:{},location:{pathname:'/kitsw-login.html'}}};
 vm.runInNewContext(fs.readFileSync('auth-service.js','utf8'),kitsw);
 await assert.rejects(kitsw.window.KitswAuth.login('owner@example.test','x'),{code:'app/not-configured'});
 const admin={window:{KITSW_FIREBASE_CONFIG:{},location:{pathname:'/admin-login.html'}}};
 vm.runInNewContext(fs.readFileSync('auth-service.js','utf8'),admin);
 await assert.rejects(admin.window.KitswAuth.login('owner@example.test','x'),{code:'app/not-configured'});
});

test('a shop account gets no admin destination', async()=>{
 const {w}=accountPage('admin-login','admin',{email:'owner@example.test',emailVerified:true},()=>({isAdmin:false}));
 try{w.eval(fs.readFileSync('account-auth.js','utf8'));await tick();assert.ok(w.document.querySelector('#continue-account').hidden);assert.equal(w.document.querySelector('#account-logout').hidden,false);}finally{w.close();}
});
test('Render serves account pages and keeps old scripts and private assets unavailable', async()=>{
 process.env.KITSW_ENABLE_ORDERS='false';const server=require('../server/index.cjs').listen(0,'127.0.0.1');
 await new Promise(r=>server.once('listening',r));const get=file=>fetch('http://127.0.0.1:'+server.address().port+'/'+file);
 try{for(const file of require('../server/public-files.cjs').filter(f=>/account|shop-|admin|kitsw-login|staff/.test(f)))assert.equal((await get(file)).status,200,file);
 for(const file of ['staff.js','shop-portal.js','.env','server/index.cjs'])assert.equal((await get(file)).status,404,file);
 }finally{server.close();}
});
