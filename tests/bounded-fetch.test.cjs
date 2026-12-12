const {test}=require('node:test');
const assert=require('node:assert/strict');
const {boundedFetch}=require('../server/bounded-fetch.cjs');
test('storage fetch adds a deadline and preserves caller cancellation',async()=>{
  const original=global.fetch;
  let seen;
  global.fetch=async(url,options)=>{seen=options;return {ok:true};};
  try {
    const controller=new AbortController();
    assert.equal((await boundedFetch('https://example.test',{signal:controller.signal,method:'POST',body:'data'})).ok,true);
    assert.equal(seen.body,'data');assert.equal(seen.signal.aborted,false);
    controller.abort();assert.equal(seen.signal.aborted,true);
    await boundedFetch('https://example.test');assert.ok(seen.signal instanceof AbortSignal);
  } finally {global.fetch=original;}
});
