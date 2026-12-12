const HOUR = 3600000, IST = 5.5 * HOUR;
function firstSlot(now) {
  const local = new Date(now + IST);
  let hour = local.getUTCHours();
  if (hour >= 17) { local.setUTCDate(local.getUTCDate() + 1); hour = 9; }
  return { date: local.toISOString().slice(0, 10), slot: Math.max(9, hour) - 8 };
}
function nextSlot({ date, slot }) {
  if (slot < 8) return { date, slot: slot + 1 };
  return { date: new Date(Date.parse(date + 'T00:00:00Z') + 24 * HOUR).toISOString().slice(0, 10), slot: 1 };
}
async function allocateSlot(tx, db, now, collection = 'orders') {
  const profile=require('./shop-context.cjs').current()?.profile;
  if(profile&&profile.id!=='kitsw')return allocateShopSlot(tx,db,now,collection,profile);
  let candidate = firstSlot(now);
  for (let i = 0; i < 8 * 31; i++) {
    const ref = db.collection(collection === 'testOrders' ? 'testSlotCounters' : 'slotCounters').doc(candidate.date + '-' + candidate.slot);
    const count = (await tx.get(ref)).data()?.count || 0;
    if (!Number.isInteger(count) || count < 0 || count > 100) throw new Error('Invalid slot counter');
    if (count < 100) {
      tx.set(ref, { count: count + 1 });
      return { ...candidate, number: count + 1, startHour: candidate.slot + 8, endHour: candidate.slot + 9 };
    }
    candidate = nextSlot(candidate);
  }
  throw Object.assign(new Error('All collection slots are full. Please contact the shop.'), { httpStatus: 409 });
}
async function allocateShopSlot(tx,db,now,collection,p){
 const mins=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
 const open=mins(p.open),close=mins(p.close),slots=Math.ceil((close-open)/60);
 const local=new Date(now+IST),time=local.getUTCHours()*60+local.getUTCMinutes();
 let date=local.toISOString().slice(0,10),slot=Math.max(1,Math.floor((time-open)/60)+1);
 if(time>=close){date=new Date(Date.parse(date+'T00:00:00Z')+24*HOUR).toISOString().slice(0,10);slot=1;}
 const clock=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
 for(let i=0;i<31*24;i++){
  if(p.closedDays?.includes(new Date(date+'T00:00:00Z').getUTCDay())||slot>slots){date=new Date(Date.parse(date+'T00:00:00Z')+24*HOUR).toISOString().slice(0,10);slot=1;continue;}
  const ref=db.collection(collection==='testOrders'?'testSlotCounters':'slotCounters').doc(date+'-'+slot),count=(await tx.get(ref)).data()?.count||0;
  if(!Number.isInteger(count)||count<0||count>100)throw Error('Invalid slot counter');
  if(count<100){tx.set(ref,{count:count+1});const start=open+(slot-1)*60,end=Math.min(close,start+60);return{date,slot,number:count+1,startHour:Math.floor(start/60),endHour:Math.floor(end/60),startTime:clock(start),endTime:clock(end)};}
  slot++;
 }
 throw Object.assign(Error('All shop slots are full.'),{httpStatus:409});
}
module.exports = { firstSlot, nextSlot, allocateSlot };
