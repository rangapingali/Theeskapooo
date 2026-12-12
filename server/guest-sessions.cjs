const {randomBytes,createHash,randomUUID}=require('node:crypto');
const scope=require('./shop-context.cjs');
const COOKIE='theeskapooo_guest',TTL=30*24*3600000;
const hash=value=>createHash('sha256').update(value).digest('hex');
function cookie(req){const item=(req.get('cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(COOKIE+'='));const token=item?.slice(COOKIE.length+1);return /^[a-f0-9]{64}$/.test(token||'')?token:null;}
function guestSessions(db){
 async function identity(req){const token=cookie(req);if(!token)return null;const session=(await db.collection('guestSessions').doc(hash(token)).get()).data();if(!session||session.expiresMs<=Date.now())return null;return {uid:session.uid,email:'',email_verified:false,guest:true};}
 async function start(req,res){
  if(!scope.external())throw scope.fail(403,'Scan an active shop QR code to start a guest order.');
  let user=await identity(req);
  if(!user&&scope.current().profile.status!=='active')throw scope.fail(403,'This shop is paused. New guest sessions are unavailable.');
  if(!user){const token=randomBytes(32).toString('hex'),uid='guest-'+randomUUID(),ref=db.collection('guestSessions').doc(hash(token));await db.runTransaction(tx=>tx.create(ref,{uid,expiresMs:Date.now()+TTL}),ref);
   res.cookie(COOKIE,token,{httpOnly:true,secure:req.secure||process.env.RENDER==='true',sameSite:'lax',maxAge:TTL,path:'/'});user={uid,email:'',guest:true};}
  res.set('Cache-Control','no-store');res.json({uid:user.uid,guest:true});
 }
 async function cleanup(){const rows=await db.collection('guestSessions').get();for(const row of rows.docs)if(row.data().expiresMs<Date.now()){const ref=db.collection('guestSessions').doc(row.id);await db.runTransaction(tx=>tx.set(ref,null),ref);}}
 return {identity,start,cleanup};
}
module.exports={guestSessions};
