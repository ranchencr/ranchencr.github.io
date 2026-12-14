/* Pro 权限（原型）。用法：const p = await Plan.get(); if (Plan.can(p,'custom_domain')) ...
   没登录、没配置云、或者 cloud/pro.sql 还没运行时，一律当免费版。 */
(function(){
const FREE={plan:'free',name:'免费',limits:{storage_mb:500,extra_cols:0,scenes:'base',custom_domain:false,show_badge:true,book_discount:0},used_mb:0};
// 免费版能用的小人场景；其余场景是 Pro 才有（名字和 lib/mine.js 的 SCN 一致）
const BASE_SCENES=['tree','sky','ground','think','photo','write','rest','rest2','coffee','subway','airport','rain','snow'];
async function get(){
  const C=window.CLOUD||{};let ses=null;try{ses=JSON.parse(localStorage.getItem('ontheroad-session'))}catch(e){}
  if(!(C.url&&C.anonKey&&ses&&ses.access_token))return FREE;
  try{const r=await fetch(C.url+'/rest/v1/rpc/my_plan',{method:'POST',headers:{apikey:C.anonKey,Authorization:'Bearer '+ses.access_token,'Content-Type':'application/json'},body:'{}'});
    return r.ok?(await r.json())||FREE:FREE}catch(e){return FREE}}
function can(p,what,n){const L=(p||FREE).limits;
  switch(what){
    case 'upload_mb':return (p.used_mb||0)+(n||0)<=L.storage_mb;       // 还能不能再传 n MB
    case 'extra_col':return (n||0)<L.extra_cols;                        // 已开 n 个可选栏目，还能不能再开
    case 'scene':return L.scenes==='all'||BASE_SCENES.includes(n);      // 某个小人场景
    case 'hide_badge':return !L.show_badge;
    default:return !!L[what]}}
window.Plan={get,can,FREE,BASE_SCENES};
})();
