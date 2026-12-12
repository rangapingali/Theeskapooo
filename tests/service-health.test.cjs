const {test} = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const {registerHealth, storageDiagnostic} = require('../server/service-health.cjs');
test('storage outage does not fail website liveness; readiness recovers separately', async () => {
  const app=express(); let ready=false; registerHealth(app,()=>ready);
  const server=app.listen(0,'127.0.0.1'); await new Promise(r=>server.once('listening',r));
  const base='http://127.0.0.1:'+server.address().port;
  try {
    assert.equal((await fetch(base+'/healthz')).status,200);
    assert.equal((await fetch(base+'/readyz')).status,503);
    ready=true;
    assert.equal((await fetch(base+'/readyz')).status,200);
  } finally {await new Promise(r=>server.close(r));}
});
test('storage diagnostics never print arbitrary provider messages or secret codes',()=>{
  for(const code of ['401','403','404','400','unsafe-bucket-settings','SECRET'])
    assert.doesNotMatch(storageDiagnostic({code,message:'SECRET'}),/SECRET/);
});

test('periodic readiness detects an outage after startup and recovers without overlapping checks',async()=>{
  const {readinessProbe}=require('../server/service-health.cjs');
  let release, checks=0;
  const changes=[],failures=[];
  const probe=readinessProbe({check:()=>{checks++;return new Promise((resolve,reject)=>{release={resolve,reject};});},changed:value=>changes.push(value),failed:error=>failures.push(error)});
  const first=probe();await probe();assert.equal(checks,1);
  release.resolve();await first;assert.deepEqual(changes,[true]);
  const second=probe();release.reject(Error('network unavailable'));await second;
  assert.deepEqual(changes,[true,false]);assert.equal(failures.length,1);
  const third=probe();release.resolve();await third;assert.deepEqual(changes,[true,false,true]);
});

test('storage outage allows saved-order tracking and handover, but blocks new checkout and file access',()=>{
  const allowed=require('../server/service-health.cjs').availableWithoutStorage;
  for(const path of ['/orders','/operator/orders','/me','/admin/overview']) assert.equal(allowed('GET',path),true);
  assert.equal(allowed('POST','/operator/orders/11111111-1111-4111-8111-111111111111/status'),true);
  for(const path of ['/orders','/payment-drafts','/uploads/id/file','/orders/id/checkout']) assert.equal(allowed('POST',path),false);
  assert.equal(allowed('GET','/operator/orders/id/files/0'),false);
});
