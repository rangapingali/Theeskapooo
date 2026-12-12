const { applicationDefault } = require('firebase-admin/app');
const { createStore, DATABASE_URL } = require('./realtime-store.cjs');
const { createDocumentStorage } = require('./document-storage.cjs');
const { cleanupDocuments } = require('./document-cleanup.cjs');
(async () => {
  const options={credential:applicationDefault(),databaseURL:process.env.FIREBASE_DATABASE_URL||DATABASE_URL};
  const db=createStore(options),bucket=createDocumentStorage();
  const multi=require('./multi-shop.cjs').createMultiShop({db,bucket,env:process.env,createShopStore:shopId=>createStore({...options,shopId})});
  await multi.maintenance((shopDb,shopBucket)=>cleanupDocuments({db:shopDb,bucket:shopBucket}));
  await require('./guest-sessions.cjs').guestSessions(db).cleanup();
  console.log('Document retention cleanup completed.');
})().catch(() => { console.error('Cleanup failed; verify credentials and retry.'); process.exitCode = 1; });
