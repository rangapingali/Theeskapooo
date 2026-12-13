const express = require('express');
const path = require('node:path');
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { createStore, FieldValue, DATABASE_URL } = require('./realtime-store.cjs');
const { createDocumentStorage } = require('./document-storage.cjs');
const { idPattern } = require('./order-validation.cjs');
const { validSignature, assertCaptured } = require('./payment-security.cjs');
const { paymentConfiguration } = require('./payment-config.cjs');
const app = express();
app.disable('x-powered-by');
if (process.env.RENDER === 'true') app.set('trust proxy', 1);
const protection = require('./http-protection.cjs');
app.use(protection.securityHeaders);
app.use('/api', protection.sameOrigin, protection.rateLimit({ limit: 600 }));
const root = path.resolve(__dirname, '..');
const ordersEnabled = process.env.KITSW_ENABLE_ORDERS === 'true';
let storageReady = !ordersEnabled;
const merchantName = process.env.MERCHANT_NAME || 'THEESKAPOOO';
const keyId = process.env.RAZORPAY_KEY_ID;
const keySecret = process.env.RAZORPAY_KEY_SECRET;
const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
let paymentConfig = paymentConfiguration(process.env);
const paymentMode = paymentConfig.mode;
const paymentsEnabled = paymentConfig.enabled;
let db, bucket, adminAuth;
let backendConfigured = false;
if (ordersEnabled) {
  try {
  initializeApp({ credential: applicationDefault(), projectId: process.env.FIREBASE_PROJECT_ID || 'theeskapooooo-a04b4', storageBucket: process.env.FIREBASE_STORAGE_BUCKET || 'theeskapooooo-a04b4.firebasestorage.app' });
  db = createStore({ credential: applicationDefault(), databaseURL: process.env.FIREBASE_DATABASE_URL || DATABASE_URL }); bucket = createDocumentStorage(); adminAuth = getAuth();
  backendConfigured = true;
  } catch {
    console.error('Order backend configuration is incomplete. Check server Firebase credentials and private storage variables, then restart. Website remains available; orders are disabled.');
  }
}
const rootDb=db, rootBucket=bucket;
const shopScope=require('./shop-context.cjs');
const multiShop=require('./multi-shop.cjs').createMultiShop({db:rootDb,bucket:rootBucket,paymentConfig,env:process.env,createShopStore:shopId=>createStore({credential:applicationDefault(),databaseURL:process.env.FIREBASE_DATABASE_URL||DATABASE_URL,shopId})});
db=multiShop.db;bucket=multiShop.bucket;paymentConfig=multiShop.paymentConfig;
const guestSessions=require('./guest-sessions.cjs').guestSessions(rootDb);
function failure(status, message) { return Object.assign(new Error(message), { httpStatus: status }); }
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff'); res.set('X-Frame-Options', 'SAMEORIGIN');
  if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store');
  if (req.path === '/service-worker.js') res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
  next();
});
async function provider(route, body) {
  const response = await fetch('https://api.razorpay.com/v1/' + route, {
    method: body ? 'POST' : 'GET', headers: { Authorization: 'Basic ' + Buffer.from(keyId + ':' + keySecret).toString('base64'), 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20000)
  });
  const result = await response.json();
  if (!response.ok) throw failure(502, 'The payment provider could not complete this request. Please check order status before trying again.');
  return result;
}
const publicOrder=require('./public-order.cjs');
async function markPaid(ref, payment) {
  if (!/^pay_[a-zA-Z0-9]+$/.test(payment?.id||'')) throw failure(400,'Invalid payment identity.');
  await db.runTransaction(async tx => {
    const snapshot = await tx.get(ref); if (!snapshot.exists) throw failure(404, 'Order not found.');
    const order = snapshot.data();
    assertCaptured(payment, { ...order, quoteAmountPaise: order.lockedAmountPaise });
    if (order.lockedAmountPaise !== order.quoteAmountPaise) throw failure(409, 'Payment total changed. Reconciliation required.');
    if (order.paymentStatus === 'paid') {
      if (order.paymentId !== payment.id) throw failure(409, 'Another payment already settled this order. Contact the shop.');
      return;
    }
    const receiptRef = db.collection(paymentMode === 'test' ? 'testVerifiedPayments' : 'verifiedPayments').doc(payment.id);
    const receipt = await tx.get(receiptRef);
    if (receipt.exists && receipt.data().orderId !== ref.id) throw failure(409,'Payment already assigned to another order.');
    tx.set(receiptRef,{orderId:ref.id,amountPaise:payment.amount,verifiedMs:Date.now()});
    tx.update(ref, { paymentStatus: 'paid', paymentMethod:'razorpay', paymentVerification:'gateway_api', paymentReconciliationRequired:['cancelled','collected'].includes(order.status), paymentId: payment.id, paidAt: FieldValue.serverTimestamp(), paymentReceivedMs: Date.now(), checkoutState: 'paid' });
  });
}
// Raw bytes must be verified before parsing webhook JSON.
app.post('/api/payment-webhook', express.raw({ type: 'application/json', limit: '256kb' }), async (req, res) => {
  if (!backendConfigured) throw failure(503, 'Order backend unavailable. Retry webhook.');
  if (!paymentsEnabled || !['test','live'].includes(paymentMode)) throw failure(503, 'Gateway payments are not activated.');
  if (!Buffer.isBuffer(req.body) || !validSignature(req.body, req.get('x-razorpay-signature'), webhookSecret)) throw failure(401, 'Invalid webhook signature.');
  let event; try { event = JSON.parse(req.body.toString('utf8')); } catch { throw failure(400, 'Invalid webhook body.'); }
  if (event.event !== 'payment.captured') return res.json({ received: true });
  const entity = event.payload?.payment?.entity;
  if (!/^pay_[a-zA-Z0-9]+$/.test(entity?.id || '') || !/^order_[a-zA-Z0-9]+$/.test(entity?.order_id || '')) throw failure(400, 'Invalid payment event.');
  const mapping = await db.collection(paymentConfig.paymentCollection).doc(entity.order_id).get();
  // A callback may race with mapping persistence. Non-2xx asks the provider to retry.
  if (!mapping.exists) throw failure(503, 'Payment mapping pending. Retry webhook.');
  const payment = await provider('payments/' + entity.id);
  await markPaid(db.collection(paymentConfig.ordersCollection).doc(mapping.data().orderId), payment);
  res.json({ received: true });
});
app.use(express.json({ limit: '64kb' }));
app.use('/api', (req,res,next)=>multiShop.middleware(req,res,next));
app.post('/api/guest-session', protection.rateLimit({limit:60}), guestSessions.start);
const mobilePrint = require('./mobile-print.cjs')({ db, bucket, paymentConfig });
app.use('/api/mobile-print', (req,res,next)=>{
  if(!req.secure) throw failure(403,'HTTPS required.');
  if(!ordersEnabled || !backendConfigured || (req.path==='/redeem'&&!storageReady)) throw failure(503,'Order service unavailable.');
  next();
});
app.post('/api/mobile-print/pair', protection.rateLimit({limit:10}), mobilePrint.pair);
app.post('/api/mobile-print/next', protection.rateLimit({limit:60}), mobilePrint.next);
app.post('/api/mobile-print/manifest', mobilePrint.manifest);
app.post('/api/mobile-print/redeem', protection.uploadSlots(1), mobilePrint.redeem);
app.post('/api/mobile-print/result', mobilePrint.result);
require('./service-health.cjs').registerHealth(app, () => storageReady);
app.get('/api/config', (req, res) => res.json({ shop:multiShop.publicProfile(), ordersEnabled: ordersEnabled && storageReady && (!shopScope.external() || shopScope.current().profile.status==='active'), paymentsEnabled: paymentConfig.enabled && storageReady && (!shopScope.external() || shopScope.current().profile.status==='active'), serviceUnavailable: ordersEnabled && !storageReady, notificationSound: require('node:fs').existsSync(path.join(root, 'notification-voice.mp3')) ? '/notification-voice.mp3?v=voice-20261011' : null, paymentMode:paymentConfig.mode, merchantName:shopScope.current()?.profile?.name||merchantName, hours: shopScope.external() ? {normal:shopScope.current().profile.open+'-'+shopScope.current().profile.close,closedDays:shopScope.current().profile.closedDays||[],timezone:'Asia/Kolkata'} : { normal: '09:00-17:30', exam: '08:30-17:30', timezone: 'Asia/Kolkata' } }));
const counters = new Map();
setInterval(() => { const now = Date.now(); for (const [key, value] of counters) if (value.until < now) counters.delete(key); }, 60000).unref();
app.use('/api', async (req, res, next) => {
  if (!ordersEnabled) throw failure(503, 'Live orders are not activated. The app team must configure the server and document storage.');
  if (!backendConfigured) throw failure(503, 'The order backend needs configuration. Contact the app team.');
  const registryPath = require('./shop-access.cjs').registryPath(req.path);
  if (!storageReady && !registryPath && !require('./service-health.cjs').availableWithoutStorage(req.method, req.path)) throw failure(503, 'Document storage is reconnecting. Keep this page open and retry shortly.');
  const header = req.get('authorization') || '';
  let token;
  if(!header && shopScope.external()) token=await guestSessions.identity(req);
  else {
    if (!header.startsWith('Bearer ') || header.length > 8192) throw failure(401,'Please sign in again.');
    try {token=await adminAuth.verifyIdToken(header.slice(7),true);}catch{throw failure(401,'Your session is invalid or expired. Please sign in again.');}
  }
  require('./shop-access.cjs').authorizeIdentity(token,req.path);
  const now = Date.now(); const counter = counters.get(token.uid) || { count: 0, until: now + 60000 };
  if (counter.until < now) { counter.count = 0; counter.until = now + 60000; }
  counter.count++; counters.set(token.uid, counter);
  if (counter.count > 60) throw failure(429, 'Too many requests. Wait a minute and retry.');
  req.student = token; next();
});
require('./shop-registry.cjs').registerRegistry(app,{db:rootDb});
require('./admin-routes.cjs')(app, {db,paymentConfig,env:multiShop.env});
require('./manual-routes.cjs')(app, { db, bucket, paymentConfig, publicOrder, FieldValue, env: multiShop.env });
require('./payment-drafts.cjs')(app, { db, paymentConfig, publicOrder, env: multiShop.env });
app.use(['/api/operator/print-devices','/api/operator/orders/:id/mobile-print'],(req,res,next)=>{
  if(!req.secure) throw failure(403,'HTTPS required for device printing.');
  next();
});
app.get('/api/operator/print-devices',mobilePrint.devices);
app.post('/api/operator/print-devices/pairing',mobilePrint.pairing);
app.post('/api/operator/print-devices/:device/revoke',mobilePrint.revoke);
app.get('/api/operator/orders/:id/mobile-print/:index',mobilePrint.status);
app.post('/api/operator/orders/:id/mobile-print/:index/cancel',mobilePrint.cancel);
app.post('/api/operator/orders/:id/mobile-print/:index',mobilePrint.issue);
app.use('/api/uploads', protection.uploadSlots(2));
require('./upload-routes.cjs')(app, { db, bucket });
require('./shop-settings.cjs').registerShop(app, { db, isOperator: token => require('./manual-payments.cjs').isOperator(token, process.env.PRINT_OPERATOR_EMAILS) });
require('./trending-prints.cjs')(app, { db, isOperator: token => require('./manual-payments.cjs').isOperator(token, process.env.PRINT_OPERATOR_EMAILS) });
require('./order-routes.cjs')(app, { db, bucket, paymentConfig, publicOrder, FieldValue });

