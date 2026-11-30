// Bound only setup requests. Timeout never means a transaction failed and
// never triggers payment, signing, rebroadcast or a replacement invoice.
export function boundedSetupRequests(api,{timeoutMs=30000}={}){
  return async(route,data)=>{
    const controller=new AbortController();let timer;
    const error=Object.assign(Error('核验请求超时。稍后继续只恢复原开通记录，不会重复付款或购买。'),{code:'SETUP_REQUEST_TIMEOUT'});
    try{return await Promise.race([Promise.resolve().then(()=>api(route,data,{signal:controller.signal})),new Promise((_,reject)=>{timer=setTimeout(()=>{reject(error);controller.abort()},timeoutMs)})])}
    finally{clearTimeout(timer)}
  };
}
