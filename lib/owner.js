/* 主站 + 创作者后台：Ran 在后台（make.html?login）加的照片和文字存在 Supabase，
   主站打开时把它们并进 build.py 生成的数据（D），再照常渲染。
   - 新照片离已有地点 40 km 内就归到那个地点（地图、年份栏、地点画廊自动更新），否则建新地点
   - 画廊：后台标了“放进画廊”的照片和原来的一起按日期排，只留最新 6 张
   - 上次读到的内容缓存在本机，下次先用缓存，服务器慢也不卡（最多等 2.5 秒） */
(function(){
const OWNER='ran',C=window.CLOUD||{},KEY='ontheroad-owner-cache';
const km=(a,b)=>{const r=Math.PI/180,x=(b[0]-a[0])*r*Math.cos((a[1]+b[1])/2*r),y=(b[1]-a[1])*r;return Math.hypot(x,y)*6371};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ym=t=>{const d=new Date(t);return d.getFullYear()+'.'+(d.getMonth()+1)};
const pub=p=>`${C.url}/storage/v1/object/public/media/${p}`;
async function fetchAll(){const H={apikey:C.anonKey},g=async q=>{const r=await fetch(`${C.url}/rest/v1/${q}`,{headers:H});if(!r.ok)throw new Error(r.status);return r.json()};
  const pr=(await g(`profiles?handle=eq.${OWNER}&select=id,cols`))[0];if(!pr)return{photos:[],words:[]};
  const [photos,words]=await Promise.all([g(`photos?user_id=eq.${pr.id}&select=*`),g(`words?user_id=eq.${pr.id}&select=*`)]);return{uid:pr.id,photos,words}}
const grey=ft=>{const c=(ft&&ft.rgb)||[.4,.4,.4];const mx=Math.max(...c),mn=Math.min(...c);let h=0;const[r,g,b]=c;
  if(mx!==mn){h=mx===r?((g-b)/(mx-mn))%6:mx===g?(b-r)/(mx-mn)+2:(r-g)/(mx-mn)+4;h*=60;if(h<0)h+=360}
  const f=n=>{const k=(n+h/30)%12,a=.09*Math.min(.44,.56);return Math.round(255*(.44-a*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,'0')};return'#'+f(0)+f(8)+f(4)};
function merge(D,data){const L=D.locs,UIMG=window.UIMG=window.UIMG||{};
  const locFor=pl=>{if(!pl)return null;const c=[pl[3],pl[4]];let best=null,bd=40;for(const k in L){const d=km(L[k].c,c);if(d<bd){bd=d;best=k}}
    if(best)return best;const k='c_'+String(pl[1]).toLowerCase().replace(/[^a-z0-9]+/g,'')+'_'+Math.round(pl[3]*10);
    if(!L[k])L[k]={n:esc(pl[2]||pl[0]),e:esc(pl[1]),o:esc(pl[0]),c,col:'#555'};return k};
  const fresh={};
  for(const p of data.photos){const l=locFor(p.pl),m=pub(p.m_path);UIMG[m]={s:pub(p.s_path),m};
    if(l&&l.startsWith('c_'))(fresh[l]=fresh[l]||[]).push(p.ft);
    D.photos.push({t:l?L[l].e:'',pn:l?L[l].o:'',y:p.taken_at?ym(p.taken_at):'',src:m,r:`${p.w}/${p.h}`,f:'day',l,g:!!p.pick,o:99,s:'',so:'',cloud:1})}
  for(const k in fresh)L[k].col=grey(fresh[k][0]);
  for(const w of data.words){const l=locFor(w.pl);D.words.push({y:esc(w.y||''),t:esc(w.t||'无题'),p:esc(w.pn||''),po:esc(w.pn||''),img:null,b:String(w.b||'').split(/\n+/).map(x=>x.trim()).filter(Boolean).map(esc),l,g:true,cloud:1})}
  const wn=v=>{const[a,b]=String(v||'').split('.');return(+a||0)*100+(+b||0)};D.words.sort((a,b)=>wn(b.y)-wn(a.y));
  // 画廊仍然只有 6 张：按日期新到旧
  if(data.photos.some(p=>p.pick)){const n=v=>{const[a,b]=String(v||'').split('.');return(+a||0)*100+(+b||0)};
    const gal=D.photos.filter(x=>x.g!==false&&x.g).sort((a,b)=>n(b.y)-n(a.y));gal.slice(6).forEach(x=>x.g=false)}
  return D}
window.OwnerMerge=async D=>{if(!C.url)return D;let cached=null;try{cached=JSON.parse(localStorage.getItem(KEY))}catch(e){}
  const live=fetchAll().then(d=>{try{localStorage.setItem(KEY,JSON.stringify(d))}catch(e){}return d});
  let data=cached;if(!data)data=await Promise.race([live,new Promise(r=>setTimeout(()=>r(null),2500))]).catch(()=>null);
  if(data)merge(D,data);return D};
// Ran 登录过后台时，主站右下角出现 +
window.OwnerPlus=()=>{try{const s=JSON.parse(localStorage.getItem('ontheroad-session'));if(!s)return;
  const a=document.createElement('a');a.href='make.html?login';a.setAttribute('aria-label','后台');a.textContent='+';
  a.style.cssText='position:fixed;right:max(4vw,16px);bottom:calc(24px + env(safe-area-inset-bottom));width:46px;height:46px;border-radius:50%;border:1px solid #111;background:#fff;font-size:26px;line-height:42px;text-align:center;z-index:20;text-decoration:none;color:#111';
  document.body.appendChild(a);const f=()=>a.style.display=location.hash==='#map'?'none':'';addEventListener('hashchange',f);f()}catch(e){}};
})();
