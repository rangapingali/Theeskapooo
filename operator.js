(() => {
  const $ = selector => document.querySelector(selector);
  const api = window.OrderService;
  const preview = new URLSearchParams(location.search).get('preview') === '1';
  const earningsPage = document.body.classList.contains('earnings-dashboard');
  const money = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(value / 100);
  const node = (tag, text, css) => { const el = document.createElement(tag); if (text !== undefined) el.textContent = text; if (css) el.className = css; return el; };
  let devices = [];
  async function refreshDevices(){
    const list=$('#paired-list');
    const result=await api.printDevices();
    devices=result.devices;
    list.replaceChildren();
    if(!devices.length)list.append(node('p','No paired devices yet.'));
    for(const d of devices){
      const row=node('div'),remove=node('button','Revoke');
      row.append(node('strong',d.label+' · '+d.platform+' · '+d.device.slice(0,8)),remove);
      remove.onclick=async()=>{
        if(!confirm('Revoke '+d.label+'? Jobs already sent may still print.'))return;
        remove.disabled=true;
        try{await api.revokeDevice(d.device);await refreshDevices();}
        catch(e){message(e.message);remove.disabled=false;}
      };
      list.append(row);
    }
    document.querySelectorAll('.automation-options').forEach(el=>el.reloadDevices?.());
  }
  function setupDevices(){
    const panel=$('#print-devices');
    if(!panel||!api.printDevices)return;
    panel.hidden=false;
    $('#refresh-devices').onclick=()=>refreshDevices().catch(e=>message(e.message));
    const output=$('#pair-result');let timeout;
    $('#pair-device').onsubmit=async e=>{
      e.preventDefault();
      const submit=e.target.querySelector('button');
      submit.disabled=true;
      try{
        const result=await api.pairDevice($('#device-label').value.trim());
        output.textContent='Shop ID  '+result.shop+'\nCode  '+result.code+'\nEnter it privately on the device within 3 minutes, then refresh devices here.';
        clearTimeout(timeout);timeout=setTimeout(()=>{output.textContent='Code expired. Refresh devices or create a new code.';},Math.max(0,Math.min(180000,result.expires-Date.now())));
      }catch(error){output.textContent=error.message;}
      finally{submit.disabled=false;}
    };
    refreshDevices().catch(e=>{$('#paired-list').textContent=e.message;});
  }
  function deviceControls(panel,order,index,select,sideCount){
    const s=order.files[index].settings;
    const label=node('label','Paired device'),picker=node('select'),info=node('output',undefined,'device-info');
    const actions=node('div',undefined,'device-actions'),direct=node('button','Print with Android helper','primary-action');
    const check=node('button','Check status'),cancel=node('button','Withdraw request');
    const manual=!window.ShopContext?.external&&s.colour==='colour'&&s.sides==='double';
    const blocked=preview||order.documentsDeleted||!paid(order)||order.uid===actor.uid||!['accepted','printing'].includes(order.status)||manual;
    let launch=null,locked=false;
    const choice=()=>devices.find(d=>d.device===picker.value);
    const update=()=>{
      launch=null;
      direct.disabled=blocked||!choice()||locked;
      direct.textContent=manual?'Colour duplex · turn sheets manually':choice()?.platform==='windows'?'Send to Windows bridge':'Print with Android helper';
    };
    panel.reloadDevices=()=>{
      const last=picker.value;picker.replaceChildren();
      if(!devices.length||devices.length>1){const placeholder=node('option',devices.length?'Choose a device':'Pair a device in Print devices');placeholder.value='';picker.append(placeholder);}
      for(const d of devices){
        const o=node('option',d.label+' · '+d.platform+' · '+d.device.slice(0,8));o.value=d.device;picker.append(o);
      }
      if(devices.some(d=>d.device===last))picker.value=last;
      update();
    };
    panel.reloadDevices();label.append(picker);picker.onchange=select.onchange=update;
    const status={
      none:'No device request.',issued:'Waiting for device confirmation. You can withdraw before download.',
      expired:'Ticket expired before download.',cancelled:'Withdrawn before download.',
      claimed:'Download authorised. Submission unknown. Check the print queue.',
      submitted:'Submitted. Inspect the sheets before marking ready.',
      handoff:'Print dialog or share menu opened. Check the receiving app and output.',
      uncertain:'Print status unknown. Check the device and printer before any reprint.'
    };
    function show(state){
      info.textContent=status[state]||'Status unknown. Check the device.';
      cancel.hidden=state!=='issued';locked=!['none','expired','cancelled','issued'].includes(state);
      if(state!=='issued'||!launch)update();
    }
    cancel.hidden=true;check.disabled=preview;
    let revision=0;
    check.onclick=async()=>{const seen=++revision;try{const result=await api.printStatus(order.id,index);if(seen===revision)show(result.state);}catch(e){if(seen===revision)info.textContent=e.message;}};
    cancel.onclick=async()=>{revision++;try{show((await api.cancelPrint(order.id,index)).state);}catch(e){info.textContent=e.message;}};
    direct.onclick=async()=>{
      revision++;
      if(launch){window.location.href=launch;launch=null;direct.disabled=true;info.textContent='Check the helper and confirm there. Check status before retrying.';return;}
      const device=choice();if(!device||locked)return;
      const big=sideCount>=100||s.copies>=20;
      if(order.paymentPreference==='offline'&&!confirm('Is the customer here at the printer?'))return;
      if(big&&!confirm('Large job · '+sideCount+' printed sides, '+s.copies+' copies. Continue?'))return;
      direct.disabled=picker.disabled=select.disabled=true;
      try{
        if(device.platform==='android'&&!/Android/i.test(navigator.userAgent))throw Error('Open the order desk on the paired phone.');
        const job=await api.mobilePrint(order.id,index,select.value,true,device.device,big);
        cancel.hidden=false;
        if(device.platform==='windows'){
          info.textContent='On '+device.label+', press Enter in the bridge, select the printer and confirm within 3 minutes.';locked=true;return;
        }
        launch='intent://print?id='+encodeURIComponent(job.id)+'&index='+job.index+'&shop='+encodeURIComponent(job.shop)+'&device='+encodeURIComponent(job.device)+'#Intent;scheme=theeskapooo;package=in.techtitans.printbridge;S.ticket='+encodeURIComponent(job.ticket)+';end';
        direct.textContent='Open helper & review';info.textContent='Open within 3 minutes. Select the actual printer in the helper or print service.';
      }catch(error){info.textContent=error.message;}
      finally{picker.disabled=select.disabled=false;direct.disabled=locked;}
    };
    panel.addEventListener('toggle',()=>{if(panel.open&&!preview&&api.printStatus)check.click();});
    actions.append(direct,check,cancel);panel.append(label,actions,info);
  }
  let declarationMode = false;
  let orders = [], actor, allowed = false, busy = false, loading = false, filter = 'all';
  let earningsTimer;
  const unreadOrders = new Set();
  let selectedOrderId = null, actionVersion = 0;
  let knownOrders = null;
  function observeOrders(latest, apply = true) {
    if (!Array.isArray(latest)) throw Error('The server returned an invalid order list.');
    if (!knownOrders) {
      try { knownOrders = new Set(JSON.parse(localStorage.getItem('theeskapooo:operator-seen:' + (window.ShopContext?.id||'kitsw') + ':' + actor.uid) || '[]')); } catch { knownOrders = new Set(); }
    }
    const fresh = latest.filter(order => !knownOrders.has(order.id) && !['collected', 'cancelled'].includes(order.status));
    fresh.forEach(order => unreadOrders.add(order.id));
    if (fresh.length) window.AppNotifications?.notify(fresh.length === 1 ? 'New print order' : fresh.length + ' new print orders', 'Open the shop dashboard to view them.', 'operator-orders', 'operator.html');
    latest.forEach(order => knownOrders.add(order.id));
    // Persist acknowledgements only; unseen cards remain highlighted after reopening.
    if (apply) orders = latest;
    return fresh.length;
  }
  function acknowledge(order) {
    unreadOrders.delete(order.id);
    try { localStorage.setItem('theeskapooo:operator-seen:' + (window.ShopContext?.id||'kitsw') + ':' + actor.uid, JSON.stringify([...knownOrders || []].filter(id => !unreadOrders.has(id)).slice(-2000))); } catch {}
  }
  const paid = order => ['paid', 'declared_paid'].includes(order.paymentStatus);
  function largeJobThreshold(){try{return Math.min(2000,Math.max(1,Number(localStorage.getItem('theeskapooo:large-job-sides'))||20));}catch{return 20;}}
  function printedSides(settings,image){try{return window.PrintCore.estimate({...window.PrintCore.defaults,...settings},{image}).printedSides;}catch{return settings.pages*settings.copies;}}
  const thresholdInput=document.querySelector('#large-job-threshold');
  if(thresholdInput){thresholdInput.value=largeJobThreshold();thresholdInput.addEventListener('change',()=>{const value=Number(thresholdInput.value);if(!Number.isInteger(value)||value<1||value>2000){message('Choose 1–2,000 printed sides.');return;}try{localStorage.setItem('theeskapooo:large-job-sides',String(value));}catch{}render();});}
  const waitingOffline = order => order.paymentPreference === 'offline' && !paid(order);
  const queueTime = order => order.paymentReceivedMs || Date.parse(order.createdAt) || 0;
  function matchesFilter(order) {
    const completed = ['collected', 'cancelled'].includes(order.status);
    if (filter === 'history') return completed;
    if (completed) return false;
    return filter === 'all' || (filter === 'offline' ? waitingOffline(order) : filter === 'pending' ? order.paymentStatus === 'pending_verification' : order.status === filter);
  }
  function setFilter(next) {
    filter = next;
    document.querySelectorAll('[data-filter]').forEach(item => item.setAttribute('aria-pressed', String(item.dataset.filter === filter)));
  }
  function applyLatestOrders(latest) {
    const currentIds = new Set(orders.map(order => order.id));
    const newActiveOrders = latest.filter(order => !currentIds.has(order.id) && !['collected', 'cancelled'].includes(order.status));
    observeOrders(latest);
    if (newActiveOrders.some(order => !matchesFilter(order))) {
      message('A new order arrived. Choose Active orders to see the full queue.');
    }
  }

  function message(text) { $('#operator-feedback').textContent = text; $('#operator-feedback').hidden = !text; }
  function indiaDateKey(date) {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
    const value = type => parts.find(part => part.type === type).value;
    return `${value('year')}-${value('month')}-${value('day')}`;
  }
  function dateKeyOffset(dateKey, offset) {
    const [year, month, day] = dateKey.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day + offset)).toISOString().slice(0, 10);
  }
  function paymentsMarkedPaidOn(dateKey) {
    return orders.filter(order => {
      if (!['paid', 'declared_paid'].includes(order.paymentStatus) || !Number.isFinite(order.paymentReceivedMs)
        || !Number.isSafeInteger(order.quoteAmountPaise) || order.quoteAmountPaise <= 0) return false;
      const receivedAt = new Date(order.paymentReceivedMs);
      return Number.isFinite(receivedAt.getTime()) && indiaDateKey(receivedAt) === dateKey;
    });
  }
  function indiaClock(date) {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(date);
    const value = type => Number(parts.find(part => part.type === type).value);
    return { minutes: value('hour') * 60 + value('minute'), seconds: value('second') };
  }
  function renderEarnings() {
    const history = $('#earnings-history');
    const section = $('#daily-earnings');
    if (!history || !section) return;
    history.hidden = !allowed;
    if (allowed) {
      const days = $('#earnings-history-days');
      days.replaceChildren();
      const today = indiaDateKey(new Date());
      for (let offset = 1; offset <= 7; offset++) {
        const dateKey = dateKeyOffset(today, -offset);
        const received = paymentsMarkedPaidOn(dateKey);
        const total = received.reduce((sum, order) => sum + order.quoteAmountPaise, 0);
        const date = new Date(`${dateKey}T12:00:00+05:30`);
        const item = node('div', undefined, 'earnings-history-row');
        item.dataset.date = dateKey;
        const top = node('div', undefined, 'order-card-top');
        top.append(
          node('span', new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short' }).format(date)),
          node('strong', money(total))
        );
        item.append(top);
        days.append(item);
      }
    }

    const now = new Date();
    section.hidden = !allowed;
    if (section.hidden) return;

    const today = indiaDateKey(now);
    const received = paymentsMarkedPaidOn(today)
      .sort((a, b) => a.paymentReceivedMs - b.paymentReceivedMs);
    const total = received.reduce((sum, order) => sum + order.quoteAmountPaise, 0);
    $('#daily-earnings-date').textContent = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'full' }).format(now) + ' · Live total · Daily close: 5:30 PM IST';
    $('#daily-earnings-total').textContent = money(total);
    $('#daily-earnings-count').textContent = String(received.length);
    const list = $('#daily-earnings-orders');
    list.replaceChildren();
    if (!received.length) {
      list.append(node('p', 'No payments marked paid today.', 'empty-orders'));
      return;
    }
    received.forEach(order => {
      const item = node('article', undefined, 'panel order-card');
      const top = node('div', undefined, 'order-card-top');
      const heading = node('div');
      heading.append(node('h2', '#' + order.id.slice(0, 8).toUpperCase()));
      const time = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' }).format(new Date(order.paymentReceivedMs));
      const paymentMethod = order.paymentMethod === 'self_declared_upi' ? 'Student-declared UPI'
        : order.paymentMethod === 'manual_upi' ? 'Recipient-confirmed UPI'
          : order.paymentMethod || 'Payment received';
      heading.append(node('p', `${time} IST · ${paymentMethod}`));
      top.append(heading, node('strong', money(order.quoteAmountPaise)));
      item.append(top);
      list.append(item);
    });
  }
  function scheduleEarningsTransition() {
    clearTimeout(earningsTimer);
    if (!allowed) return;
    const now = new Date();
    const { minutes, seconds } = indiaClock(now);
    const delay = (24 * 60 - minutes) * 60_000 - seconds * 1_000 - now.getMilliseconds();
    earningsTimer = setTimeout(async () => {
      await load();
      render();
      scheduleEarningsTransition();
    }, Math.max(1_000, delay));
  }
  function inputField(parent, label, type = 'text') {
    const wrap = node('label', label); const input = node('input'); input.type = type; wrap.append(input); parent.append(wrap); return input;
  }
  function checkField(parent, label) { const wrap = node('label', undefined, 'consent'); const input = node('input'); input.type = 'checkbox'; input.required = true; wrap.append(input, node('span', label)); parent.append(wrap); return input; }
  function submitButton(form, text) { const button = node('button', text, 'secondary-action'); button.type = 'submit'; form.append(button); return button; }
  async function act(order, action, body) {
    if (busy || !allowed) return;
    actionVersion++;
    const inline = [...document.querySelectorAll('.order-card')].find(card=>card.dataset.orderId===order.id)?.querySelector('.handover-feedback');
    if(inline && body.status==='collected')inline.textContent='Saving handover…';
    const controls = [...$('#operator-orders').querySelectorAll('button,input,select,textarea')].map(el => [el, el.disabled]);
    let saved = false;
    busy = true; message('Saving this update…'); controls.forEach(([el]) => { el.disabled = true; });
    $('#operator-orders').setAttribute('aria-busy', 'true');
    try {
      if (preview) {
        if (action === 'payment-review') { order.paymentStatus = body.decision === 'approve' ? 'paid' : 'rejected'; order.paymentMethod = 'manual_upi'; order.paymentReviewNote = body.reason || 'Preview approval only'; }
        if (action === 'quote') { order.quoteAmountPaise = body.amountPaise; order.reviewStatus = 'approved'; order.status = 'accepted'; }
        if (action === 'status') order.status = body.status;
        if (action === 'cash') { order.paymentStatus = 'paid'; order.paymentMethod = 'cash'; }
        message('PREVIEW updated. No real order, payment or bank record was changed.'); render();
      } else {
        const result = await api.operatorAction(order.id, action, body);
        if(body.status==='collected' && result?.order?.status!=='collected')throw Error('Handover could not be confirmed. Refresh and check History before retrying.');
        if (result.order) Object.assign(order, result.order); else applyLatestOrders((await api.operatorOrders()).orders);
        message(body.status==='collected'?orderCode(order)+' handed over. You can find it in History.':'Saved. The customer’s dashboard refreshes automatically.');
      }
      acknowledge(order); saved = true;
    } catch (error) { message(error.message); if(inline && body.status==='collected'){inline.textContent=error.message;inline.scrollIntoView?.({block:'nearest'});} }
    finally {
      busy = false; $('#operator-orders').removeAttribute('aria-busy');
      if (saved) { editing = false; render(); if(body.status==='collected')$('#operator-feedback').scrollIntoView?.({block:'center'}); }
      else { editing = true; controls.forEach(([el, disabled]) => { el.disabled = disabled; }); }
      renderShop();
    }
  }
  function addHandover(order, area, pin) {
    const feedback=node('p','','handover-feedback');feedback.setAttribute('role','status');
    const start=node('button','Confirm handed over','primary-action status-action');
    const panel=node('div',undefined,'handover-confirm');panel.hidden=true;
    const save=node('button','Complete handover','primary-action');
    const cancel=node('button','Go back','secondary-action');
    for(const button of [start,save,cancel])button.type='button';
    panel.append(node('strong','Hand over '+orderCode(order)+'?'),node('p','This closes the order and deletes its uploaded files.'),save,cancel);
    area.append(start,panel,feedback);
    if(!paid(order)){start.disabled=true;feedback.textContent='Record payment before handing over this order.';return;}
    function valid(){
      if(!pin || /^[0-9]{6}$/.test(pin.value.trim()))return true;
      feedback.textContent='Enter the six-digit pickup PIN from the customer’s receipt.';
      pin.focus();return false;
    }
    function reset(){panel.hidden=true;start.hidden=false;feedback.textContent='';}
    if(pin){pin.required=true;pin.addEventListener('input',reset);}
    start.onclick=()=>{if(busy || !valid())return;editing=true;feedback.textContent='';start.hidden=true;panel.hidden=false;cancel.focus({preventScroll:true});panel.scrollIntoView?.({block:'nearest'});};
    cancel.onclick=()=>{reset();editing=!!pin?.value;start.focus();};
    save.onclick=()=>{if(!busy && valid())act(order,'status',{status:'collected',...(pin?{collectionPin:pin.value.trim()}:{})});};
  }
  function paymentReview(card, order) {
    const claim = order.manualPayment;
    if (declarationMode || order.paymentStatus !== 'pending_verification' || !claim) return;
    const area = node('section', undefined, 'operator-action');
    area.append(node('h2', 'Check this payment'), node('p', `Expected receipt: ${money(claim.amountPaise)} | Reference: ${claim.reference}`, 'notice'), node('p', `Recipient: ${claim.payee.name} (${claim.payee.upiId})`, 'microcopy'));
    const form = node('form', undefined, 'setting-grid');
    const choiceLabel = node('label', 'Decision'); const choice = node('select');
    ['Confirm receipt','Reject claim'].forEach((text, i) => { const option = node('option', text); option.value = i ? 'reject' : 'approve'; choice.append(option); }); choiceLabel.append(choice); form.append(choiceLabel);
    const amount = inputField(form, 'Amount actually received (Rs)', 'number'); amount.min = '1'; amount.step = '0.01'; amount.required = true;
    const reason = inputField(form, 'Reason if rejecting'); reason.maxLength = 300;
    const checked = checkField(form, 'I checked the recipient bank/UPI records and matched the reference, receiver and full amount.');
    const save = submitButton(form, 'Confirm received payment');
    choice.addEventListener('change', () => { const approve = choice.value === 'approve'; amount.required = approve; checked.required = approve; reason.required = !approve; reason.minLength = approve ? 0 : 5; save.textContent = approve ? 'Confirm received payment' : 'Reject payment claim'; });
    form.addEventListener('submit', event => {
      event.preventDefault(); const receivedAmountPaise = Math.round(Number(amount.value) * 100);
      if (choice.value === 'approve' && receivedAmountPaise !== claim.amountPaise) { message('The received amount does not match. Do not approve; resolve the difference with the student.'); return; }
      act(order, 'payment-review', { decision: choice.value, claimId: claim.claimId, receivedAmountPaise, receiptChecked: checked.checked, reason: reason.value.trim() });
    }); area.append(form); card.append(area);
  }
  function orderCode(order) {
    if (order.offlineNumber) return 'Counter #' + String(order.offlineNumber).padStart(3, '0');
    if (order.collectionSlot) return 'Slot ' + order.collectionSlot.slot + ' / ' + String(order.collectionSlot.number).padStart(3, '0');
    return '#' + order.id.slice(0, 8).toUpperCase();
  }
  function selectOrder(id, focus = false) {
    selectedOrderId = id;
    const order = orders.find(order => order.id === id);
    if (order) acknowledge(order);
    document.querySelectorAll('.queue-ticket').forEach(button => {
      const selected = button.dataset.ticketId === id;
      button.setAttribute('aria-pressed', String(selected));
      if (selected) button.querySelector('.ticket-new')?.remove();
    });
    document.querySelectorAll('#order-detail .order-card').forEach(card => {
      card.hidden = card.dataset.orderId !== id;
      if (!card.hidden) { card.classList.remove('new-order'); card.querySelector('.new-order-badge')?.remove(); }
    });
    const opened = Boolean(id && order);
    $('#counter-layout')?.classList.toggle('order-open', opened);
    if ($('#detail-empty')) $('#detail-empty').hidden = opened;
    if ($('#detail-toolbar')) $('#detail-toolbar').hidden = !opened;
    if ($('#selected-code')) $('#selected-code').textContent = opened ? orderCode(order) : '';
    if (focus && opened) {
      if ($('#order-detail')) $('#order-detail').scrollTop = 0;
      const title = document.querySelector('#order-detail .order-card:not([hidden]) h2');
      title?.focus({preventScroll:true});
      $('#order-detail')?.scrollIntoView?.({block:'start',behavior:'instant'});
    }
  }
  function render() {
    if (earningsPage) {
      renderEarnings();
      return;
    }
    renderEarnings();
    const root = $('#operator-orders'); root.replaceChildren();
    const layout = node('div', undefined, 'counter-layout'); layout.id = 'counter-layout';
    const list = node('section', undefined, 'queue-list'); list.id = 'queue-list'; list.setAttribute('aria-label', 'Order queue');
    const detail = node('section', undefined, 'order-detail'); detail.id = 'order-detail'; detail.setAttribute('aria-label', 'Selected order');
    const toolbar = node('div', undefined, 'detail-toolbar'); toolbar.id = 'detail-toolbar'; toolbar.hidden = true;
    const back = node('button', '← All orders', 'secondary-action'); back.id = 'back-to-queue'; back.type = 'button';
    back.onclick = () => { const previous=selectedOrderId; selectOrder(null); [...list.querySelectorAll('.queue-ticket')].find(b=>b.dataset.ticketId===previous)?.focus(); };
    const selectedCode = node('strong'); selectedCode.id = 'selected-code'; toolbar.append(back, selectedCode);
    const empty = node('div', undefined, 'detail-empty'); empty.id = 'detail-empty';
    empty.append(node('h2', 'One order at a time.'), node('p', 'Choose an order to view its files, print settings and next action.'));
    detail.append(toolbar, empty); layout.append(list, detail); root.append(layout);
    if ($('#queue-updates')) $('#queue-updates').hidden = true;
    const active = orders.filter(order => !['collected','cancelled'].includes(order.status));
    $('#count-active').textContent = active.length;
    $('#count-payments').textContent = active.filter(o => o.paymentStatus === 'pending_verification').length;
    $('#count-ready').textContent = active.filter(o => o.status === 'ready').length;
    const query = ($('#queue-search')?.value || '').trim().toLowerCase();
    const slot = $('#queue-slot')?.value, number = $('#queue-number')?.value, date = $('#queue-date')?.value;
    const selected = orders.filter(matchesFilter).filter(order => {
      const text = [order.id,order.email,orderCode(order),order.collectionSlot?.date,order.paymentAppointment?.date,...(order.files||[]).map(f=>f.name),...(order.trendingPrints||[]).map(f=>f.title)].join(' ').toLowerCase();
      return (!query || text.includes(query)) && (!slot || Number(order.collectionSlot?.slot)===Number(slot)) && (!number || Number(order.offlineNumber||order.collectionSlot?.number)===Number(number)) && (!date || (order.collectionSlot?.date||order.paymentAppointment?.date||indiaDateKey(new Date(order.createdAt)))===date);
    });
    if ($('#queue-result-count')) $('#queue-result-count').textContent = selected.length + (selected.length===1?' order shown':' orders shown');
    if (!selected.some(order=>order.id===selectedOrderId)) selectedOrderId=null;
    if (!selected.length) { list.append(node('div', allowed ? 'No orders in this queue.' : 'Operator access is required to view orders.', 'panel empty-orders')); return; }
    const queueGroup = order => waitingOffline(order) ? 3 : ({accepted:0,submitted:0,printing:1,ready:2}[order.status] ?? 4);
    selected.sort((a,b) => filter === 'history'
      ? (b.closedMs || Date.parse(b.createdAt) || 0) - (a.closedMs || Date.parse(a.createdAt) || 0)
      : queueGroup(a) - queueGroup(b) || Number(paid(b)) - Number(paid(a)) || Number(b.priority === true) - Number(a.priority === true) || queueTime(a) - queueTime(b) || a.id.localeCompare(b.id));
    let lastGroup = -1;
    selected.forEach(order => {
      const group = queueGroup(order);
      if (filter !== 'history' && group !== lastGroup) { list.append(node('h2', ['To print', 'Printing now', 'Ready to collect', 'Counter visits · awaiting payment', 'Other orders'][group], 'queue-heading')); lastGroup = group; }

      const ticket = node('button', undefined, 'queue-ticket' + (order.priority ? ' ticket-priority' : '') + (order.status === 'ready' ? ' ticket-ready' : ''));
      ticket.type = 'button'; ticket.dataset.ticketId = order.id; ticket.setAttribute('aria-pressed', String(selectedOrderId === order.id)); ticket.setAttribute('aria-controls', 'order-detail');
      const ticketTop = node('span', undefined, 'ticket-top'); ticketTop.append(node('strong', orderCode(order), 'ticket-code'));
      if (unreadOrders.has(order.id)) ticketTop.append(node('span', 'NEW', 'ticket-new'));
      const ticketState = waitingOffline(order) ? 'Awaiting cash' : ({accepted:'To print',submitted:'Review order',printing:'Printing',ready:'Ready to collect',collected:'Collected',cancelled:'Cancelled'}[order.status] || order.status);
      ticketTop.append(node('span', ticketState, 'ticket-state'));
      const ticketStudent = node('span', order.email || 'Walk-in customer', 'ticket-student');
      const count = (order.files || []).length + (order.trendingPrints || []).length;
      const names = [...(order.files||[]).map(f=>f.name),...(order.trendingPrints||[]).map(f=>f.title)];
      const description = node('span', names.length ? names[0] + (names.length>1 ? ' + '+(names.length-1)+' more' : '') : 'Order details', 'ticket-description');
      const bottom = node('span', undefined, 'ticket-bottom');
      const date = order.collectionSlot?.date || order.paymentAppointment?.date || (order.createdAt ? indiaDateKey(new Date(order.createdAt)) : '');
      bottom.append(node('span', date + ' · ' + count + ' item' + (count===1?'':'s')),node('strong', Number.isInteger(order.quoteAmountPaise)?money(order.quoteAmountPaise):'Check total'));
      if (order.priority) ticket.append(node('span','URGENT','ticket-urgent'));
      ticket.append(ticketTop,ticketStudent,description,bottom);
      ticket.addEventListener('click',()=>selectOrder(order.id,true)); list.append(ticket);
      const card = node('article', undefined, 'panel order-card' + (order.priority ? ' priority-order' : ''));
      if (order.priority) card.append(node('strong', 'URGENT · Priority order · '+money(order.priorityFeePaise ?? 800)+' extra included', 'priority-badge'));
      card.dataset.orderId = order.id; card.hidden = selectedOrderId !== order.id;
      if (unreadOrders.has(order.id)) {
        card.classList.add('new-order');
        const seen = node('button', 'NEW ORDER · Mark seen', 'new-order-badge');
        seen.addEventListener('click', () => { acknowledge(order); card.classList.remove('new-order'); seen.remove(); }); card.prepend(seen);
      }
      if (order.offlineNumber) {
        const code = node('div', undefined, 'collection-slot'); code.append(node('strong', 'Offline ID ' + String(order.offlineNumber).padStart(3, '0')));
        if (order.paymentAppointment) code.append(node('span', order.paymentAppointment.date + ' · Pay at ' + order.paymentAppointment.time + ' IST'), node('small', 'Payment deadline: ' + new Date(order.paymentAppointment.deadlineMs).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' })));
        card.append(code);
      }
      const labels = { accepted: 'New order', submitted: 'Older order', printing: 'Printing', ready: 'Ready to collect', collected: 'Collected', cancelled: 'Cancelled', unpaid: 'Unpaid', paid: 'Paid', declared_paid: order.guestOrder?'Declared paid (customer)':'Declared paid (student)', pending_verification: 'Payment to check', rejected: 'Payment not confirmed' };
      const top = node('div', undefined, 'order-card-top'); const heading = node('div');
      const title = node('h2', '#' + order.id.slice(0, 8).toUpperCase()); title.title = order.id; title.tabIndex = -1;
      heading.append(title, node('p', order.email || 'Walk-in customer')); top.append(heading, node('span', `${labels[order.status] || order.status} / ${labels[order.paymentStatus] || order.paymentStatus}`, 'status-pill')); card.append(top);
      if (order.collectionSlot) {
        const slot = order.collectionSlot;
        const badge = node('div', undefined, 'collection-slot shop-slot');
        badge.append(node('strong', 'Slot ' + slot.slot + ' / No. ' + String(slot.number).padStart(3, '0')), node('span', (slot.date||'') + ((slot.startTime || Number.isInteger(slot.startHour)) && (slot.endTime || Number.isInteger(slot.endHour)) ? ' | ' + (slot.startTime||slot.startHour+':00') + '–' + (slot.endTime||slot.endHour+':00') + ' IST' : '')));
        card.append(badge);
      }
      card.append(node('p', count + ' item' + (count===1?'':'s') + ' · Total ' + (Number.isInteger(order.quoteAmountPaise)?money(order.quoteAmountPaise):'not available'), 'selected-order-total'));
      if (order.notes) card.append(node('p', 'Student note: ' + order.notes, 'notice'));
      const actionArea = node('section', undefined, 'order-next-action'); card.append(actionArea);
      (order.trendingPrints || []).forEach(item => card.append(node('p', `Use saved shop document: ${item.title} · ${money(item.pricePaise)}`, 'operator-file')));
      const content = node('section', undefined, 'order-content');
      const fileCount = (order.files || []).length;
      content.append(node('h3', fileCount ? 'Documents to print' : 'Saved shop prints'));
      card.append(content);
      (order.files || []).forEach((file, index) => {
        const s = file.settings; const row = node('div', undefined, 'operator-file');
        row.append(node('strong', file.name));
        const specs = node('span', undefined, 'print-specs');
        const image = /\.(jpg|jpeg|png|webp|heic|heif|bmp|gif|tif|tiff)$/i.test(file.name);
        [s.copies + ' copies', s.colour === 'bw' ? 'Black & white' : 'Colour', s.sides === 'double' ? 'Double-sided' : 'Single-sided', s.size, 'Pages: ' + (s.range || 'all (' + s.pages + ')'), (s.orientation || 'portrait'), image ? (s.layout || 1) + ' image' + (s.layout === 1 ? '' : 's') + ' per side' : (s.layout || 1) + ' page' + (s.layout === 1 ? '' : 's') + ' per side'].forEach(label => specs.append(node('span', label)));
        if (s.sides === 'double') specs.append(node('span', (s.duplexEdge || 'left-right') === 'left-right' ? 'Turn left / right' : 'Turn top / bottom'));
        if (s.copies > 1 && !image) specs.append(node('span', s.collate === 'off' ? 'Group matching sheets' : 'Complete sets'));
        row.append(specs);
        row.append(node('strong', window.ShopContext?.external ? 'Use your shop printer app' : s.colour === 'colour' ? 'Canon G3770 · Canon PRINT · Colour' : 'KYOCERA Print · TASKalfa MZ3200i / 3212i · B&W', 'printer-destination'));
        const canPrepare = !preview && !order.documentsDeleted && ['accepted','printing','ready'].includes(order.status) && paid(order) && order.uid !== actor.uid && !(order.paymentPreference === 'offline' && order.status === 'accepted');
        const automation = node('details', undefined, 'automation-options');
        automation.append(node('summary', 'Print with a paired device'));
        if (/\.(pdf|png)$/i.test(file.name)) {
          const route = node('label','Suggested printer · confirm on device'); const select=node('select');
          const sideCount=printedSides(s,image);
          const threshold=largeJobThreshold();
          const choices=s.colour==='colour'?[['canon','Canon G3770 · Colour']]:[['kyocera-new','MZ3200i · Large jobs'],['kyocera-old','3212i · Small jobs']];
          choices.forEach(([value,label])=>{const option=node('option',label);option.value=value;select.append(option);});
          select.value=s.colour==='colour'?'canon':sideCount>=threshold?'kyocera-new':'kyocera-old';if(window.ShopContext?.external){select.replaceChildren(new Option('System','system'));}else{route.append(select);automation.append(route);}
          deviceControls(automation,order,index,select,sideCount);
        }
        const manual=node('section',undefined,'manual-print-options');manual.append(node('h3','Print using the shop app'));row.append(manual);
        const extra=node('details',undefined,'extra-file-options');extra.append(node('summary','Other file options'));
        if (/\.(pdf|png)$/i.test(file.name)) {
          const instruction = 'For prepared PDF: A4 · 1 copy · All pages · 1 page per side · ' + (s.orientation || 'portrait') + ' · ' + (s.sides === 'double' ? ((s.duplexEdge || 'left-right') === 'left-right' ? 'Duplex: binding left/right' : 'Duplex: binding top/bottom') : 'Single-sided') + (s.colour === 'colour' ? ' · Colour' : ' · B&W');
          manual.append(node('strong', instruction, 'prepared-print-settings'));
          if (s.colour === 'colour' && s.sides === 'double') row.append(node('span', window.ShopContext?.external ? 'Check whether your colour printer supports duplex. If not, turn sheets manually in the printer app and check both sides.' : 'Canon double-sided colour: turn paper over manually. Follow the Canon workflow and check both sides before marking ready.', 'manual-page-warning'));
          const prepared = node('button', 'Download ready-to-print PDF', 'primary-action'); prepared.disabled = !canPrepare;
          prepared.addEventListener('click', async () => { if(!confirm('This saves a local copy. Use a trusted device and delete the file after printing. Continue?'))return; prepared.disabled = true; prepared.textContent = 'Preparing PDF…'; try { await api.download(order.id, index, 'prepared-print.pdf', true); message(instruction); } catch (error) { message(error.message); } finally { prepared.disabled = !canPrepare; prepared.textContent = 'Download ready-to-print PDF'; } });
          manual.append(prepared);
        }
        if (/\.(pdf|png)$/i.test(file.name) && navigator.share && navigator.canShare) {
          const appName = window.ShopContext?.external ? 'your printer app' : s.colour === 'colour' ? 'Canon PRINT' : 'KYOCERA Print';
          const share = node('button', 'Prepare for ' + appName, 'primary-action document-share');
          let send = null;
          share.disabled = !canPrepare;
          if (share.disabled) share.title = 'Requires an active paid order. For offline orders, confirm the student is present and select Mark printing first.';
          share.addEventListener('click', async () => {
            share.disabled = true; editing = true;
            try {
              if (!send) { send = await api.preparePrintShare(order.id, index, file.name); share.textContent = 'Choose ' + appName + ' →'; }
              else { await send(); send = null; share.textContent = 'Prepare for ' + appName; message('Prepared PDF shared. In the print app use A4, 1 copy, all pages, 1 page per side; match orientation, colour and duplex shown on this card. Copies and layout are already in the PDF.'); }
            } catch (error) { send = null; share.textContent = 'Prepare for ' + appName; if (error.name !== 'AbortError') message(error.message); }
            finally { share.disabled = !canPrepare; if (!send) editing = false; }
          });
          manual.insertBefore(share, manual.querySelector('button'));
          const pdfButton=manual.querySelector('button:not(.document-share)');if(pdfButton){pdfButton.className='secondary-action';extra.append(pdfButton);}
        }
        if (file.pageCountSource === 'manual') row.append(node('strong', 'Student-entered page count: ' + s.pages + ' — check the file before printing.', 'manual-page-warning'));
        const download = node('button', preview ? 'Preview file unavailable' : '↓ Download document', 'secondary-action document-download'); download.disabled = !canPrepare;
        if (order.documentsDeleted || order.status === 'collected') { download.disabled = true; download.textContent = 'File deleted after collection'; }
        download.addEventListener('click', async () => { if(!confirm('Save the original on this device? Delete the local copy after printing.'))return; download.disabled = true; download.textContent = 'Downloading…'; try { await api.download(order.id, index, file.name); acknowledge(order); card.classList.remove('new-order'); card.querySelector('.new-order-badge')?.remove(); } catch (error) { message(error.message); } finally { download.disabled = !canPrepare; download.textContent = '↓ Download document'; } }); extra.append(download);
        if (/\.(pdf|png|jpe?g|webp)$/i.test(file.name)) {
          const print = node('button', 'Preview prepared PDF ↗', 'secondary-action document-print'); print.disabled = /\.(pdf|png)$/i.test(file.name) ? !canPrepare : preview || order.documentsDeleted || order.status === 'collected';
          print.addEventListener('click', async () => {
            print.disabled = true; print.textContent = 'Opening…';
            try { await api.openForPrint(order.id, index, file.name); acknowledge(order); card.classList.remove('new-order'); card.querySelector('.new-order-badge')?.remove(); }
            catch (error) { message(error.message); }
            finally { print.disabled = false; print.textContent = 'Preview prepared PDF ↗'; }
          }); extra.append(print);
        }
        row.append(extra);if(automation.childElementCount>1)row.append(automation);
        content.append(row);
      });
      content.append(node('p', `Pickup: ${order.pickupTime ? new Date(order.pickupTime).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST' : 'When ready'}`, 'order-key-details'));
      if (order.uid === actor.uid) { card.append(node('p', 'This is your student order. Another authorized operator must handle its payment and status.', 'notice')); detail.append(card); return; }
      if (['collected', 'cancelled'].includes(order.status)) { detail.append(card); return; }
      paymentReview(actionArea, order);
      if ((order.paymentPreference === 'offline' || !declarationMode) && order.reviewStatus === 'approved' && order.paymentStatus === 'unpaid' && !order.providerOrderId && !['cancelled','collected'].includes(order.status)) {
        const cash = node('form', undefined, 'operator-action setting-grid'); const received = inputField(cash, 'Cash received at counter (Rs)', 'number'); received.step = '0.01'; received.required = true; received.min = '1';
        const noUpi = order.lockedAmountPaise ? checkField(cash, 'I checked the recipient account: no UPI transfer was received for this order.') : null;
        const checked = checkField(cash, 'I have received the full cash amount.'); submitButton(cash, 'Confirm cash received');
        const studentPresent = order.offlineNumber ? checkField(cash, 'The student is present and I matched their offline identification number.') : null;
        cash.addEventListener('submit', event => {
          event.preventDefault();
          if (!checked.checked || (noUpi && !noUpi.checked) || (studentPresent && !studentPresent.checked)) { message('Confirm receipt, any required UPI check, and the student identification before saving cash payment.'); return; }
          act(order, 'cash', { amountPaise: Math.round(Number(received.value) * 100), receiptChecked: checked.checked, noUpiReceived: noUpi ? noUpi.checked : true, studentPresent: studentPresent ? studentPresent.checked : true });
        }); actionArea.append(cash);
      }
      const next = { accepted: 'printing', printing: 'ready', ready: 'collected' }[order.status];
      const collectionPin = next === 'collected' && order.guestOrder ? inputField(actionArea,'Customer pickup PIN (6 digits)') : null;
      if(collectionPin){collectionPin.inputMode='numeric';collectionPin.pattern='[0-9]{6}';collectionPin.maxLength=6;collectionPin.autocomplete='off';}
      const pagesCheck = next === 'printing' && (order.files || []).some(file => file.pageCountSource === 'manual') ? checkField(actionArea, 'I checked the student-entered page counts in the documents. If they differ, contact the student before printing.') : null;
      const studentPresent = next === 'printing' && paid(order) && order.paymentPreference === 'offline' ? checkField(actionArea, 'The student is present and I matched their offline identification number before printing.') : null;
      if (next === 'collected') addHandover(order,actionArea,collectionPin);
      else if (next) { const button = node('button', { printing: 'Mark printing', ready: 'Mark ready to collect' }[next], 'primary-action status-action'); button.disabled = (next === 'printing' && !['paid','declared_paid'].includes(order.paymentStatus)); button.addEventListener('click', () => { if (pagesCheck && !pagesCheck.checked) { message('Check the page counts in the downloaded documents first.'); pagesCheck.focus(); return; } if (studentPresent && !studentPresent.checked) { message('Confirm the student is present and match their offline identification number before printing.'); studentPresent.focus(); return; } act(order, 'status', { status: next, pagesChecked: pagesCheck?.checked === true, studentPresent: studentPresent?.checked === true }); }); actionArea.append(button); }
      if (['submitted', 'accepted'].includes(order.status) && order.paymentStatus === 'unpaid' && !order.lockedAmountPaise && !order.providerOrderId) {
        const cancel = node('button', 'Cancel unprinted order', 'quiet');
        cancel.addEventListener('click', () => { if (window.confirm('Cancel this unprinted order? The student will see it as cancelled.')) act(order, 'status', { status: 'cancelled' }); }); actionArea.append(cancel);
      }
      detail.append(card);
    });
    selectOrder(selectedOrderId);
  }
  async function load(manual = false) {
    if (!allowed) return;
    if (loading) { if (manual) message('A refresh is already running…'); return; }
    loading = true;
    const version = actionVersion;
    const button = $('#operator-refresh'); button.disabled = true; button.textContent = 'Refreshing…'; button.setAttribute('aria-busy', 'true');
    try {
      if (!preview) {
        const results = await Promise.allSettled([earningsPage ? Promise.resolve() : refreshShop(), api.operatorOrders()]);
        if (results[1].status === 'rejected') throw results[1].reason;
        if (busy || version!==actionVersion || editing) return;
        applyLatestOrders(results[1].value.orders);
      }
      render();
      if (manual) message(shopError && !earningsPage ? 'Orders updated. Shop status unavailable: ' + shopError : 'Updated just now.');
    } catch (error) { message('Could not load orders: ' + error.message); }
    finally { loading = false; button.disabled = false; button.textContent = 'Refresh'; button.removeAttribute('aria-busy'); }
  }
  $('#operator-refresh').addEventListener('click', async () => {
    if (busy) { message('Your update is being saved. Refresh after it finishes.'); return; }
    editing = false;
    await (allowed ? load(true) : start());
  });
  ['#queue-search','#queue-slot','#queue-number','#queue-date'].forEach(id=>$(id)?.addEventListener('input',()=>render()));
  $('#queue-clear')?.addEventListener('click',()=>{['#queue-search','#queue-slot','#queue-number','#queue-date'].forEach(id=>$(id).value='');render();});
  document.querySelectorAll('[data-filter]').forEach(button => button.addEventListener('click', () => { if (busy) return; setFilter(button.dataset.filter); render(); }));
  async function start() {
    if (preview) {
      shop = { acceptingOrders: true };
      actor = { uid: 'preview-operator' }; allowed = true;
      $('#operator-email').textContent = 'Operator preview';
      $('#operator-banner').textContent = 'PREVIEW ONLY · Sample orders and payments. Changes stay here.';
      orders = [{ id: 'PREVIEW-1042', uid: 'preview-student', email: 'Example student', status: 'ready', paymentStatus: 'pending_verification', reviewStatus: 'approved', lockedAmountPaise: 6000, quoteAmountPaise: 6000, notes: '', manualPayment: { claimId: 'preview-claim', amountPaise: 6000, reference: 'DEMO12345678', payee: { name: 'Example recipient', upiId: 'example-only' } }, files: [{ name: 'Example assignment.pdf', settings: { copies: 1, pages: 12, colour: 'bw', sides: 'double', size: 'A4', range: '' } }] }];
    } else {
      try {
        actor = await window.KitswAuth.current();
        if (!actor?.emailVerified) { $('#operator-banner').textContent = 'Log out and sign in with your verified shop email.'; render(); return; }
        $('#operator-email').textContent = actor.email;
        const access = await api.me(); allowed = access.isOperator === true;
        const adminLink=document.getElementById('operator-admin-link');if(adminLink)adminLink.hidden=!access.isAdmin||!!window.ShopContext?.external;
        const qrLink=$('.customer-qr-link');if(qrLink){qrLink.hidden=!allowed;if(!window.ShopContext?.external)qrLink.href='shop-home.html?shop=kitsw';}
        if(!allowed){$('#operator-banner').textContent='This account does not have access to this counter. Log out and use the assigned shop email.';render();return;}
        setupDevices();
        if (api.configuration) { const configuration = await api.configuration(); declarationMode = configuration.paymentMode === 'self_declared'; }
        const paymentCount = $('#count-payments');
        if (paymentCount) paymentCount.closest('.panel').hidden = declarationMode;
        const pendingFilter = $('[data-filter=pending]');
        if (pendingFilter) pendingFilter.hidden = declarationMode;
        if (declarationMode && $('.sidebar-note strong')) { $('.sidebar-note strong').textContent = 'Print. Prepare. Hand over.'; $('.sidebar-note p').textContent = 'Students confirm payment before new orders arrive. Declared paid means student-confirmed, not bank-verified. No payment approval step is needed.'; }
        $('#operator-banner').hidden = allowed;
        $('#operator-banner').textContent = allowed ? 'Shop workspace ready.' : 'This account is not assigned to this shop.';
      } catch (error) { $('#operator-banner').textContent = error.message || 'Operator service unavailable. Server setup is required.'; }
    }
    try { await load(); } catch (error) { message(error.message); } render();
  }
  let shop = null;
  let shopError = '';
  let savingShop = false;
  async function refreshShop() {
    try {
      if (typeof api.shop !== 'function') throw Error('This page has an older app script. Reload the page with Ctrl + F5.');
      const state = await api.shop();
      if (typeof state.acceptingOrders !== 'boolean') throw Error('The server returned an invalid shop status.');
      shop = state; shopError = '';
    } catch (error) { shop = null; shopError = error.message || 'Connection failed. Use Refresh to retry.'; }
    renderShop();
  }
  function renderShop() {
    if (!$('#shop-status') || !$('#shop-status-detail') || !$('#shop-toggle')) return;
    $('#shop-status').dataset.state = !shop ? 'unknown' : shop.acceptingOrders ? 'open' : 'paused';
    if (!shop) { $('#shop-status').textContent = 'Shop availability unavailable'; $('#shop-status-detail').textContent = shopError || (allowed ? 'Checking the shop connection. Use Refresh to retry.' : 'Sign in with an authorized shop account to manage availability.'); $('#shop-toggle').disabled = true; $('#shop-toggle').textContent = 'Use Refresh to reconnect'; return; }
    $('#shop-status').textContent = shop.acceptingOrders ? 'Open - accepting orders' : 'Busy - new orders paused';
    $('#shop-toggle').textContent = shop.acceptingOrders ? 'Pause new orders' : 'Resume accepting orders';
    $('#shop-toggle').disabled = !allowed || busy || savingShop;
    $('#shop-status-detail').textContent = shop.acceptingOrders ? 'Customers can place orders now.' : 'Customers can still track and pay for existing orders.';
  }
  const shopToggle = $('#shop-toggle');
  if (shopToggle) shopToggle.addEventListener('click', async () => {
    if (!allowed || busy || savingShop || !shop) return;
    savingShop = true;
    shopToggle.disabled = true;
    try { shop = preview ? { acceptingOrders: !shop.acceptingOrders } : await api.setShop(!shop.acceptingOrders); message(preview ? 'PREVIEW: shop availability changed locally.' : 'Shop availability updated for students.'); }
    catch (error) { message(error.message); }
    finally { savingShop = false; renderShop(); }
  });
  start().then(() => { renderShop(); scheduleEarningsTransition(); });
  // Fetch new approvals without erasing a receipt review being edited.
  let editing = false, polling = false;
  $('#operator-orders')?.addEventListener('input', () => { editing = true; });
  // Refresh explicitly discards an unfinished local entry; background polling preserves it.
  setInterval(async () => {
    if (preview || !allowed || busy || loading || polling || document.hidden) return;
    polling = true;
    const version=actionVersion;
    try {
      if (!earningsPage && !savingShop) await refreshShop();
      const latest = (await api.operatorOrders()).orders;
      if(version!==actionVersion)return;
      if (editing && !busy) {
        const fresh = observeOrders(latest, false);
        if (fresh && $('#queue-updates')) { $('#queue-updates').hidden = false; $('#queue-updates').textContent = 'New orders have arrived. Finish this entry, then refresh to see them.'; }
        return;
      }
      if (!busy && !editing && !loading && JSON.stringify(latest) !== JSON.stringify(orders)) { applyLatestOrders(latest); render(); }
    } catch { message('Could not refresh approvals. Use Refresh to retry.'); }
    finally { polling = false; }
  }, 10000);
})();
