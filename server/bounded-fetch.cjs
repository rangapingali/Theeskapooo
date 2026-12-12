// Bound connection AND body reads; keep the caller's cancellation signal intact.
function boundedFetch(input, options = {}) {
  const timeout = AbortSignal.timeout(60000);
  const inherited = options.signal || (input instanceof Request ? input.signal : null);
  return fetch(input, { ...options, signal: inherited ? AbortSignal.any([inherited, timeout]) : timeout });
}
module.exports = { boundedFetch };
