const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const root = path.resolve(__dirname, '..');
const tick = () => new Promise(resolve => setImmediate(resolve));

test('counter desk opens one order at a time and preserves entered details when switching', async () => {
  const dom = new JSDOM(fs.readFileSync(path.join(root,'operator.html'),'utf8'), {url:'http://localhost/operator.html',runScripts:'outside-only'});
  const orders = [1,2].map(number => ({id:'cash-'+number,uid:'student-'+number,email:'student'+number+'@kitsw.ac.in',status:'accepted',paymentStatus:'unpaid',paymentPreference:'offline',offlineNumber:number,reviewStatus:'approved',quoteAmountPaise:500,files:[]}));
  let actions=0;
  dom.window.KitswAuth={current:async()=>({uid:'operator',email:'owner@example.test',emailVerified:true})};
  dom.window.OrderService={me:async()=>({isOperator:true}),configuration:async()=>({paymentMode:'self_declared'}),shop:async()=>({acceptingOrders:true}),operatorOrders:async()=>({orders}),operatorAction:async()=>{actions++;}};
  try {
    dom.window.eval(fs.readFileSync(path.join(root,'operator.js'),'utf8')); await tick();
    const d=dom.window.document, visible=()=>[...d.querySelectorAll('.order-card')].filter(card=>!card.hidden);
    assert.equal(d.querySelectorAll('.queue-ticket').length,2);
    assert.equal(d.querySelector('.queue-ticket form'),null);
    assert.equal(visible().length,0);
    d.querySelector('[data-ticket-id="cash-1"]').click();
    assert.equal(visible().length,1); assert.equal(visible()[0].dataset.orderId,'cash-1');
    assert.equal(d.querySelector('#selected-code').textContent,'Counter #001');
    const amount=visible()[0].querySelector('input[type=number]'); amount.value='5'; amount.dispatchEvent(new dom.window.Event('input',{bubbles:true}));
    d.querySelector('[data-ticket-id="cash-2"]').click();
    assert.equal(visible().length,1); assert.equal(visible()[0].dataset.orderId,'cash-2');
    d.querySelector('[data-ticket-id="cash-1"]').click();
    assert.equal(visible()[0].querySelector('input[type=number]').value,'5');
    assert.equal(d.querySelectorAll('.queue-ticket[aria-pressed=true]').length,1);
    d.querySelector('#back-to-queue').click(); assert.equal(visible().length,0);
    assert.equal(d.activeElement.dataset.ticketId,'cash-1');
    assert.equal(actions,0,'Viewing orders never changes payment or printing status');
  } finally {dom.window.close();}
});

test('counter desk preserves selected identity on refresh and closes it when filtered out', async () => {
  const dom=new JSDOM(fs.readFileSync(path.join(root,'operator.html'),'utf8'),{url:'http://localhost/operator.html',runScripts:'outside-only'});
  const order={id:'ready-one',uid:'student',email:'student@kitsw.ac.in',status:'ready',paymentStatus:'paid',quoteAmountPaise:500,files:[]};
  dom.window.KitswAuth={current:async()=>({uid:'operator',email:'owner@example.test',emailVerified:true})};
  dom.window.OrderService={me:async()=>({isOperator:true}),shop:async()=>({acceptingOrders:true}),operatorOrders:async()=>({orders:[order]})};
  try {
    dom.window.eval(fs.readFileSync(path.join(root,'operator.js'),'utf8')); await tick();
    const d=dom.window.document;
    d.querySelector('.queue-ticket').click(); d.querySelector('#operator-refresh').click(); await tick();
    assert.equal(d.querySelector('.order-card:not([hidden])').dataset.orderId,'ready-one');
    d.querySelector('[data-filter=accepted]').click();
    assert.equal(d.querySelector('.order-card:not([hidden])'),null);
    d.querySelector('[data-filter=all]').click();
    assert.equal(d.querySelector('.order-card:not([hidden])'),null);
    assert.equal(d.querySelector('.queue-ticket').getAttribute('aria-pressed'),'false');
  } finally {dom.window.close();}
});

