const scope=require('./shop-context.cjs');
const {publicProfile}=require('./shop-registry.cjs');
function createMultiShop({db,bucket,paymentConfig,env,createShopStore}) {
 const stores=new Map();
 function dependencies(profile) {
  if(!stores.has(profile.id)){if(stores.size>=200)stores.delete(stores.keys().next().value);stores.set(profile.id,createShopStore(profile.id));}
  const localEnv={...env,PAYMENT_MODE:'self_declared',MERCHANT_NAME:profile.name,MERCHANT_UPI_REFERENCE:profile.upiId,MERCHANT_UPI_ACCOUNT_NAME:profile.payeeName};
  return {profile,db:stores.get(profile.id),bucket:scope.scopedStorage(bucket,profile.id),env:localEnv,paymentConfig:require('./payment-config.cjs').paymentConfiguration(localEnv)};
 }
 async function middleware(req,res,next) {
  const path=(req.baseUrl||'')+req.path;
  const header=req.get('x-shop-id'),query=req.query.shop;
  if(header&&query&&header!==query)throw scope.fail(400,'Conflicting shop selection.');
  const id=scope.shopId(header??query);
  if(id==='kitsw')return next();
  if(!db)throw scope.fail(503,'Shop registration service is reconnecting.');
  const profile=(await db.collection('shops').doc(id).get()).data();
  if(!profile||profile.id!==id||!['active','suspended'].includes(profile.status))throw scope.fail(404,'This shop is not available yet. Ask the owner for an approved shop link.');
  if(/^\/api\/(mobile-print|operator\/orders\/[^/]+\/mobile-print)/.test(path))throw scope.fail(409,'Use the shop printer app for this shop. Direct printer automation is not configured.');
  if(profile.status!=='active'&&req.method==='POST'&&/^\/api\/(uploads|payment-drafts|orders$|trending-prints)/.test(path))throw scope.fail(403,'This shop is paused by the administrator. Existing orders remain available.');
  if(profile.status!=='active'&&req.method==='POST'&&/^\/api\/orders\/[^/]+\/(manual-instructions|manual-payment|declare-payment|checkout|verify-payment)$/.test(path))throw scope.fail(403,'Online payments are paused for this shop. Contact the shop about an existing order.');
  return scope.run(dependencies(profile),next);
 }
 return {
  middleware,db:scope.proxy(db,'db'),bucket:scope.proxy(bucket,'bucket'),env:scope.proxy(env,'env'),paymentConfig:scope.proxy(paymentConfig,'paymentConfig'),
  publicProfile:()=>scope.external()?publicProfile(scope.current().profile):null,
  async maintenance(task) {
   let failed=false;
   try{await task(db,bucket);}catch{failed=true;}
   const rows=await db.collection('shops').get();
   for(const row of rows.docs){const p=row.data();if(!['active','suspended'].includes(p.status))continue;try{await scope.run(dependencies(p),()=>task(scope.current().db,scope.current().bucket));}catch{failed=true;}}
   if(failed)throw Error('Shop maintenance pending.');
  }
 };
}
module.exports={createMultiShop};
