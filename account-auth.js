(()=>{
 const $=id=>document.getElementById(id),auth=window.KitswAuth,mode=document.body.dataset.authMode;let busy=false;
 const signup=mode==='signup',admin=mode==='admin',kitsw=mode==='kitsw';
 const email=()=>$('account-email').value.trim().toLowerCase();
 const message=(text,error=false)=>{$('auth-status').textContent=text;$('auth-status').dataset.error=String(error);};
 const errors={'auth/invalid-credential':'The email or password is incorrect. Please try again.','auth/email-already-in-use':'This email already has an account. Use Shop sign in or reset your password.','auth/too-many-requests':'Too many attempts. Please wait a little and try again.','auth/network-request-failed':'Check your internet connection and try again.','app/sdk-load-failed':'Sign-in could not load. Check your connection and retry.','auth/weak-password':'Choose a stronger app password.','app/college-email':'Enter a valid email address.'};
 async function roles(user,path){const r=await fetch('/api/'+path,{headers:{Authorization:'Bearer '+await user.getIdToken()},cache:'no-store',signal:AbortSignal.timeout(20000)});const d=await r.json();if(!r.ok)throw Error(d.error||'Unable to check account access.');return d;}
 async function show(){
  const user=await auth.current();$('account-form').hidden=!!user;$('signed-in').hidden=!user;$('verify-account').hidden=true;$('continue-account').hidden=true;$('account-logout').hidden=!user;
  if(!user){message('');return;}
  $('signed-email').textContent=user.email;
  if(!user.emailVerified){$('verify-account').hidden=false;message('Open the verification link in your email, then come back here.');return;}
  let target,label;
  if(admin||kitsw){const access=await roles(user,'me');if(admin&&!access.isAdmin){message('This account is not an administrator. Log out to use your assigned admin email.',true);return;}if(kitsw&&!access.isOperator){message('This account is not assigned to the KITSW shop. Other shop owners should use Shop sign in.',true);return;}target=admin?'admin.html':'operator.html';label=admin?'Open admin dashboard':'Open KITSW order desk';}
  else {const data=await roles(user,'my-shops');target=data.shops.some(p=>['active','suspended'].includes(p.status))?'shop-home.html':data.shops.length?'shop-status.html':'shop-register.html';label=target==='shop-home.html'?'Open my shop':target==='shop-status.html'?'View approval status':'Register my shop';}
  const go=$('continue-account');go.href=target;go.textContent=label;go.hidden=false;message('You are signed in. Continue below.');
 }
 async function run(fn){if(busy)return;busy=true;$('auth-retry').hidden=true;document.querySelectorAll('button:not([data-logout])').forEach(b=>b.disabled=true);try{await fn();}catch(e){message(errors[e.code]||e.message||'Unable to continue. Please try again.',true);$('auth-retry').hidden=false;}finally{busy=false;document.querySelectorAll('button:not([data-logout])').forEach(b=>b.disabled=false);$('account-password').value='';if($('account-confirm'))$('account-confirm').value='';}}
 $('account-form').onsubmit=e=>{e.preventDefault();run(async()=>{
  const password=$('account-password').value;
  if(signup){if(password.length<12||!/[A-Z]/.test(password)||!/[a-z]/.test(password)||!/[0-9]/.test(password))throw Error('Use 12 or more characters, including uppercase, lowercase and a number.');if(password!==$('account-confirm').value)throw Error('The passwords do not match.');const result=await auth.register(email(),password);window.AccountActions?.signal();await show();if(!result.verificationSent)message('Account created. Choose Resend verification email to finish setup.');}
  else{await auth.login(email(),password);window.AccountActions?.signal();await show();}
 });};
 $('password-show').onclick=()=>{const input=$('account-password'),shown=input.type==='password';input.type=shown?'text':'password';$('password-show').textContent=shown?'Hide':'Show';$('password-show').setAttribute('aria-pressed',String(shown));};
 $('reset-open')?.addEventListener('click',()=>{$('reset-panel').hidden=false;$('reset-email').value=email();$('reset-email').focus();});
 $('reset-close')?.addEventListener('click',()=>{$('reset-panel').hidden=true;});
 $('reset-form')?.addEventListener('submit',e=>{e.preventDefault();run(async()=>{await auth.reset($('reset-email').value.trim().toLowerCase());message('If an account exists, a password reset email has been sent.');$('reset-panel').hidden=true;});});
 $('verify-check').onclick=()=>run(async()=>{await auth.refresh();await show();});$('verify-send').onclick=()=>run(async()=>{await auth.resend();message('Verification email sent. Check your inbox and spam folder.');});
 $('auth-retry').onclick=()=>run(show);run(show);
})();
