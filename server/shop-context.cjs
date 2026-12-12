const { AsyncLocalStorage } = require('node:async_hooks');
const context = new AsyncLocalStorage();
const current = () => context.getStore();
const external = () => Boolean(current()?.profile && current().profile.id !== 'kitsw');
const fail = (httpStatus,message) => Object.assign(Error(message),{httpStatus});
function shopId(value) {
  if (value === undefined || value === 'kitsw') return 'kitsw';
  if (typeof value !== 'string' || !/^[a-z][a-z0-9-]{2,39}$/.test(value)) throw fail(400,'Invalid shop link. Scan the shop QR code again.');
  return value;
}
function operator(token) {
  if (!external()) return null;
  const owner=current().profile;
  return token?.email_verified === true && !!token.uid && token.uid === owner.ownerUid &&
    !!owner.ownerEmail && owner.ownerEmail.toLowerCase()===token.email?.toLowerCase() &&
    !require('./access-roles.cjs').isStaff(token) && !/@kitsw\.ac\.in$/i.test(token.email);
}
function scopedStorage(bucket,id) {
  if (id==='kitsw') return bucket;
  shopId(id);
  const path = value => {
    if(typeof value!=='string'||!value.startsWith('student-uploads/')||value.split('/').some(p=>!p||p==='.'||p==='..')||/[\\\u0000-\u001f]/.test(value)) throw fail(400,'Invalid document path.');
    return 'shops/'+id+'/'+value;
  };
  return {check:()=>bucket.check(),upload:(p,b)=>bucket.upload(path(p),b),file:(p,o)=>bucket.file(path(p),o),remove:paths=>bucket.remove(paths.map(path))};
}
// Each operation resolves its request-local dependencies. No mutable global shop selection.
function proxy(fallback,key) {
  return new Proxy({}, { get:(_,name)=>{
    const target=current()?.[key]||fallback;
    const value=target?.[name]; return typeof value==='function'?value.bind(target):value;
  }});
}
module.exports={current,external,operator,shopId,scopedStorage,proxy,run:(value,fn)=>context.run(value,fn),fail};
