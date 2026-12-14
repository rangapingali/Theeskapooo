window.OrderService = (() => {
  const shopUrl=path=>window.ShopContext?.api(path)||path;
  const authHeaders=async user=>user.isGuest?{}:{Authorization:'Bearer '+await user.getIdToken()};
  async function readResponse(response, fallback) {
    const data = await response.json().catch(() => null);
    if (!response.ok) throw Error(data?.error || fallback);
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('The server is starting or returned an unexpected response. Keep this page open and retry; do not repeat a payment.');
    return data;
  }
  // Same-origin API. Use the Node server for live orders; Live Server supports preview only.
  async function request(path, options = {}) {
    const user = await window.KitswAuth.current();
    if (!user?.emailVerified) throw Error('Sign in with a verified college email to continue.');
    const token = await user.getIdToken();
    let response;
    try { response = await fetch(shopUrl('/api' + path), {
      cache: 'no-store', ...options, headers: { 'Content-Type': 'application/json', ...(user.isGuest?{}:{Authorization:`Bearer ${token}`}) },
      signal: AbortSignal.timeout(30000)
    }); } catch { throw Error('Connection interrupted. Your saved orders are safe. Reconnect and refresh before repeating an order or payment.'); }
    return readResponse(response, 'The order service is unavailable. Please try again later.');
  }
  async function configuration() {
    const unavailable = { ordersEnabled: false, paymentsEnabled: false, backendUnavailable: true };
    try {
      const response = await fetch(shopUrl('/api/config'), { cache: 'no-store', signal: AbortSignal.timeout(10000) });
      if (!response.ok) return unavailable;
      const config = await response.json();
      return typeof config.ordersEnabled === 'boolean' ? config : unavailable;
    } catch { return unavailable; }
  }
  async function upload(files, orderId, onProgress) {
    const user = await window.KitswAuth.current();
    if (!user?.emailVerified) throw Error('Please verify your college email first.');
    const uploaded = [];
    for (let i = 0; i < files.length; i++) {
      const item = files[i];
      onProgress(i + 1, files.length, 0);
      let response;
      try { response = await fetch(shopUrl('/api/uploads/' + encodeURIComponent(orderId) + '/' + encodeURIComponent(item.id)), {
        method: 'POST', headers: { ...await authHeaders(user), 'Content-Type': 'application/octet-stream', 'X-Document-Name': encodeURIComponent(item.file.name), 'X-File-Size': String(item.file.size) },
        body: item.file, signal: AbortSignal.timeout(120000)
      }); } catch { throw Error('Upload connection interrupted. Your files and settings stay here. Retry to continue the same checkout.'); }
      const data = await readResponse(response, 'Document upload failed. Please retry.');
      if (typeof data.path !== 'string') throw Error('Upload was not confirmed by the server. Keep your files selected and retry.');
      if (data.pageCountSource !== 'manual' && data.pages !== item.settings.pages) throw Error('The verified page count differs from the preview. Select this file again before ordering.');
      uploaded.push({ name: item.file.name, size: item.file.size, path: data.path, settings: { ...item.settings }, pageCountSource: data.pageCountSource || 'automatic' });
      onProgress(i + 1, files.length, 100);
    }
    return uploaded;
  }

  let checkoutScript;
  function loadCheckout() {
    if (window.Razorpay) return Promise.resolve();
    if (!checkoutScript) checkoutScript = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = resolve;
      script.onerror = () => { script.remove(); checkoutScript = null; reject(Error('Payment checkout could not load. Please retry.')); };
      document.head.append(script);
    });
    return checkoutScript;
  }
  async function pay(orderId) {
    const checkout = await request(`/orders/${encodeURIComponent(orderId)}/checkout`, { method: 'POST', body: '{}' });
    await loadCheckout();
    return new Promise((resolve, reject) => {
      const widget = new window.Razorpay({
        key: checkout.keyId, order_id: checkout.providerOrderId, amount: checkout.amount,
        currency: 'INR', name: checkout.merchantName, description: 'THEESKAPOOO print order',
        theme: { color: '#214f3c' },
        handler: async result => {
          try { resolve(await request(`/orders/${encodeURIComponent(orderId)}/verify-payment`, { method: 'POST', body: JSON.stringify(result) })); }
          catch { reject(Error('Payment confirmation is pending. Do not pay again yet; refresh My orders to check the server-confirmed status.')); }
        },
        modal: { ondismiss: () => resolve({ status: 'pending', message: 'Checkout closed. Refresh orders before retrying a payment.' }) }
      });
      widget.on('payment.failed', () => reject(Error('Payment failed or was declined. Refresh your order before retrying.')));
      widget.open();
    });
  }
  async function documentBlob(orderId, index, printPreview = false, prepared = false, signal) {
    const user = await window.KitswAuth.current();
    if (!user?.emailVerified) throw Error('Sign in with your operator account first.');
    const response = await fetch(shopUrl('/api/operator/orders/' + encodeURIComponent(orderId) + '/files/' + index + (prepared ? '?prepared=1' : printPreview ? '?printPreview=1' : '')), {
      headers: { Authorization: 'Bearer ' + await user.getIdToken() }, cache: 'no-store', signal: signal || AbortSignal.timeout(120000)
    });
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      if (response.status === 429) throw Error('Too many requests. Wait a minute and try again.');
      if (response.status === 401) throw Error('Your session expired. Sign in again to print.');
      if (response.status >= 500 && response.status !== 503) throw Error('The document service is unavailable. Try again shortly.');
      throw Error(data?.error || 'Document could not be opened. Refresh the order and try again.');
    }
    return response.blob();
  }
  async function download(orderId, index, name, prepared = false) {
    const url = URL.createObjectURL(await documentBlob(orderId, index, false, prepared));
    const link = document.createElement('a'); link.href = url; link.download = name; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  async function preparePrintShare(orderId, index, name) {
    const types = { pdf: 'application/pdf', png: 'image/png' };
    const type = types[name.split('.').pop().toLowerCase()];
    if (!type) throw Error('Use PDF or PNG for mobile printing.');
    if (!navigator.share || !navigator.canShare) throw Error('File sharing is unavailable in this browser. Use Download document and open it in the printer app.');
    const blob = await documentBlob(orderId, index, false, true);
    const safeName = 'prepared-print.pdf';
    let file = new File([blob], safeName, { type: 'application/pdf' });
    if (!navigator.canShare({ files: [file] })) throw Error('This phone cannot share this file. Use Download document and open it in the printer app.');
    const expires = Date.now() + 120000;
    const release=setTimeout(()=>{file=null;},120000);
    // Call on a SECOND tap: network fetches can consume Android's transient activation.
    // Sharing does not prove the document printed, so it never changes order status.
    return () => {
      if (!file || Date.now() >= expires) throw Error('Prepared file expired. Prepare it again before sharing.');
      const shared=file; file=null; clearTimeout(release);
      return navigator.share({ files: [shared] });
    };
  }
  async function printPreviewPdf(orderId, index, name, signal) {
    const ext = name.split('.').pop().toLowerCase();
    const types = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
    if (!types[ext]) throw Error('Download this format and print it using its usual application.');
    const blob = await documentBlob(orderId, index, ext !== 'pdf', ['pdf','png'].includes(ext), signal);
    // Reject login pages, empty bodies and interrupted transfers before creating a viewer.
    if (blob.type.split(';')[0] !== 'application/pdf' || await blob.slice(0,5).text() !== '%PDF-' ||
        !(await blob.slice(-1024).text()).trimEnd().endsWith('%%EOF')) {
      throw Error('The prepared PDF is incomplete or invalid. Try again.');
    }
    return blob;
  }
  const post = (path, body) => request(path, { method: 'POST', body: JSON.stringify(body) });
  return {
    configuration, upload, pay, download, printPreviewPdf, preparePrintShare,
    printDevices: () => request('/operator/print-devices'),
    pairDevice: label => post('/operator/print-devices/pairing',{label}),
    revokeDevice: device => post('/operator/print-devices/'+encodeURIComponent(device)+'/revoke',{}),
    printStatus: (id,index) => request('/operator/orders/'+encodeURIComponent(id)+'/mobile-print/'+index),
    cancelPrint: (id,index) => post('/operator/orders/'+encodeURIComponent(id)+'/mobile-print/'+index+'/cancel',{}),
    mobilePrint: (id,index,printer,studentPresent,device,largeConfirmed) => post('/operator/orders/'+encodeURIComponent(id)+'/mobile-print/'+index,{printer,studentPresent,device,largeConfirmed,automatic:true}),
    preparePayment: body => post('/payment-drafts', body),
    declarePayment: id => post(`/orders/${encodeURIComponent(id)}/declare-payment`, { paymentDeclared: true }),
    shop: () => request('/shop'),
    setShop: acceptingOrders => post('/shop', { acceptingOrders }),
    me: () => request('/me'),
    manualInstructions: id => post(`/orders/${encodeURIComponent(id)}/manual-instructions`, {}),
    submitManualPayment: (id, reference) => post(`/orders/${encodeURIComponent(id)}/manual-payment`, { reference }),
    operatorOrders: () => request('/operator/orders'),
    operatorAction: (id, action, body) => post(`/operator/orders/${encodeURIComponent(id)}/${action}`, body),
    trendingPrints: () => request('/trending-prints'),
    addTrendingPrint: body => post('/operator/trending-prints', body),
    updateTrendingPrint: (id, body) => request(`/operator/trending-prints/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(body) }),
    removeTrendingPrint: id => request(`/operator/trending-prints/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    list: () => request('/orders'), create: body => post('/orders', body)
  };
})();