test('declaration mode removes recipient approval and allows declared-paid handover',async()=>{
  const dom=new JSDOM(fs.readFileSync(path.join(root,'operator.html'),'utf8'),{url:'http://localhost/operator.html',runScripts:'outside-only'});
  const order={id:'one',uid:'student',email:'student@kitsw.ac.in',status:'ready',paymentStatus:'declared_paid',files:[],quoteAmountPaise:500};
  let action;
  dom.window.KitswAuth={current:async()=>({uid:'operator',email:'operator@kitsw.ac.in',emailVerified:true})};
  dom.window.OrderService={me:async()=>({isOperator:true}),configuration:async()=>({paymentMode:'self_declared'}),shop:async()=>({acceptingOrders:true}),operatorOrders:async()=>({orders:[order]}),operatorAction:async(id,kind,body)=>{action=body.status;return{order:{...order,status:body.status}};}};
  try {
    dom.window.confirm=()=>true; dom.window.eval(fs.readFileSync(path.join(root,'operator.js'),'utf8'));await tick();
    const d=dom.window.document;
    assert.equal(d.querySelector('[data-filter=pending]').hidden,true);
    assert.equal(d.querySelector('#count-payments').closest('.panel').hidden,true);
    assert.match(d.querySelector('#operator-orders').textContent,/Declared paid/);
    assert.equal(d.querySelector('#operator-orders form'),null);
    const handover=[...d.querySelectorAll('#operator-orders button')].find(b=>b.textContent==='Confirm handed over');
    assert.equal(handover.disabled,false);handover.click();dom.window.document.querySelector('.handover-confirm button').click();await tick();
    assert.equal(action,'collected');assert.match(d.querySelector('#operator-orders').textContent,/No orders/);
  } finally {dom.window.close();}
});
test('same-account operator UI denies unassigned access without loading other student orders', async () => {
  const dom = new JSDOM(fs.readFileSync(path.join(root, 'operator.html'), 'utf8'), { url: 'http://localhost/operator.html', runScripts: 'outside-only' });
  let calls = 0;
  dom.window.KitswAuth = { current: async () => ({ uid: 'student1', email: 'student@kitsw.ac.in', emailVerified: true }) };
  dom.window.OrderService = { me: async () => ({ isOperator: false }), operatorOrders: async () => { calls++; return { orders: [] }; } };
  try {
    dom.window.confirm=()=>true; dom.window.eval(fs.readFileSync(path.join(root, 'operator.js'), 'utf8')); await tick();
    assert.equal(calls, 0); assert.match(dom.window.document.querySelector('#operator-banner').textContent, /does not have access/);
    assert.equal(dom.window.document.querySelector('#header-student-link'),null);
  } finally { dom.window.close(); }
});
test('operator preview checks amount and labels simulated approval', async () => {
  const dom = new JSDOM(fs.readFileSync(path.join(root, 'operator.html'), 'utf8'), { url: 'http://localhost/operator.html?preview=1', runScripts: 'outside-only' });
  const $ = selector => dom.window.document.querySelector(selector);
  try {
    dom.window.confirm=()=>true; dom.window.eval(fs.readFileSync(path.join(root, 'operator.js'), 'utf8')); await tick();
    const form = $('#operator-orders form'); const amount = form.querySelector('input[type=number]'); amount.value = '1';
    form.querySelector('input[type=checkbox]').checked = true;
    form.dispatchEvent(new dom.window.Event('submit', { cancelable: true })); await tick();
    assert.match($('#operator-feedback').textContent, /does not match/);
    amount.value = '60'; form.dispatchEvent(new dom.window.Event('submit', { cancelable: true })); await tick();
    assert.match($('#operator-feedback').textContent, /No real order/);
    $('[data-filter=all]').click(); assert.match($('#operator-orders').textContent, /Paid/);
    const handover = [...dom.window.document.querySelectorAll('#operator-orders button')].find(b => b.textContent === 'Confirm handed over');
    handover.click();dom.window.document.querySelector('.handover-confirm button').click(); await tick();
    assert.match($('#operator-orders').textContent, /No orders/);
    $('[data-filter=history]').click(); assert.match($('#operator-orders').textContent, /Collected/);
    $('#shop-toggle').click(); await tick(); assert.match($('#shop-status').textContent, /Busy/);
    assert.equal($('#student-workspace'),null);
  } finally { dom.window.close(); }
});

