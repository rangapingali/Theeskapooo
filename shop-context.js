/* The URL selects the shop. No shared localStorage value can switch another tab. */
window.ShopContext=(()=>{
 const raw=new URLSearchParams(location.search).get('shop'),id=raw||'kitsw',external=id!=='kitsw';
 const guestPage=external&&/(?:^\/$|\/(?:index|dashboard)\.html$)/.test(location.pathname);
 const valid=/^[a-z][a-z0-9-]{2,39}$/.test(id);
 const api=path=>path+(path.includes('?')?'&':'?')+'shop='+encodeURIComponent(id);
 const url=path=>{const u=new URL(path,location.href);if(external&&u.origin===location.origin)u.searchParams.set('shop',id);return u.pathname+u.search+u.hash;};
 const state={id,external,guestPage,api,url,profile:null};
 state.applyPricing=()=>{const p=state.profile;if(p&&window.PrintCore){Object.assign(window.PrintCore.rates.A4,{bw:p.rates.bw,colour:p.rates.colour});window.PrintCore.priorityFee=p.rates.priority;}};
 let guestPromise;
 state.guestUser=async()=>{
  await state.ready;
  if(!state.profile)throw Error('This shop is unavailable.');
  if(!guestPromise)guestPromise=fetch(api('/api/guest-session'),{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(20000)}).then(async r=>{const d=await r.json();if(!r.ok)throw Error(d.error||'Unable to start your private order session.');return{uid:d.uid,email:'',emailVerified:true,isGuest:true,getIdToken:async()=>''};}).catch(e=>{guestPromise=null;throw e;});
  return guestPromise;
 };
 function branding(p){
  document.title=p.name+' · THEESKAPOOO';
  const banner=document.createElement('section');banner.className='shop-identity';banner.setAttribute('aria-label','Selected shop');
  const title=document.createElement('strong');title.textContent=p.name;
  const address=document.createElement('span');address.textContent=p.address+', '+p.city+' · '+p.open+'–'+p.close+' IST';
  banner.append(title,address);(document.querySelector('.dashboard-main')||document.querySelector('main')||document.body).prepend(banner);
  for(const s of ['.campus-tag','.campus-pill']){const n=document.querySelector(s);if(n)n.textContent=p.name;}
  document.querySelectorAll('a[href*="kitsw.ac.in"]').forEach(n=>n.hidden=true);
  const choice=document.querySelector('#shop option');if(choice)choice.textContent=p.name;
  const subtitle=document.querySelector('.page-heading p:not(.eyebrow)');if(subtitle&&guestPage)subtitle.textContent='Upload here. Collect at '+p.name+'.';
  document.querySelectorAll('.eyebrow').forEach(n=>{n.textContent=n.textContent.replace(/YOUR CAMPUS PRINT TRAIL/g,'YOUR PRINT ORDERS');});
  document.querySelectorAll('.microcopy').forEach(n=>{if(n.textContent.startsWith('Shop hours (IST):'))n.textContent='Shop hours (IST): '+p.open+'–'+p.close+'.';});
  const guide=document.querySelector('.operator-guide');
  if(guide){
    guide.querySelector('label')?.remove();
    guide.querySelectorAll(':scope > p').forEach(n=>{
      if(n.textContent.startsWith('Use Prepare for KYOCERA'))n.textContent='Choose Prepare for your printer app, then choose your normal printing app from the phone share menu. If sharing is unavailable, download the prepared PDF and open it in that app. Select the printer there.';
      if(n.textContent.startsWith('Prepared PDF applies'))n.textContent='The prepared PDF applies ordered pages, copies, copy order, orientation and layout. Choose the correct B&W or colour printer in your printing app.';
      n.textContent=n.textContent.replace(/student/g,'customer');
    });
  }
  if(p.status==='suspended'){const n=document.createElement('p');n.className='notice';n.textContent='New orders are paused for this shop. Existing customers can still check their orders and contact the shop.';banner.append(n);}
  state.applyPricing();
  if(!guestPage){address.textContent='Order desk · '+p.city;return;}
  const phone=document.createElement('a');phone.href='tel:+'+(p.phone.length===10?'91':'')+p.phone;phone.textContent='Contact shop: '+p.phone;banner.append(phone);
  document.querySelectorAll('.estimate-note, #guide-rates').forEach(n=>n.textContent='₹'+p.rates.bw+' B&W / ₹'+p.rates.colour+' colour per printed side.');
  const priority=document.querySelector('#priority-summary');if(priority)priority.textContent='Priority fee: ₹'+p.rates.priority;
  const urgent=document.querySelector('#urgent-order')?.closest('label');if(urgent)urgent.querySelectorAll('span,small,strong').forEach(n=>{if(!n.children.length)n.textContent=n.textContent.replace(/₹8/g,'₹'+p.rates.priority);});
  const time=document.querySelector('#payment-time');if(time){time.min=p.open;time.max=String(Number(p.close.slice(0,2))-1).padStart(2,'0')+p.close.slice(2);}
  const appointmentNote=document.querySelector('#offline-appointment>p');if(appointmentNote&&time)appointmentNote.textContent='Pay within 1 hour or the unpaid order is cancelled. Latest appointment: '+time.max+' IST. Your queue position starts after payment. Show your offline ID.';
  if(guestPage){const n=document.createElement('p');n.className='notice';n.textContent='Your orders stay private in this browser for 30 days. Save your collection code and private pickup PIN. Keep the PIN until collection; it is needed to hand over your prints, even if you clear browser data.';document.querySelector('#orders-view')?.prepend(n);}
 }
 state.ready=external?(async()=>{if(!valid)throw Error('Invalid shop link. Scan the shop QR again.');const r=await fetch(api('/api/config'),{cache:'no-store',signal:AbortSignal.timeout(20000)});const d=await r.json();if(!r.ok||!d.shop)throw Error(d.error||'Shop unavailable. Check the QR code with the owner.');state.profile=d.shop;branding(d.shop);return d.shop;})():Promise.resolve(null);
 state.ready.catch(e=>{const n=document.createElement('p');n.className='notice error-notice';n.setAttribute('role','alert');n.textContent=e.message;document.body.prepend(n);});
 document.addEventListener('click',event=>{const a=event.target.closest('a[href]');if(!external||!a||a.hasAttribute('download')||a.getAttribute('href').startsWith('#'))return;const u=new URL(a.href,location.href);if(u.origin===location.origin&&/\/(index|dashboard|operator|earnings|staff|admin|trending)\.html$/.test(u.pathname))a.href=url(a.href);},true);
 if(guestPage&&location.pathname!=='/dashboard.html'){state.ready.then(()=>location.replace(url('dashboard.html'))).catch(()=>{});const form=document.querySelector('.login-card');if(form)form.hidden=true;}
 return state;
})();