async function ownedOrder(req) {
  if (!idPattern.test(req.params.id)) throw failure(404, 'Order not found.');
  const ref = db.collection(paymentConfig.ordersCollection).doc(req.params.id); const snapshot = await ref.get();
  if (!snapshot.exists || snapshot.data().uid !== req.student.uid) throw failure(404, 'Order not found.');
  return { ref, order: snapshot.data() };
}
app.post('/api/orders/:id/checkout', async (req, res) => {
  if(shopScope.external())throw failure(503,'This shop uses its own UPI or counter payment. Gateway onboarding is pending.');
  if (!paymentsEnabled || !['test','live'].includes(paymentMode)) throw failure(503, 'Use the configured manual-payment flow or pay at collection.');
  const { ref } = await ownedOrder(req);
  let stored;
  await db.runTransaction(async tx => {
    const snapshot = await tx.get(ref); const order = snapshot.data();
    if (order.offlineNumber) throw failure(409, 'Pay for this offline order at the counter.');
    if (order.paymentStatus === 'paid') throw failure(409, 'This order is already paid. Refresh your orders.');
    if (['cancelled','collected'].includes(order.status)) throw failure(409, 'This order is no longer payable online.');
    if (!Number.isInteger(order.quoteAmountPaise) || order.quoteAmountPaise <= 0 || order.quoteAmountPaise > 5000000 || order.reviewStatus !== 'approved') throw failure(409, 'The shop must review the documents and confirm your quote first.');
    if (order.providerOrderId) { stored = { ...order }; return; }
    if (order.checkoutState === 'creating') throw failure(409, 'Checkout is being prepared or needs reconciliation. Refresh your orders; do not start another payment.');
    tx.update(ref, { checkoutState: 'creating', lockedAmountPaise: order.quoteAmountPaise });
    stored = { ...order, lockedAmountPaise: order.quoteAmountPaise };
  });
  if (!stored.providerOrderId) {
    // Never retry provider creation automatically after an ambiguous timeout.
    // The stable receipt lets the operator reconcile a creating checkout.
    const created = await provider('orders', { amount: stored.lockedAmountPaise, currency: 'INR', receipt: req.params.id, partial_payment: false });
    if (!/^order_[a-zA-Z0-9]+$/.test(created.id || '') || created.amount !== stored.lockedAmountPaise || created.currency !== 'INR') throw failure(502, 'Unexpected payment-provider order response.');
    stored.providerOrderId = created.id;
    const batch = db.batch();
    batch.update(ref, { providerOrderId: created.id, checkoutState: 'created' });
    batch.create(db.collection(paymentConfig.paymentCollection).doc(created.id), { orderId: req.params.id });
    await batch.commit();
  }
  if (stored.quoteAmountPaise !== stored.lockedAmountPaise) throw failure(409, 'The quote changed after checkout creation. Contact the shop before paying.');
  res.json({ keyId, providerOrderId: stored.providerOrderId, amount: stored.lockedAmountPaise, merchantName, paymentMode });
});
app.post('/api/orders/:id/verify-payment', async (req, res) => {
  if(shopScope.external())throw failure(503,'Gateway verification is not configured for this shop.');
  if (!paymentsEnabled || !['test','live'].includes(paymentMode)) throw failure(503, 'Gateway payments are not activated.');
  const { ref, order } = await ownedOrder(req);
  const body = req.body;
  if (!/^pay_[a-zA-Z0-9]+$/.test(body.razorpay_payment_id || '') || body.razorpay_order_id !== order.providerOrderId || !validSignature(`${order.providerOrderId}|${body.razorpay_payment_id}`, body.razorpay_signature, keySecret)) throw failure(400, 'Payment signature could not be verified.');
  const payment = await provider('payments/' + body.razorpay_payment_id);
  if (payment.order_id !== order.providerOrderId || payment.amount !== order.lockedAmountPaise || payment.currency !== 'INR') throw failure(400, 'Payment details do not match this order.');
  if (payment.status !== 'captured') return res.json({ status: 'pending', message: 'Payment is awaiting capture. Refresh orders; do not pay again yet.' });
  await markPaid(ref, payment); res.json({ status: 'paid' });
});
// Only these public assets are served. Never expose .env, backend code or credentials.
const publicFiles = require('./public-files.cjs');
app.get('/vendor/pdfjs/LICENSE', (req,res) => res.sendFile(path.join(root,'node_modules/pdfjs-dist/LICENSE')));
app.use('/vendor/pdfjs', express.static(path.join(root,'node_modules/pdfjs-dist/build'), { index:false }));
for (const dir of ['cmaps','standard_fonts','wasm','iccs']) app.use('/vendor/pdfjs/' + dir, express.static(path.join(root,'node_modules/pdfjs-dist',dir), { index:false }));
app.get('/vendor/pdf-lib.min.js', (req, res) => res.sendFile(path.join(root, 'node_modules/pdf-lib/dist/pdf-lib.min.js')));
app.get('/', (req, res) => res.sendFile(path.join(root, 'index.html')));
for (const file of publicFiles) app.get('/' + file, (req, res) => res.sendFile(path.join(root, file)));
app.use((req, res) => res.status(404).json({ error: 'Not found.' }));
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  // Do not log tokens, payment credentials, document names or request bodies.
  const status = error.httpStatus || (error.type === 'entity.too.large' ? 413 : error.type === 'entity.parse.failed' ? 400 : 500);
  if (status === 500) console.error('Request failed:', typeof error.code === 'string' ? error.code : 'server-error');
  res.status(status).json({ error: error.httpStatus ? error.message : status === 413 ? 'This request is too large. Reduce the document size and try again.' : status === 400 ? 'Invalid request JSON.' : 'The service is temporarily unavailable. Retry shortly; check saved orders before repeating a payment.' });
});
if (require.main === module) {
  const listen = require('./listen-options.cjs').listenOptions();
  const server = app.listen(listen, () => console.log('THEESKAPOOO listening on ' + listen.host + ':' + server.address().port)).on('error', error => {
    console.error(error.code === 'EADDRINUSE' ? 'This port already has a server.' : 'Server could not listen.');
    process.exit(error.code === 'EADDRINUSE' ? 78 : 1);
  });
  if (ordersEnabled && backendConfigured) {
    let maintenanceStarted = false;
    const connectStorage = require('./service-health.cjs').readinessProbe({
      check: () => bucket.check(),
      changed: ready => {
        storageReady = ready;
        if (ready && !maintenanceStarted) {
          maintenanceStarted = true;
          const schedule=(task,interval,label)=>{
            let busy=false;
            const run=async()=>{if(busy)return;busy=true;try{await task();}catch{console.error(label+' pending; will retry.');}finally{busy=false;}};
            void run();const timer=setInterval(run,interval);timer.unref();server.on('close',()=>clearInterval(timer));
          };
          schedule(async()=>{
            await multiShop.maintenance((shopDb,shopBucket)=>require('./document-cleanup.cjs').cleanupDocuments({db:shopDb,bucket:shopBucket}));
            await guestSessions.cleanup();
          },15*60000,'Document cleanup');
          schedule(()=>multiShop.maintenance(async shopDb=>{
            for(const collection of ['orders','testOrders'])await require('./offline-numbers.cjs').expireOfflineOrders(shopDb,collection);
          }),60000,'Offline expiry check');
        }
      },
      failed: error => console.error('Document storage unavailable. ' + require('./service-health.cjs').storageDiagnostic(error) + ' Orders remain disabled; retrying in 30 seconds.')
    });
    connectStorage(); const monitor = setInterval(connectStorage, 30000); monitor.unref();
    server.on('close', () => clearInterval(monitor));
  }
}
module.exports = app;
