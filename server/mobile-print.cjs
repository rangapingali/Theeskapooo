const crypto = require('node:crypto');
const core = require('../print-core.js');
const scope = require('./shop-context.cjs');
const {fail} = scope;
const random = n => crypto.randomBytes(n).toString('hex');
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const shop = () => scope.current()?.profile?.id || 'kitsw';
const hex = value => typeof value==='string' && /^[a-f0-9]{64}$/.test(value);
const large = s => s.copies>=20 || s.printedSides>=100;
function eligible(order,index,mode) {
  require('./payment-security.cjs').requireVerifiedPrintPayment(order,mode);
  if (!order || (order.shopId && order.shopId!==shop()) || order.documentsDeleted || !['accepted','printing'].includes(order.status) || !['paid','declared_paid'].includes(order.paymentStatus)) throw fail(409,'An active paid order is required.');
  const file=order.files?.[index],s=file?.settings;
  if (!s || core.shopFileError(file,s)) throw fail(409,'This file needs manual printing.');
  const estimate=core.estimate(s,{image:core.isImageFile(file.name)});
  if(!scope.external() && s.colour==='colour' && s.sides==='double')throw fail(409,'Canon colour duplex requires manual paper turning. Use manual printing options.');
  if (s.pages>1000 || estimate.printedSides>2000 || s.copies>100) throw fail(409,'Use manual printing for this large file.');
  return {file,printedSides:estimate.printedSides,large:large({...s,...estimate})};
}
function target(settings,printer) {
  if(printer==='system')return printer;
  if (scope.external() || !['kyocera-new','kyocera-old','canon'].includes(printer) || (settings.colour==='colour')!==(printer==='canon')) throw fail(400,'Choose a Kyocera for B&W or Canon for colour.');
  return printer;
}
function fingerprint(file){
  return hash(JSON.stringify([file.path,file.generation,file.sha256,file.size,file.name,Object.entries(file.settings).sort()]));
}
module.exports=function mobilePrint({db,bucket,paymentConfig,env=process.env}) {
  function enabled(){
    if(!db||!bucket)throw fail(503,'Order storage is unavailable.');
    if(scope.external()&&scope.current().profile.status!=='active')throw fail(403,'Shop paused.');
  }
  function operator(req){
    if(!req.student?.uid||!require('./manual-payments.cjs').isOperator(req.student,env.PRINT_OPERATOR_EMAILS))throw fail(403,'Operator access required.');
    return req.student.uid;
  }
  function refs(id,index) {
    if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id)||!['number','string'].includes(typeof index)||!/^[0-9]$/.test(String(index)))throw fail(400,'Invalid print target.');
    const prefix=paymentConfig.ordersCollection==='testOrders'?'test-':'';
    return {order:db.collection(paymentConfig.ordersCollection).doc(id),job:db.collection('mobilePrintJobs').doc(prefix+id+'-'+index)};
  }
  function deviceRef(device){
    if(!hex(device))throw fail(403,'Choose a paired device.');
    return db.collection('printDevices').doc(device);
  }
  function requireDevice(row,actor){
    if(!row||row.shop!==shop()||row.actor!==actor||row.revoked)throw fail(403,'Device unavailable. Check its shop and pairing.');
    if(scope.external()&&scope.current().profile.ownerUid!==actor)throw fail(403,'This shop’s owner has changed. Pair again.');
    return row;
  }
  function deviceId(req){
    const secret=req.get('x-print-device');
    if(!hex(secret))throw fail(403,'Check device pairing.');
    return hash(secret);
  }
  async function authorized(req,tx,state='issued'){
    enabled();
    const {id,index}=req.body||{},r=refs(id,index);
    const get=ref=>tx?tx.get(ref):ref.get();
    const job=(await get(r.job)).data(),ticket=(req.get('authorization')||'').match(/^Bearer ([a-f0-9]{64})$/)?.[1];
    if(!job||job.state!==state||job.expires<=Date.now()||!ticket||job.hash!==hash(ticket)||job.shop!==shop()||job.collection!==paymentConfig.ordersCollection)
      throw fail(409,'Print request expired or already used. Check the printer before retrying.');
    if(job.device!==deviceId(req))throw fail(403,'Wrong device.');
    requireDevice((await get(deviceRef(job.device))).data(),job.actor);
    if(state==='claimed')return r;
    const order=(await get(r.order)).data(),info=eligible(order,index,paymentConfig.mode);
    if(job.fileHash!==fingerprint(info.file)||job.actor===order.uid)throw fail(409,'Order changed. Review it again.');
    return {...r,...info,record:job};
  }
  return {
    async pairing(req,res){
      const actor=operator(req); enabled();
      const label=String(req.body?.label||'').trim(),code=random(10);
      if(!/^[\p{L}\p{N} ._-]{1,40}$/u.test(label))throw fail(400,'Enter a short device name.');
      const expires=Date.now()+180000;
      await db.runTransaction(async tx=>tx.set(db.collection('printPairings').doc(hash(actor)),{actor,shop:shop(),label,expires,hash:hash(code)}));
      res.json({code,shop:shop(),expires});
    },
    async pair(req,res){
      enabled();
      const code=req.get('authorization')?.match(/^Bearer ([a-f0-9]{20})$/)?.[1],platform=req.body?.platform;
      if(!code||!['windows','android'].includes(platform))throw fail(403,'Invalid pairing.');
      const secret=random(32),device=hash(secret);
      await db.runTransaction(async tx=>{
        const row=tx.list('printPairings').find(p=>p.shop===shop()&&p.expires>Date.now()&&p.hash===hash(code));
        if(!row)throw fail(403,'Pairing code expired or already used.');
        if(scope.external()&&row.actor!==scope.current().profile.ownerUid)throw fail(403,'Request a new code from the current shop owner.');
        if(tx.list('printDevices').filter(d=>!d.revoked&&d.actor===row.actor).length>=20)throw fail(409,'Revoke an unused device first.');
        tx.set(db.collection('printPairings').doc(hash(row.actor)),null);
        tx.set(deviceRef(device),{actor:row.actor,shop:shop(),label:row.label,platform,device,createdMs:Date.now()});
      });
      res.json({device,secret});
    },
    async devices(req,res){
      const actor=operator(req),rows=await db.collection('printDevices').get();
      const devices=rows.docs.map(d=>d.data()).filter(d=>d.shop===shop()&&d.actor===actor&&!d.revoked)
        .map(({device,label,platform})=>({device,label,platform}));
      res.json({devices});
    },
    async revoke(req,res){
      const actor=operator(req),ref=deviceRef(req.params.device);
      await db.runTransaction(async tx=>{
        requireDevice((await tx.get(ref)).data(),actor);
        tx.set(ref,null);
      });
      res.json({ok:true});
    },
    async issue(req,res){
      const actor=operator(req);enabled();
      const {id,index}=req.params,r=refs(id,index),value=random(32);
      const {device,printer,studentPresent,largeConfirmed,automatic}=req.body||{};
      const platform=await db.runTransaction(async tx=>{
        const order=(await tx.get(r.order)).data(),previous=(await tx.get(r.job)).data(),info=eligible(order,index,paymentConfig.mode);
        if(order.uid===actor)throw fail(403,'Another operator must print your order.');
        if(order.paymentPreference==='offline'&&studentPresent!==true)throw fail(409,'Confirm the student is present.');
        if(info.large&&largeConfirmed!==true)throw fail(409,'Confirm this large print job.');
        const route=target(info.file.settings,printer);
        const row=requireDevice((await tx.get(deviceRef(device))).data(),actor);
        if(previous&&previous.state!=='cancelled'&&(previous.state!=='issued'||previous.expires>Date.now()))throw fail(409,'A print request already exists. Check its status before any manual reprint.');
        if(row.platform==='windows'&&tx.list('mobilePrintJobs').some(j=>j.device===device&&j.state==='issued'&&j.expires>Date.now()))throw fail(409,'Finish or cancel the pending job on this PC first.');
        const expires=Date.now()+180000;
        if(row.platform==='windows')tx.update(deviceRef(device),{pending:{id,index:Number(index),expires}});
        tx.set(r.job,{id,index:Number(index),device,shop:shop(),collection:paymentConfig.ordersCollection,fileHash:fingerprint(info.file),hash:hash(value),state:'issued',printer:route,actor,expires,createdMs:Date.now(),automatic:automatic===true&&route==='system'});
        return row.platform;
      });
      res.json({id,index:Number(index),device,shop:shop(),platform,...(platform==='android'?{ticket:value}:{})});
    },
    // Idle PCs read only their device record. Recheck the assignment atomically before dispatch.
    async next(req,res){
      enabled();
      const device=deviceId(req),ref=deviceRef(device),ticket=random(32);
      const current=(await ref.get()).data();
      if(current?.platform!=='windows')throw fail(403,'Use a paired Windows device.');
      requireDevice(current,current.actor);
      if(!current.pending||current.pending.expires<=Date.now())return res.json({job:null});
      const job=await db.runTransaction(async tx=>{
        const row=(await tx.get(ref)).data();
        if(row?.platform!=='windows')throw fail(403,'Use a paired Windows device.');
        requireDevice(row,row.actor);
        if(!row.pending)return null;
        const {id,index}=row.pending,r=refs(id,index);
        const match=(await tx.get(r.job)).data();
        if(!match||match.device!==device||match.shop!==shop()||match.actor!==row.actor||match.collection!==paymentConfig.ordersCollection||match.state!=='issued'||match.expires<=Date.now()||match.dispatched)return null;
        tx.update(r.job,{hash:hash(ticket),dispatched:true});
        tx.update(ref,{pending:null});
        return {id,index,ticket};
      });
      res.json({job});
    },
    async status(req,res){
      operator(req);
      const job=(await refs(req.params.id,req.params.index).job.get()).data();
      res.json({state:!job||job.shop!==shop()?'none':job.state==='issued'&&job.expires<=Date.now()?'expired':
        job.state==='claimed'&&job.expires<=Date.now()?'uncertain':job.state});
    },
    async cancel(req,res){
      const actor=operator(req),r=refs(req.params.id,req.params.index);
      await db.runTransaction(async tx=>{
        const job=(await tx.get(r.job)).data();
        if(!job||job.shop!==shop()||job.actor!==actor||job.state!=='issued')throw fail(409,'Cannot withdraw. Check the device print queue.');
        const ref=deviceRef(job.device),row=(await tx.get(ref)).data();
        if(row?.pending?.id===job.id&&row.pending.index===job.index)tx.update(ref,{pending:null});
        tx.update(r.job,{state:'cancelled',expires:0});
      });
      res.json({state:'cancelled'});
    },
    async manifest(req,res){
      const {record,file,large,printedSides}=await authorized(req),s=file.settings;
      res.json({automatic:record.automatic===true,printer:record.printer,settings:{size:'A4',colour:s.colour,sides:s.sides,orientation:s.orientation,duplexEdge:s.duplexEdge||'left-right'},printedSides,large});
    },
    async redeem(req,res){
      const {file}=await authorized(req);
      const chunks=[];let length=0;
      for await(const chunk of bucket.file(file.path,{generation:file.generation}).createReadStream()){
        length+=chunk.length;if(length>25*1024*1024)throw fail(413,'File too large.');chunks.push(chunk);
      }
      if(length!==file.size)throw fail(409,'Document size changed.');
      const input=Buffer.concat(chunks);
      if(file.sha256&&hash(input)!==file.sha256)throw fail(409,"Document integrity check failed.");
      const pdf=await require('./shop-print-pdf.cjs').prepare(input,file.name,file.settings);
      if(pdf.length>50*1024*1024)throw fail(413,'Prepared PDF exceeds the device limit.');
      const pages=(await require('pdf-lib').PDFDocument.load(pdf)).getPageCount();
      if(!pages||pages>2000)throw fail(413,'Too many pages including duplex spacers.');
      const digest=crypto.createHash('sha256').update(pdf).digest('base64');
      // Recheck revocation, payment and order version after expensive conversion.
      await db.runTransaction(async tx=>{
        const r=await authorized(req,tx);
        tx.update(r.job,{state:'claimed',claimedMs:Date.now(),expires:Date.now()+300000});
      });
      res.set('Cache-Control','private, no-store, no-transform').set('X-PDF-Bytes',String(pdf.length)).set('X-PDF-SHA256',digest).type('application/pdf').send(pdf);
    },
    async result(req,res){
      if(!['submitted','uncertain','handoff'].includes(req.body?.state))throw fail(400,'Invalid print result.');
      await db.runTransaction(async tx=>{
        const r=await authorized(req,tx,'claimed');
        tx.update(r.job,{state:req.body.state,reportedMs:Date.now()});
      });
      res.json({ok:true});
    }
  };
};
module.exports.target=target;