test('shop availability loads even when the order queue fails', async () => {
  const dom = new JSDOM(fs.readFileSync(path.join(root, 'operator.html'), 'utf8'), { url: 'http://localhost/operator.html', runScripts: 'outside-only' });
  dom.window.KitswAuth = { current: async () => ({ uid: 'operator', email: 'b25ai163@kitsw.ac.in', emailVerified: true }) };
  dom.window.OrderService = {
    me: async () => ({ isOperator: true }),
    shop: async () => ({ acceptingOrders: true }),
    operatorOrders: async () => { throw Error('Queue connection failed'); },
    setShop: async acceptingOrders => ({ acceptingOrders })
  };
  try {
    dom.window.confirm=()=>true; dom.window.eval(fs.readFileSync(path.join(root, 'operator.js'), 'utf8')); await tick();
    const $ = selector => dom.window.document.querySelector(selector);
    assert.match($('#shop-status').textContent, /accepting orders/);
    assert.equal($('#shop-toggle').disabled, false);
    assert.match($('#operator-feedback').textContent, /Queue connection failed/);
    $('#shop-toggle').click(); await tick();
    assert.match($('#shop-status').textContent, /Busy/);
  } finally { dom.window.close(); }
});

test('shop actions show immediate saving feedback and reuse the confirmed order without reloading the queue',async()=>{
  const dom=new JSDOM(fs.readFileSync(path.join(root,'operator.html'),'utf8'),{url:'http://localhost/operator.html',runScripts:'outside-only'});
  let listCalls=0,finish;
  const order={id:'one',uid:'student',email:'student@kitsw.ac.in',priority:true,status:'printing',paymentStatus:'paid',reviewStatus:'approved',files:[],quoteAmountPaise:800};
  dom.window.KitswAuth={current:async()=>({uid:'operator',email:'operator@kitsw.ac.in',emailVerified:true})};
  dom.window.OrderService={me:async()=>({isOperator:true}),shop:async()=>({acceptingOrders:true}),operatorOrders:async()=>{listCalls++;return{orders:[order]};},operatorAction:()=>new Promise(r=>finish=r)};
  try{
    dom.window.confirm=()=>true; dom.window.eval(fs.readFileSync(path.join(root,'operator.js'),'utf8'));await tick();
    const d=dom.window.document;assert.match(d.querySelector('#operator-orders').textContent,/URGENT/);
    [...d.querySelectorAll('#operator-orders button')].find(b=>b.textContent==='Mark ready to collect').click();
    assert.match(d.querySelector('#operator-feedback').textContent,/Saving/);
    finish({order:{...order,status:'ready'}});await tick();
    assert.equal(listCalls,1);assert.match(d.querySelector('#operator-orders').textContent,/Ready to collect/);
  }finally{dom.window.close();}
});

