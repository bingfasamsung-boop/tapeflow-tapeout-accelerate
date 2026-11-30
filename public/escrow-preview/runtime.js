window.TAPEFLOW_API_BASE='https://api.tapeflow.world/escrow-api/api';
window.TAPEFLOW_CANONICAL_REDIRECT=false;
(function(){const target=(function canonicalEntryUrl(href){
  const url=new URL(href);
  if(url.origin!=='https://tapeflow.katiemia543789.chatgpt.site'||!/^\/escrow(?:-preview)?(?:\/(?:index\.html)?)?$/.test(url.pathname))return null;
  return new URL(url.pathname+url.search+url.hash,'https://tapeflow.world').href;
})(window.location.href);if(target){window.TAPEFLOW_CANONICAL_REDIRECT=true;window.location.replace(target)}})();
