const {shopId,fail}=require('./shop-context.cjs');
const {isAdmin}=require('./access-roles.cjs');
const QRCode=require('qrcode');
function validate(body) {
 const text=(key,min,max)=>{const v=body?.[key];if(typeof v!=='string'||v.trim().length<min||v.trim().length>max||/[\u0000-\u001f]/.test(v))throw fail(400,'Check '+key+'.');return v.trim();};
 const id=shopId(text('id',3,40));if(['kitsw','campus','admin','api','staff','shops'].includes(id))throw fail(400,'Choose another shop link name.');
 const phone=text('phone',10,14).replace(/[ +]/g,'');if(!/^(91)?[6-9][0-9]{9}$/.test(phone))throw fail(400,'Enter an Indian mobile number.');
 const pincode=text('pincode',6,6);if(!/^[1-9][0-9]{5}$/.test(pincode))throw fail(400,'Enter a six-digit PIN code.');
 const open=text('open',5,5),close=text('close',5,5);if(![open,close].every(v=>/^([01]\d|2[0-3]):[0-5]\d$/.test(v))||open>=close||minutes(close)-minutes(open)<120)throw fail(400,'Choose same-day opening hours at least two hours apart.');
 const closedDays=body.closedDays||[];if(!Array.isArray(closedDays)||closedDays.length>6||closedDays.some(v=>!Number.isInteger(v)||v<0||v>6)||new Set(closedDays).size!==closedDays.length)throw fail(400,'Choose valid weekly closing days.');
 const rates={};for(const key of ['bw','colour','priority']){const v=Number(body.rates?.[key]);if(!Number.isFinite(v)||v<(key==='priority'?0:1)||v>1000||Math.abs(Math.round(v*100)-v*100)>1e-8)throw fail(400,'Enter valid print prices with up to two decimals.');rates[key]=v;}
 const upiId=text('upiId',5,320);if(!/^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9.-]{2,64}$/.test(upiId))throw fail(400,'Check the UPI ID.');
 if(body.termsAccepted!==true)throw fail(400,'Confirm that you are authorised to operate this shop.');
 return {id,name:text('name',2,80),ownerName:text('ownerName',2,80),phone,address:text('address',8,240),city:text('city',2,80),state:text('state',2,80),pincode,open,close,closedDays,rates,upiId,payeeName:text('payeeName',2,100),termsAccepted:true};
}
function minutes(t){const [h,m]=t.split(':').map(Number);return h*60+m;}
function publicProfile(p){return {id:p.id,name:p.name,address:p.address,city:p.city,state:p.state,pincode:p.pincode,phone:p.phone,open:p.open,close:p.close,closedDays:p.closedDays||[],rates:p.rates,status:p.status,version:p.version||1};}
function ownerView(p) {
 const basic={id:p.id,name:p.name,status:p.status};
 if(p.status!=='rejected')return basic;
 return {...publicProfile(p),ownerName:p.ownerName,upiId:p.upiId,payeeName:p.payeeName,reviewNote:p.reviewNote||''};
}
function requireOwnerAccount(token,env) {
 if(!token?.email_verified||!token.uid||!token.email||token.guest||require('./access-roles.cjs').isStaff(token,env)||/@kitsw\.ac\.in$/i.test(token.email))
  throw fail(403,'Use a separate verified shop email. Log out of your campus or admin account first.');
}
function checkRecipient(tx,shop,env){
 const id=shop.upiId.trim().toLowerCase();
 const conflict=tx.list('shops').some(other=>other.id!==shop.id&&['active','suspended'].includes(other.status)&&other.upiId?.trim().toLowerCase()===id);
 if(conflict||id===env.MERCHANT_UPI_REFERENCE?.trim().toLowerCase())throw fail(409,'This UPI ID is assigned to another shop. Request a different recipient before approval.');
}
function registerRegistry(app,{db,env=process.env}) {
 app.get('/api/my-shops',async(req,res)=>{
  requireOwnerAccount(req.student,env);
  const rows=await db.collection('shops').where('ownerUid','==',req.student.uid).get();
  res.json({shops:rows.docs.map(d=>d.data()).filter(p=>p.ownerEmail?.toLowerCase()===req.student.email.toLowerCase()).map(ownerView)});
 });
 app.post('/api/shop-applications',async(req,res)=>{
  requireOwnerAccount(req.student,env);
  const p=validate(req.body),ref=db.collection('shops').doc(p.id);
  await db.runTransaction(async tx=>{
   const old=(await tx.get(ref)).data();
   if(old&&(old.ownerUid!==req.student.uid||old.ownerEmail?.toLowerCase()!==req.student.email.toLowerCase()))throw fail(409,'This shop link is already registered. Choose another.');
   if(old&&old.status!=='rejected')throw fail(409,'This shop has already been submitted. Check its approval status.');
   if(tx.list('shops').some(s=>s.id!==p.id&&(s.ownerUid===req.student.uid||s.ownerEmail?.toLowerCase()===req.student.email.toLowerCase())))throw fail(409,'Use a separate verified email for each shop.');
   const updated={...p,ownerUid:req.student.uid,ownerEmail:req.student.email,status:'pending',createdMs:old?.createdMs||Date.now(),updatedMs:Date.now(),version:Math.max(old?.version||0,old?.revisionSerial||0,old?.pendingRevision?.version||0)+1};
   tx.set(ref,updated);
  });res.status(201).json({message:'Application saved for administrator review.'});
 });
 app.get('/api/shop-qr/:id',async(req,res)=>{
  const id=shopId(req.params.id);
  if(id==='kitsw'){
   if(!require('./access-roles.cjs').isStaff(req.student,env))throw fail(403,'KITSW counter access required.');
  }else{
   requireOwnerAccount(req.student,env);
   const p=(await db.collection('shops').doc(id).get()).data();
   if(!p||p.id!==id||p.ownerUid!==req.student.uid||p.ownerEmail?.toLowerCase()!==req.student.email.toLowerCase())throw fail(404,'Shop not found.');
   if(p.status!=='active')throw fail(409,'The QR code is available after approval.');
  }
  // Use the configured deployment origin when available.
  const origin=env.PUBLIC_APP_URL;
  let base=origin;
  if(!base){const host=req.get('host');if(!/^[a-zA-Z0-9.:-]+$/.test(host||''))throw fail(400,'Invalid website address.');base=req.protocol+'://'+host;}
  const link=new URL(id==='kitsw'?'/':'/dashboard.html?shop='+id,base).href;
  res.json({link,qr:await QRCode.toDataURL(link,{width:600,margin:3})});
 });
 app.get('/api/admin/shops',async(req,res)=>{
  if(!isAdmin(req.student,env))throw fail(403,'Administrator access required.');
  const rows=await db.collection('shops').get();res.json({shops:rows.docs.map(d=>d.data())});
 });
 app.post('/api/admin/shops/:id/review',async(req,res)=>{
  if(!isAdmin(req.student,env))throw fail(403,'Administrator access required.');
  const id=shopId(req.params.id),decision=req.body.decision;
  if(!['approve','reject','suspend','reactivate'].includes(decision))throw fail(400,'Choose a review decision.');
  const reason=String(req.body.reason||'').trim();if(reason.length>500||(['reject','suspend'].includes(decision)&&reason.length<5))throw fail(400,'Give a short reason for this decision.');
  await db.runTransaction(async tx=>{
   const ref=db.collection('shops').doc(id),p=(await tx.get(ref)).data();if(!p||p.id!==id)throw fail(404,'Shop not found.');
   if(req.body.version!==p.version||req.body.revisionVersion!==(p.pendingRevision?.version||null))throw fail(409,'Shop details changed. Refresh before reviewing.');
   let updated;
   if(decision==='approve') {if(p.status==='suspended')throw fail(409,'Reactivate the shop before approving revised details.');if(p.status!=='pending'&&!p.pendingRevision)throw fail(409,'No pending application.');updated={...(p.pendingRevision||p),status:'active',pendingRevision:null,reviewNote:reason};}
   if(decision==='reject') {if(p.status!=='pending'&&!p.pendingRevision)throw fail(409,'No pending application.');updated=p.pendingRevision?{...p,pendingRevision:null,reviewNote:reason}:{...p,status:'rejected',reviewNote:reason};}
   if(decision==='suspend') {if(p.status!=='active')throw fail(409,'Only active shops can be suspended.');updated={...p,status:'suspended',reviewNote:reason};}
   if(decision==='reactivate') {if(p.status!=='suspended')throw fail(409,'This shop is not suspended.');updated={...p,status:'active',reviewNote:reason};}
   if(decision==='approve'||decision==='reactivate')checkRecipient(tx,updated,env);
   tx.set(ref,{...updated,reviewedBy:req.student.uid,reviewedMs:Date.now(),version:Math.max(p.version,updated.version||0)+1});
   tx.create(db.collection('adminAudit').doc(),{action:'shop_'+decision,shopId:id,actorUid:req.student.uid,atMs:Date.now(),reason});
  });res.json({ok:true});
 });
}
module.exports={registerRegistry,validate,publicProfile,minutes};