test('offline orders can record cash and status actions carry the required student-present confirmation', async () => {
  const dom = new JSDOM(fs.readFileSync(path.join(root, 'operator.html'), 'utf8'), { url: 'http://localhost/operator.html', runScripts: 'outside-only' });
  const $ = selector => dom.window.document.querySelector(selector);
  const actions = [];
  let order = { id: 'offline-order', uid: 'student', email: 'student@kitsw.ac.in', status: 'accepted', paymentStatus: 'unpaid', paymentPreference: 'offline', offlineNumber: 42, reviewStatus: 'approved', quoteAmountPaise: 500, files: [] };
  dom.window.KitswAuth = { current: async () => ({ uid: 'operator', email: 'operator@kitsw.ac.in', emailVerified: true }) };
  dom.window.OrderService = {
    me: async () => ({ isOperator: true }),
    configuration: async () => ({ paymentMode: 'self_declared' }),
    shop: async () => ({ acceptingOrders: true }),
    operatorOrders: async () => ({ orders: [order] }),
    operatorAction: async (id, action, body) => {
      actions.push({ action, body });
      order = { ...order, ...(action === 'cash' ? { paymentStatus: 'paid', paymentMethod: 'cash', paymentReceivedMs: Date.now() } : { status: body.status }) };
      return { order };
    }
  };
  try {
    dom.window.confirm=()=>true; dom.window.eval(fs.readFileSync(path.join(root, 'operator.js'), 'utf8')); await tick();
    assert.equal($('#operator-orders form').hidden, false);
    const form = $('#operator-orders form');
    form.querySelector('input[type=number]').value = '5';
    form.querySelectorAll('input[type=checkbox]').forEach(input => { input.checked = true; });
    form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })); await tick();
    assert.equal(actions[0].action, 'cash');
    assert.equal(actions[0].body.studentPresent, true);
    assert.equal(actions[0].body.amountPaise, 500);

    const start = [...$('#operator-orders').querySelectorAll('button')].find(button => button.textContent === 'Mark printing');
    assert.equal(start.disabled, false);
    start.click(); await tick();
    assert.equal(actions.length, 1);
    assert.match($('#operator-feedback').textContent, /student is present/);
    const present = $('#operator-orders').querySelector('input[type=checkbox]');
    present.checked = true;
    [...$('#operator-orders').querySelectorAll('button')].find(button => button.textContent === 'Mark printing').click(); await tick();
    assert.equal(actions[1].action, 'status');
    assert.equal(actions[1].body.status, 'printing');
    assert.equal(actions[1].body.studentPresent, true);
    [...$('#operator-orders').querySelectorAll('button')].find(button => button.textContent === 'Mark ready to collect').click(); await tick();
    assert.equal(actions[2].body.status, 'ready');
    [...$('#operator-orders').querySelectorAll('button')].find(button => button.textContent === 'Confirm handed over').click(); $('.handover-confirm button').click(); await tick();
    assert.equal(actions[3].body.status, 'collected');
  } finally { dom.window.close(); }
});

test('completed history orders show most recently completed first', async () => {
  const dom = new JSDOM(fs.readFileSync(path.join(root, 'operator.html'), 'utf8'), { url: 'http://localhost/operator.html', runScripts: 'outside-only' });
  const orders = [
    { id: 'older-order-0001', uid: 'student', email: 'student@example.com', status: 'collected', closedMs: 1000, createdAt: '2026-10-01T00:00:00.000Z', paymentStatus: 'paid', files: [] },
    { id: 'newer-order-0002', uid: 'student', email: 'student@example.com', status: 'collected', closedMs: 3000, createdAt: '2026-10-02T00:00:00.000Z', paymentStatus: 'paid', files: [] },
    { id: 'middle-order-0003', uid: 'student', email: 'student@example.com', status: 'cancelled', closedMs: 2000, createdAt: '2026-10-01T12:00:00.000Z', paymentStatus: 'unpaid', files: [] }
  ];
  dom.window.KitswAuth = { current: async () => ({ uid: 'operator', email: 'operator@kitsw.ac.in', emailVerified: true }) };
  dom.window.OrderService = { me: async () => ({ isOperator: true }), shop: async () => ({ acceptingOrders: true }), operatorOrders: async () => ({ orders }) };
  try {
    dom.window.confirm=()=>true; dom.window.eval(fs.readFileSync(path.join(root, 'operator.js'), 'utf8'));
    await tick();
    dom.window.document.querySelector('[data-filter=history]').click();
    const ids = [...dom.window.document.querySelectorAll('#operator-orders .order-card h2')].map(heading => heading.textContent);
    assert.deepEqual(ids, ['#NEWER-OR', '#MIDDLE-O', '#OLDER-OR']);
  } finally { dom.window.close(); }
});

