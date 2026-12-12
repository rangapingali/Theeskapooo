const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');
const tick=()=>new Promise(resolve=>setTimeout(resolve,20));
test('owner sign-in accepts an existing password while new accounts require the stronger password',async()=>{
 for(const mode of ['login','signup']){
  const dom=new JSDOM(fs.readFileSync('shop-'+mode+'.html','utf8'),{runScripts:'outside-only'});
  const w=dom.window,$=id=>w.document.getElementById(id);let calls=0;
  w.KitswAuth={current:async()=>null,login:async()=>{calls++},register:async()=>{calls++;return{verificationSent:true}}};
  try{w.eval(fs.readFileSync('account-auth.js','utf8'));await tick();
   const submit=async pass=>{$('account-email').value='shop@example.test';$('account-password').value=pass;if($('account-confirm'))$('account-confirm').value=pass;$('account-form').dispatchEvent(new w.Event('submit',{cancelable:true}));await tick();};
   await submit('Old123');if(mode==='signup'){assert.equal(calls,0);assert.match($('auth-status').textContent,/12 or more/);await submit('NewLongPass123');}assert.equal(calls,1);
  }finally{w.close();}
 }
});
