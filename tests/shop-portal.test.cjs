const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');
const tick=()=>new Promise(resolve=>setTimeout(resolve,20));
test('owner sign-in accepts an existing password while new accounts require the stronger password',async()=>{
 const dom=new JSDOM(fs.readFileSync('shop-portal.html','utf8'),{url:'https://app.example.test/shop-portal.html',runScripts:'outside-only'});
 try{
  const w=dom.window,document=w.document;let logins=0,registrations=0;
  w.KitswAuth={current:async()=>null,login:async()=>{logins++;},register:async()=>{registrations++;return{verificationSent:true};}};
  w.eval(fs.readFileSync('shop-portal.js','utf8'));await tick();
  const fill=()=>{document.getElementById('partner-email').value='owner@example.test';document.getElementById('partner-password').value='OldPass1';};
  fill();assert.equal(document.getElementById('partner-login').checkValidity(),true);
  document.getElementById('partner-login').dispatchEvent(new w.Event('submit',{cancelable:true}));await tick();assert.equal(logins,1);
  fill();document.getElementById('partner-register').click();await tick();assert.equal(registrations,0);assert.match(document.getElementById('partner-status').textContent,/12 or more/);
  fill();document.getElementById('partner-password').value='NewStrongPass123';document.getElementById('partner-register').click();await tick();assert.equal(registrations,1);
 }finally{dom.window.close();}
});