test('daily earnings update before shop close, include paid declarations, and exclude unpaid orders', async () => {
  const dom = new JSDOM(fs.readFileSync(path.join(root, 'earnings.html'), 'utf8'), { url: 'http://localhost/earnings.html', runScripts: 'outside-only' });
  const NativeDate = dom.window.Date;
  const fixedNow = NativeDate.parse('2026-10-06T11:45:00.000Z');
  dom.window.Date = class extends NativeDate {
    constructor(...args) { super(...(args.length ? args : [fixedNow])); }
    static now() { return fixedNow; }
  };
  const todayPaid = [
    { id: 'today-one', uid: 'student', email: 'student@example.com', status: 'collected', files: [], paymentStatus: 'paid', paymentReceivedMs: NativeDate.parse('2026-10-06T08:00:00.000Z'), quoteAmountPaise: 750, paymentMethod: 'cash' },
    { id: 'today-two', uid: 'student', email: 'student@example.com', status: 'collected', files: [], paymentStatus: 'paid', paymentReceivedMs: NativeDate.parse('2026-10-06T11:30:00.000Z'), quoteAmountPaise: 500, paymentMethod: 'manual_upi' },
    { id: 'student-declared', uid: 'student', email: 'student@example.com', status: 'collected', files: [], paymentStatus: 'declared_paid', paymentReceivedMs: NativeDate.parse('2026-10-06T11:00:00.000Z'), quoteAmountPaise: 900 },
    { id: 'unpaid-today', uid: 'student', email: 'student@example.com', status: 'accepted', files: [], paymentStatus: 'unpaid', quoteAmountPaise: 9999 },
    { id: 'yesterday', uid: 'student', email: 'student@example.com', status: 'collected', files: [], paymentStatus: 'paid', paymentReceivedMs: NativeDate.parse('2026-10-05T12:00:00.000Z'), quoteAmountPaise: 1200 },
    { id: 'india-date-boundary', uid: 'student', email: 'student@example.com', status: 'collected', files: [], paymentStatus: 'paid', paymentReceivedMs: NativeDate.parse('2026-10-04T22:00:00.000Z'), quoteAmountPaise: 300 },
    { id: 'two-days-ago', uid: 'student', email: 'student@example.com', status: 'collected', files: [], paymentStatus: 'paid', paymentReceivedMs: NativeDate.parse('2026-10-04T12:00:00.000Z'), quoteAmountPaise: 2500 },
    { id: 'outside-seven-days', uid: 'student', email: 'student@example.com', status: 'collected', files: [], paymentStatus: 'paid', paymentReceivedMs: NativeDate.parse('2026-09-28T18:29:00.000Z'), quoteAmountPaise: 5000 }
  ];
  dom.window.KitswAuth = { current: async () => ({ uid: 'operator', email: 'operator@kitsw.ac.in', emailVerified: true }) };
  dom.window.OrderService = {
    me: async () => ({ isOperator: true }),
    shop: async () => ({ acceptingOrders: true }),
    operatorOrders: async () => ({ orders: todayPaid })
  };
  try {
    dom.window.confirm=()=>true; dom.window.eval(fs.readFileSync(path.join(root, 'operator.js'), 'utf8'));
    await tick();
    const $ = selector => dom.window.document.querySelector(selector);
    assert.equal($('#daily-earnings').hidden, false);
    assert.equal($('#daily-earnings-total').textContent, '₹21.50');
    assert.equal($('#daily-earnings-count').textContent, '3');
    assert.match($('#daily-earnings-orders').textContent, /TODAY-ON/);
    assert.match($('#daily-earnings-orders').textContent, /TODAY-TW/);
    assert.match($('#daily-earnings-orders').textContent, /STUDENT-4/);
    assert.doesNotMatch($('#daily-earnings-orders').textContent, /YESTERDAY/);
    assert.equal($('#earnings-history').hidden, false);
    const historyDays = [...$('#earnings-history-days').children];
    assert.equal(historyDays.length, 7);
    const yesterday = historyDays.find(day => day.dataset.date === '2026-10-05');
    assert.match(yesterday.textContent, /₹15\.00/);
    assert.equal(yesterday.classList.contains('earnings-history-row'), true);
    assert.equal(yesterday.querySelector('p'), null);
    const twoDaysAgo = historyDays.find(day => day.dataset.date === '2026-10-04');
    assert.match(twoDaysAgo.textContent, /₹25\.00/);
    assert.match(historyDays.find(day => day.dataset.date === '2026-09-29').textContent, /₹0\.00/);
    assert.doesNotMatch(historyDays.map(day => day.textContent).join(' '), /₹50\.00/);
  } finally { dom.window.close(); }
});

