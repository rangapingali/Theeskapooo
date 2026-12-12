(()=>{
 const $=id=>document.getElementById(id),auth=window.KitswAuth,form=$('shop-register-form');let user,busy=false;
 function message(text){const n=$('shop-register-status');n.textContent=text;if(text)n.scrollIntoView?.({block:'nearest'});}
 async function api(path,body){const r=await fetch('/api/'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+await user.getIdToken(),'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,cache:'no-store',signal:AbortSignal.timeout(30000)});const d=await r.json();if(!r.ok)throw Error(d.error||'Unable to complete the request.');return d;}
 async function run(fn){if(busy)return;busy=true;document.querySelectorAll('button:not([data-logout])').forEach(b=>b.disabled=true);try{await fn();}catch(e){message(e.message||'Unable to continue. Check your connection and try again.');}finally{busy=false;document.querySelectorAll('button:not([data-logout])').forEach(b=>b.disabled=false);}}
 function fill(p){const fields={...p,...p.rates};for(const input of form.elements){if(input.name in fields&&input.type!=='checkbox')input.value=fields[input.name];}form.elements.id.readOnly=true;for(const c of form.querySelectorAll('[name=closedDay]'))c.checked=(p.closedDays||[]).includes(Number(c.value));form.elements.termsAccepted.checked=false;}
 async function load(){try{user=await auth.current();if(!user){location.replace('shop-login.html');return;}if(!user.emailVerified){location.replace('shop-login.html');return;}$('shop-owner-email').textContent=user.email;const data=await api('my-shops');if(data.shops.some(p=>['active','suspended'].includes(p.status))){location.replace('shop-home.html');return;}const existing=data.shops[0];if(existing?.status==='pending'){location.replace('shop-status.html');return;}if(existing)fill(existing);$('registration').hidden=false;message('');}catch(e){message(e.message||'Unable to load your account. Refresh to try again.');}}
 ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].forEach((day,i)=>{const l=document.createElement('label'),c=document.createElement('input');c.type='checkbox';c.name='closedDay';c.value=i;l.append(c,document.createTextNode(day));$('closed-days').append(l);});
 const steps=[...form.querySelectorAll(':scope > fieldset')],fields=form.elements;let step=0;
 function navigate(index){
  message('');step=index;steps.forEach((s,i)=>s.hidden=i!==index);
  document.querySelectorAll('.registration-progress li').forEach((li,i)=>i===step?li.setAttribute('aria-current','step'):li.removeAttribute('aria-current'));
  $('previous').hidden=!index;form.querySelector('[type=submit]').textContent=index===2?'Send for approval':'Continue';
  $('review-summary').textContent=fields.name.value+' · '+fields.city.value+' · '+fields.open.value+' – '+fields.close.value+' IST · B&W ₹'+fields.bw.value+' · Colour ₹'+fields.colour.value+' · Urgent +₹'+fields.priority.value;
  fields.termsAccepted.checked=false;steps[index].querySelector('input').focus();
 }
 $('previous').onclick=()=>navigate(step-1);
 form.onsubmit=e=>{e.preventDefault();if(busy)return;
  const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
  fields.close.setCustomValidity(minutes(fields.close.value)-minutes(fields.open.value)<120?'Choose at least two hours on the same day.':'');
  $('closed-days').firstChild.firstChild.setCustomValidity(form.querySelectorAll('[name=closedDay]:checked').length>6?'Choose at least one open day.':'');
  for(const f of steps[step].querySelectorAll('input'))if(!f.reportValidity())return;
  if(step<2){navigate(step+1);return;}
  run(async()=>{const values=Object.fromEntries(new FormData(form));const body={...values,rates:{bw:Number(values.bw),colour:Number(values.colour),priority:Number(values.priority)},closedDays:[...form.querySelectorAll('[name=closedDay]:checked')].map(c=>Number(c.value)),termsAccepted:form.elements.termsAccepted.checked};await api('shop-applications',body);message('Application saved. Waiting for administrator approval.');location.replace('shop-status.html');});};
 run(load);
})();
