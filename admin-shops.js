(() => {
  const $ = id => document.getElementById(id);
  const list = $('admin-shops-list'), notice = $('admin-shops-status');
  const filters = { pending: 'Pending', active: 'Approved', suspended: 'Paused', rejected: 'Returned' };
  const actions = { approve: 'Approve shop', reject: 'Request changes', suspend: 'Pause shop', reactivate: 'Reactivate shop' };
  const days = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  let shops = [], selected = 'pending', busy = false, user;
  function node(tag, text, cls = '') {
    const n = document.createElement(tag);
    n.className = cls;
    n.textContent = text;
    return n;
  }
  function button(text, cls, click) {
    const b = node('button', text, cls);
    b.type = 'button';
    b.onclick = click;
    return b;
  }
  async function api(path, body) {
    const r = await fetch('/api/' + path, {
      headers: { Authorization: 'Bearer ' + await user.getIdToken(), 'Content-Type': 'application/json' },
      cache: 'no-store', signal: AbortSignal.timeout(30000),
      method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined
    });
    const data = await r.json().catch(() => null);
    if (!r.ok || !data) throw Error(data?.error || 'Unable to load applications. Try again.');
    return data;
  }
  function review(shop, decision, panel) {
    const p = decision === 'approve' && shop.pendingRevision || shop;
    const reasonRequired = ['reject','suspend'].includes(decision);
    const form = node('form', '', 'review-panel account-form');
    const label = node('label', reasonRequired ? (decision === 'reject' ? 'Tell the owner what to correct' : 'Reason for pausing') : 'I checked the shop owner and this UPI recipient.');
    const field = node(reasonRequired ? 'textarea' : 'input', '');
    field.required = true;
    if (reasonRequired) { field.maxLength = 500; field.minLength = 5; label.append(field); }
    else { field.type = 'checkbox'; label.className = 'consent'; label.prepend(field); }
    const confirm = node('button', actions[decision], reasonRequired ? 'danger-action' : 'primary-action');
    form.append(node('strong', p.name + ' · ' + p.payeeName + ' · ' + p.upiId), label, confirm,
      button('Cancel', 'secondary-action', () => panel.replaceChildren()));
    panel.replaceChildren(form);
    field.focus();
    form.onsubmit = e => {
      e.preventDefault();
      if (busy || !form.reportValidity()) return;
      load({path:'admin/shops/' + encodeURIComponent(shop.id) + '/review', body:{
        decision, reason: reasonRequired ? field.value.trim() : '',
        version: shop.version, revisionVersion: shop.pendingRevision?.version || null
      }, name:p.name});
    };
  }
  function card(shop) {
    const p = shop.pendingRevision || shop;
    const article = node('article', '', 'account-card');
    const head = node('div','','account-card-head');
    head.append(node('h2',p.name), node('span', shop.pendingRevision ? 'Update pending' : filters[shop.status], 'account-badge '+shop.status));
    const details = node('dl','','account-detail-grid');
    for (const [title, value] of [
      ['Owner',p.ownerName+' · '+p.ownerEmail],['Contact',p.phone],
      ['Location',[p.address,p.city,p.state,p.pincode].join(', ')],['Shop link',p.id],
      ['Hours (IST)',p.open+' – '+p.close+((p.closedDays||[]).length?' · Closed '+p.closedDays.map(i=>days[i]).join(', '):' · Every day')],
      ['A4 prices','B&W ₹'+p.rates.bw+' · Colour ₹'+p.rates.colour+' · Urgent +₹'+p.rates.priority]
    ]) {
      const pair=node('div','');
      pair.append(node('dt',title),node('dd',value));
      details.append(pair);
    }
    article.append(head, details, node('p','UPI recipient · '+p.payeeName+' · '+p.upiId,'recipient'));
    if (shop.pendingRevision) article.append(node('p','Current recipient · '+shop.payeeName+' · '+shop.upiId));
    if (shop.reviewNote) article.append(node('p',shop.reviewNote));
    const controls=node('div','','account-tools'), panel=node('div','');
    const choices = shop.status==='suspended'?['reactivate']:shop.status==='pending'||shop.pendingRevision?['approve','reject']:shop.status==='active'?['suspend']:[];
    for(const decision of choices) controls.append(button(actions[decision],['approve','reactivate'].includes(decision)?'primary-action':'secondary-action',()=>review(shop,decision,panel)));
    if (choices.length) article.append(controls,panel);
    return article;
  }
  function render() {
    const matches = key => shops.filter(s => (s.pendingRevision && s.status!=='suspended'?'pending':s.status) === key);
    const q = $('shop-search').value.trim().toLowerCase();
    $('shop-filters').replaceChildren(...Object.entries(filters).map(([key,title]) => {
      const b=button(title+' · '+matches(key).length,'secondary-action',()=>{selected=key;render();});
      b.setAttribute('aria-pressed',String(selected===key));
      return b;
    }));
    const visible=matches(selected).filter(s=>[s.id,s.name,s.ownerName,s.ownerEmail,s.city,s.phone,s.pendingRevision?.name].join(' ').toLowerCase().includes(q));
    list.replaceChildren(...visible.map(card));
    if(!visible.length)list.append(node('p',q?'No matching shops.':'No shops in this view.','account-card empty-state'));
  }
  async function load(change) {
    if(busy)return;
    busy=true;
    const area=$('review-area');
    area.inert=true;
    notice.dataset.error='false';
    notice.textContent=change?'Saving decision…':'Checking access…';
    let saved=false;
    try {
      user=await window.KitswAuth.current();
      if(!user?.emailVerified || !(await api('me')).isAdmin)throw Error('Sign in with the assigned administrator email.');
      if(change){await api(change.path,change.body);saved=true;}
      shops=(await api('admin/shops')).shops.sort((a,b)=>b.updatedMs-a.updatedMs);
      $('admin-email').textContent=user.email;
      $('admin-login').hidden=true;
      area.hidden=false;
      render();
      notice.textContent=change?'Decision saved for '+change.name+'.':'';
    } catch(e) {
      area.hidden=true;
      shops=[];
      list.replaceChildren();
      $('admin-login').hidden=false;
      notice.dataset.error='true';
      notice.textContent=(saved?'Decision saved. Reload to see the latest list. ': '')+e.message;
      notice.append(button('Reload','secondary-action',()=>load()));
    } finally {
      area.inert=false;
      busy=false;
      if(change)notice.scrollIntoView?.({block:'nearest'});
    }
  }
  $('shop-search').oninput=render;
  $('admin-shops-refresh').onclick=()=>load();
  load();
})();