test('uncollected orders remain actionable after their hourly identification slot ends', async () => {
  const dom = new JSDOM(fs.readFileSync(path.join(root, 'operator.html'), 'utf8'), { url: 'http://localhost/operator.html', runScripts: 'outside-only' });
  const NativeDate = dom.window.Date;
  const fixedNow = NativeDate.parse('2026-10-06T11:00:00.000Z');
  dom.window.Date = class extends NativeDate {
    constructor(...args) { super(...(args.length ? args : [fixedNow])); }
    static now() { return fixedNow; }
  };
  const order = (id, endHour) => ({ id, uid: 'student', email: 'student@example.com', status: 'accepted', paymentStatus: 'paid', files: [], quoteAmountPaise: 500, collectionSlot: { date: '2026-10-06', startHour: endHour - 1, endHour, slot: endHour - 8, number: 1 } });
  dom.window.KitswAuth = { current: async () => ({ uid: 'operator', email: 'operator@kitsw.ac.in', emailVerified: true }) };
  dom.window.OrderService = { me: async () => ({ isOperator: true }), shop: async () => ({ acceptingOrders: true }), operatorOrders: async () => ({ orders: [order('expired-slot', 16), order('active-slot', 18)] }) };
  try {
    dom.window.confirm=()=>true; dom.window.eval(fs.readFileSync(path.join(root, 'operator.js'), 'utf8'));
    await tick();
    const d = dom.window.document;
    assert.equal(d.querySelector('#count-active').textContent, '2');
    assert.match(d.querySelector('#operator-orders').textContent, /ACTIVE-S/);
    assert.match(d.querySelector('#operator-orders').textContent, /EXPIRED-/);
    assert.ok([...d.querySelectorAll('#operator-orders button')].some(button => button.textContent === 'Mark printing' && !button.disabled));
    d.querySelector('[data-filter=history]').click();
    assert.doesNotMatch(d.querySelector('#operator-orders').textContent, /EXPIRED-/);
  } finally { dom.window.close(); }
});

