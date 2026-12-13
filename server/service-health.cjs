function registerHealth(app, ready) {
  // Render checks whether this process can serve the website. Storage readiness
  // gates order APIs separately: restarting the process cannot restore a paused project.
  app.get('/healthz', (req, res) => res.set('Cache-Control', 'no-store').status(200).json({ status: 'alive' }));
  app.get('/readyz', (req, res) => res.set('Cache-Control', 'no-store').status(ready() ? 200 : 503).json({ status: ready() ? 'ready' : 'reconnecting' }));
}
function storageDiagnostic(error) {
  const code = String(error?.code || '');
  if (code === 'unsafe-bucket-settings') return 'Bucket must be private with a maximum file size of 25 MB.';
  if (['401', '403'].includes(code)) return 'Storage authorization failed. Check the server secret key and project.';
  if (['400', '404'].includes(code)) return 'Check that the Supabase project is active and the configured private bucket exists.';
  return 'Check Supabase project status, server storage configuration and network access.';
}
// Called periodically, including after a successful startup. Never overlap checks.
function readinessProbe({ check, changed, failed }) {
  let pending = false;
  return async () => {
    if (pending) return;
    pending = true;
    try { await check(); changed(true); }
    catch (error) { changed(false); failed(error); }
    finally { pending = false; }
  };
}
function availableWithoutStorage(method, path) {
  if (method === 'GET') return /^\/operator\/orders\/[a-f0-9-]{36}\/mobile-print\/[0-9]$/.test(path) || ['/operator/print-devices','/me','/orders','/operator/orders','/shop','/admin/overview','/admin/audit','/trending-prints'].includes(path);
  return method === 'POST' && (/^\/operator\/orders\/[a-f0-9-]{36}\/mobile-print\/[0-9]\/cancel$/.test(path) || /^\/operator\/print-devices\/[a-f0-9]{64}\/revoke$/.test(path) || ['/shop','/admin/shop'].includes(path) || /^\/operator\/orders\/[a-f0-9-]{36}\/status$/.test(path));
}
module.exports = { registerHealth, storageDiagnostic, readinessProbe, availableWithoutStorage };
