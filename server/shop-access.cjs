const scope=require('./shop-context.cjs');
function registryPath(path){return /^\/(my-shops|shop-applications|shop-qr(?:\/|$)|admin\/shops(?:\/|$))/.test(path);}
function authorizeIdentity(token,path){
 if(!token)throw scope.fail(401,'Your private session expired. Scan the shop QR code again.');
 if(token.guest){if(!scope.external())throw scope.fail(403,'KITSW requires a college account.');if(registryPath(path))throw scope.fail(403,'Shop owners must sign in with a verified email.');return;}
 if(!token.email_verified)throw scope.fail(403,'Verify your email before continuing.');
 if(scope.external()&&!registryPath(path)&&!scope.operator(token))throw scope.fail(403,'Sign in to the assigned shop or use the customer QR.');
 if(scope.external()&&/^\/(uploads|orders|payment-drafts)(?:\/|$)/.test(path))throw scope.fail(403,'Use the customer QR for guest orders.');
 if(!scope.external()&&!registryPath(path)&&path!=='/me'&&!/^[^\s@]+@kitsw\.ac\.in$/i.test(token.email||'')&&!require('./access-roles.cjs').isStaff(token))throw scope.fail(403,'A verified KITSW college email is required.');
}
module.exports={registryPath,authorizeIdentity};
