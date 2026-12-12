window.AccountActions=(()=>{
 const signalKey='theeskapooo:account-change';
 function signal(){try{localStorage.setItem(signalKey,String(Date.now()));}catch{}}
 function destination(){if(document.body.dataset.authMode==='kitsw')return 'kitsw-login.html';if(document.body.classList.contains('admin-page')||document.body.dataset.accountView==='admin'||document.body.dataset.authMode==='admin')return 'admin-login.html';return window.ShopContext?.external?'shop-login.html':document.body.classList.contains('shop-dashboard')?'kitsw-login.html':'shop-login.html';}
 async function logout(button){if(button.disabled)return;button.disabled=true;button.textContent='Logging out…';try{await window.KitswAuth.logout();signal();location.replace(button.dataset.logoutTo||destination());}catch{button.disabled=false;button.textContent='Retry log out';let n=document.getElementById('logout-error');if(!n){n=document.createElement('p');n.id='logout-error';n.setAttribute('role','alert');button.parentNode.append(n);}n.textContent='Could not log out. Check your connection and retry.';}}
 document.querySelectorAll('[data-logout]').forEach(b=>b.addEventListener('click',()=>logout(b)));
 window.addEventListener('storage',e=>{if(e.key===signalKey)location.reload();});
 window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
 return {signal,logout};
})();