test('new arrivals update counts without changing the operator selected filter', async () => {
  const dom = new JSDOM(fs.readFileSync(path.join(root, 'operator.html'), 'utf8'), { url: 'http://localhost/operator.html', runScripts: 'outside-only' });
  const orders = [
    { id: 'printing-existing', uid: 'student', email: 'student@example.com', status: 'printing', paymentStatus: 'paid', files: [], quoteAmountPaise: 500 }
  ];
  dom.window.KitswAuth = { current: async () => ({ uid: 'operator', email: 'operator@kitsw.ac.in', emailVerified: true }) };
  dom.window.OrderService = {
    me: async () => ({ isOperator: true }),
    shop: async () => ({ acceptingOrders: true }),
    operatorOrders: async () => ({ orders: [...orders] })
  };
  try {
    dom.window.confirm=()=>true; dom.window.eval(fs.readFileSync(path.join(root, 'operator.js'), 'utf8'));
    await tick();
    const d = dom.window.document;
    d.querySelector('[data-filter=printing]').click();
    assert.equal(d.querySelectorAll('#operator-orders .order-card').length, 1);

    orders.push({ id: 'new-order-0001', uid: 'student', email: 'student@example.com', status: 'accepted', paymentStatus: 'unpaid', files: [], quoteAmountPaise: 500 });
    d.querySelector('#operator-refresh').click();
    await tick();

    assert.equal(d.querySelector('#count-active').textContent, '2');
    assert.doesNotMatch(d.querySelector('#operator-orders').textContent, /#NEW-ORDE/);
    assert.equal(d.querySelector('[data-filter=printing]').getAttribute('aria-pressed'), 'true');
    d.querySelector('[data-filter=all]').click();
    assert.match(d.querySelector('#operator-orders').textContent, /#NEW-ORDE/);
  } finally { dom.window.close(); }
});

test('daily earnings remain visible before 5:30 PM IST', async () => {
  const dom = new JSDOM(fs.readFileSync(path.join(root, 'earnings.html'), 'utf8'), { url: 'http://localhost/earnings.html', runScripts: 'outside-only' });
  const NativeDate = dom.window.Date;
  const fixedNow = NativeDate.parse('2026-10-06T11:59:00.000Z');
  dom.window.Date = class extends NativeDate {
    constructor(...args) { super(...(args.length ? args : [fixedNow])); }
    static now() { return fixedNow; }
  };
  dom.window.KitswAuth = { current: async () => ({ uid: 'operator', email: 'operator@kitsw.ac.in', emailVerified: true }) };
  dom.window.OrderService = { me: async () => ({ isOperator: true }), shop: async () => ({ acceptingOrders: true }), operatorOrders: async () => ({ orders: [] }) };
  try {
    dom.window.confirm=()=>true; dom.window.eval(fs.readFileSync(path.join(root, 'operator.js'), 'utf8'));
    await tick();
    assert.equal(dom.window.document.querySelector('#daily-earnings').hidden, false);
    assert.equal(dom.window.document.querySelector('#earnings-history').hidden, false);
  } finally { dom.window.close(); }
});

test('daily earnings have a dedicated operator dashboard separate from orders', () => {
  const orders = fs.readFileSync(path.join(root, 'operator.html'), 'utf8');
  const earnings = fs.readFileSync(path.join(root, 'earnings.html'), 'utf8');
  assert.doesNotMatch(orders, /id="daily-earnings"/);
  assert.doesNotMatch(orders, /id="earnings-history"/);
  const ordersDom = new JSDOM(orders), earningsDom = new JSDOM(earnings);
  assert.equal(ordersDom.window.document.querySelector('a[href="earnings.html"]').textContent.trim(), 'Daily earnings');
  assert.equal(earningsDom.window.document.querySelector('a[href="earnings.html"][aria-current="page"]').textContent.trim(), 'Daily earnings');
  ordersDom.window.close(); earningsDom.window.close();
  assert.match(earnings, /id="daily-earnings"/);
  assert.match(earnings, /id="earnings-history"/);
  assert.doesNotMatch(earnings, /id="operator-orders"/);
});

test('paid priority wins, payment time breaks ties, offline visits stay separate, and new badges can be acknowledged', async () => {
  const dom = new JSDOM(fs.readFileSync(path.join(root, 'operator.html'), 'utf8'), { url: 'https://example.test/operator.html', runScripts: 'outside-only' });
  const order = (id, paymentReceivedMs, priority = false) => ({ id, uid:'student', status:'accepted', paymentStatus:'paid', paymentReceivedMs, priority, createdAt:'2026-10-01T00:00:00Z', files:[], quoteAmountPaise:500 });
  let finish, calls = 0;
  const data = [order('normal-later', 30), order('urgent-later', 20, true), order('normal-first', 1), order('urgent-first', 10, true), {...order('cash-visit', 0, true), paymentStatus:'unpaid', paymentPreference:'offline', offlineNumber:42}];
  dom.window.KitswAuth = {current:async()=>({uid:'operator',email:'operator@kitsw.ac.in',emailVerified:true})};
  dom.window.OrderService = {me:async()=>({isOperator:true}), shop:async()=>({acceptingOrders:true}), operatorOrders:async()=>{calls++; return calls === 1 ? {orders:data} : new Promise(resolve=>{finish=resolve});}};
  try {
    dom.window.confirm=()=>true; dom.window.eval(fs.readFileSync(path.join(root,'operator.js'),'utf8')); await tick();
    const d=dom.window.document;
    assert.deepEqual([...d.querySelectorAll('[data-order-id]')].map(el=>el.dataset.orderId), ['urgent-first','urgent-later','normal-first','normal-later','cash-visit']);
    assert.match(d.querySelector('#operator-orders').textContent,/Counter visits/);
    assert.match(d.querySelector('#operator-orders').textContent,/Offline ID 042/);
    d.querySelector('[data-order-id="urgent-first"] .new-order-badge').click();
    assert.equal(d.querySelector('[data-order-id="urgent-first"]').classList.contains('new-order'),false);
    d.querySelector('#operator-refresh').click(); await tick();
    assert.equal(d.querySelector('#operator-refresh').disabled,true);
    assert.match(d.querySelector('#operator-refresh').textContent,/Refreshing/);
    finish({orders:[...data,order('brand-new',50)]}); await tick();
    assert.equal(d.querySelector('#operator-refresh').disabled,false);
    assert.match(d.querySelector('#operator-feedback').textContent,/Updated just now/);
    assert.ok(d.querySelector('[data-order-id="brand-new"] .new-order-badge'));
    assert.equal(d.querySelector('[data-order-id="urgent-first"] .new-order-badge'),null);
  } finally {dom.window.close();}
});

test('operator search combines collection slot and number without losing orders',async()=>{
 const dom=new JSDOM(fs.readFileSync(path.join(root,'operator.html'),'utf8'),{url:'http://localhost/operator.html',runScripts:'outside-only'});
 const orders=[1,2].map(n=>({id:'order'+n,uid:'student',email:'student@kitsw.ac.in',status:'accepted',paymentStatus:'paid',files:[],quoteAmountPaise:500,collectionSlot:{slot:n,number:7,date:'2026-10-15',startHour:9,endHour:10}}));
 dom.window.KitswAuth={current:async()=>({uid:'operator',email:'operator@kitsw.ac.in',emailVerified:true})};
 dom.window.OrderService={me:async()=>({isOperator:true}),configuration:async()=>({paymentMode:'self_declared'}),shop:async()=>({acceptingOrders:true}),operatorOrders:async()=>({orders})};
 try{dom.window.confirm=()=>true; dom.window.eval(fs.readFileSync(path.join(root,'operator.js'),'utf8'));await tick();const d=dom.window.document;d.querySelector('#queue-slot').value='2';d.querySelector('#queue-number').value='7';d.querySelector('#queue-slot').dispatchEvent(new dom.window.Event('input'));assert.equal(d.querySelectorAll('.order-card').length,1);assert.equal(d.querySelector('.order-card').dataset.orderId,'order2');d.querySelector('#queue-clear').click();assert.equal(d.querySelectorAll('.order-card').length,2);}finally{dom.window.close();}
});

test('guest handover checks PIN, can be cancelled, retries errors and ignores a stale poll',async()=>{
 const dom=new JSDOM(fs.readFileSync('operator.html','utf8'),{url:'https://app.example.test/operator.html?shop=alpha',runScripts:'outside-only',pretendToBeVisual:true});
 const w=dom.window,d=w.document,$=s=>d.querySelector(s);let poll,release,posts=0;
 const order={id:'guest-1',uid:'guest',guestOrder:true,status:'ready',paymentStatus:'declared_paid',quoteAmountPaise:500,files:[]};
 w.setInterval=fn=>{poll=fn;};
 w.KitswAuth={current:async()=>({uid:'owner',emailVerified:true,email:'owner@example.test'})};
 w.OrderService={me:async()=>({isOperator:true}),shop:async()=>({acceptingOrders:true}),operatorOrders:async()=>({orders:[{...order}]}),
 operatorAction:async(id,kind,body)=>{posts++;assert.equal(id,order.id);assert.equal(body.status,'collected');if(body.collectionPin!=='123456')throw Error('Wrong PIN');return{order:{...order,status:'collected'}};}};
 try{
  w.eval(fs.readFileSync('operator.js','utf8'));await tick();$('.queue-ticket').click();
  w.OrderService.operatorOrders=()=>new Promise(r=>release=r);const pending=poll();await tick();
  const pin=$('.order-next-action input'),start=$('.status-action'),save=$('.handover-confirm .primary-action');
  start.click();assert.match($('.handover-feedback').textContent,/six-digit/);assert.equal(posts,0);
  pin.value='654321';start.click();$('.handover-confirm .secondary-action').click();assert.equal(posts,0);
  start.click();save.click();await tick();assert.match($('.handover-feedback').textContent,/Wrong PIN/);
  pin.value='123456';pin.dispatchEvent(new w.Event('input',{bubbles:true}));start.click();save.click();save.click();await tick();
  assert.equal(posts,2);assert.equal($('.queue-ticket'),null);release({orders:[order]});await pending;
  assert.equal($('.queue-ticket'),null);$('[data-filter=history]').click();assert.match($('.queue-ticket').textContent,/Collected/);
 }finally{w.close();}
});
