/* 「我的」：用户在自己设备上搭的旅行网页。
   全部存在本机 IndexedDB，没有账号、没有服务器。
   照片在本机压成两档 JPEG（s 640px / m 1600px），读 EXIF 的时间和 GPS，
   GPS 对到最近的城市（Natural Earth populated places，lib 旁的 places.json），
   小人场景按用户自己的地点、季节、颜色、海拔生成（规则在 SCENES / sceneRules）。 */
(function(){
const DB='ontheroad-mine',VER=1;
const idb=()=>new Promise((ok,no)=>{const r=indexedDB.open(DB,VER);r.onupgradeneeded=()=>{const d=r.result;if(!d.objectStoreNames.contains('photos'))d.createObjectStore('photos',{keyPath:'id'});if(!d.objectStoreNames.contains('kv'))d.createObjectStore('kv')};r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const tx=async(store,mode,fn)=>{const d=await idb();return new Promise((ok,no)=>{const t=d.transaction(store,mode),s=t.objectStore(store);const out=fn(s);t.oncomplete=()=>ok(out instanceof IDBRequest?out.result:out);t.onerror=()=>no(t.error)})};
const db={
  all:()=>tx('photos','readonly',s=>s.getAll()),
  put:p=>tx('photos','readwrite',s=>s.put(p)),
  del:id=>tx('photos','readwrite',s=>s.delete(id)),
  clear:async()=>{await tx('photos','readwrite',s=>s.clear());await tx('kv','readwrite',s=>s.clear())},
  get:k=>tx('kv','readonly',s=>s.get(k)),
  set:(k,v)=>tx('kv','readwrite',s=>s.put(v,k)),
};

/* ---------- 地点 ---------- */
let PL=null;
// [显示名, 英文, 中文, lon, lat, ISO2, 国家, 人口, 自建]
// 自己新建的地点存在 kv 'myplaces'，接在 places.json 后面；编号 = 城市总数 + 第几个，只增不删，所以照片上记的编号一直有效
let NB=0;
const places=async()=>{if(PL)return PL;const base=await (await fetch('places.json')).json();NB=base.length;const my=(await db.get('myplaces'))||[];PL=base.concat(my.map(m=>[m.n,m.e||m.n,m.zh||'',m.lon,m.lat,m.iso||'',m.country||'',0,1]));return PL};
async function addPlace(m){const P=await places();const my=(await db.get('myplaces'))||[];my.push(m);await db.set('myplaces',my);P.push([m.n,m.e||m.n,m.zh||'',m.lon,m.lat,m.iso||'',m.country||'',0,1]);return P.length-1}
// 云上拉回来的地点行：找到同一个城市；找不到就当成自建地点加进来
async function placeOf(row){if(!row)return null;const P=await places();for(let i=0;i<P.length;i++){const p=P[i];if(p[0]===row[0]&&Math.abs(p[3]-row[3])<1e-4&&Math.abs(p[4]-row[4])<1e-4)return i}
  return addPlace({n:row[0],e:row[1],zh:row[2],lon:row[3],lat:row[4],iso:row[5],country:row[6]})}
const km=(a,b,c,d)=>{const r=Math.PI/180,x=(c-a)*r*Math.cos((b+d)/2*r),y=(d-b)*r;return Math.hypot(x,y)*6371};
async function nearest(lon,lat){const P=await places();let best=null,bd=1e9;
  for(let i=0;i<P.length;i++){const p=P[i];const d=km(lon,lat,p[3],p[4]);const s=p[8]?d*.5:d/(1+Math.log10(1+p[7])/8);if(s<bd){bd=s;best=i}} // 稍微偏向大一点的城市
  return km(lon,lat,P[best][3],P[best][4])<300?best:null}
const fold=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ø/g,'o').replace(/æ/g,'ae').replace(/ß/g,'ss');
async function search(q){q=fold(q.trim());if(!q)return[];const P=await places();
  return P.map((p,i)=>({p,i})).filter(({p})=>fold(p[0]).includes(q)||fold(p[1]).includes(q)||(p[2]&&p[2].includes(q)))
    .sort((a,b)=>(b.p[8]||0)-(a.p[8]||0)||b.p[7]-a.p[7]).slice(0,8)}

/* ---------- 照片处理 ---------- */
const decode=async f=>{try{return await createImageBitmap(f,{imageOrientation:'from-image'})}catch(e){}
  return await new Promise((ok,no)=>{const u=URL.createObjectURL(f),im=new Image();im.onload=()=>ok(im);im.onerror=()=>no(new Error('decode'));im.src=u})};
const shrink=(im,max,q)=>{const w=im.width,h=im.height,k=Math.min(1,max/Math.max(w,h));const c=document.createElement('canvas');c.width=Math.round(w*k);c.height=Math.round(h*k);
  c.getContext('2d').drawImage(im,0,0,c.width,c.height);return new Promise(r=>c.toBlob(r,'image/jpeg',q))};
function features(im){const c=document.createElement('canvas');c.width=24;c.height=24;const x=c.getContext('2d');x.drawImage(im,0,0,24,24);const d=x.getImageData(0,0,24,24).data;
  let L=0,blueLow=0,green=0,white=0,warmTop=0,red=0,grey=0,R=0,G=0,B=0;
  for(let i=0;i<576;i++){const r=d[i*4]/255,g=d[i*4+1]/255,b=d[i*4+2]/255,mx=Math.max(r,g,b),mn=Math.min(r,g,b),l=(mx+mn)/2,s=mx===mn?0:(mx-mn)/(1-Math.abs(2*l-1)+1e-6);
    let h=0;if(mx!==mn){h=mx===r?((g-b)/(mx-mn))%6:mx===g?(b-r)/(mx-mn)+2:(r-g)/(mx-mn)+4;h*=60;if(h<0)h+=360}
    const row=Math.floor(i/24);L+=l;R+=r;G+=g;B+=b;
    if(row>=12&&h>=180&&h<=250&&s>.25)blueLow++;
    if(h>=70&&h<=160&&s>.2&&l>.15)green++;
    if(l>.8&&s<.15)white++;
    if(row<10&&(h<45||h>330)&&s>.35&&l>.35)warmTop++;
    if((h<30||h>340)&&s>.45)red++;
    if(s<.12&&l>.35&&l<.75)grey++}
  return{l:L/576,blueLow:blueLow/288,green:green/576,white:white/576,warmTop:warmTop/240,red:red/576,grey:grey/576,rgb:[R/576,G/576,B/576]}}
async function addFiles(files,onp){const out=[];let n=0;
  for(const f of files){n++;onp&&onp(n,files.length,f.name);
    try{let ex={};try{ex=await exifr.parse(f)||{}}catch(e){}
      // app 里原生选图会把时间/位置单独带过来（f.meta），比文件里的 EXIF 更可靠
      if(f.meta){const m=f.meta;if(m.lat!=null){ex.latitude=m.lat;ex.longitude=m.lon;ex.GPSAltitude=m.alt??null}
        if(m.date){const a=m.date.split(/[: ]/).map(Number);ex.DateTimeOriginal=new Date(a[0],a[1]-1,a[2],a[3]||0,a[4]||0,a[5]||0)}}
      const im=await decode(f);const s=await shrink(im,640,.8),m=await shrink(im,1600,.84);const ft=features(im);
      const dt=ex.DateTimeOriginal||ex.CreateDate||null;
      const p={id:'u'+Date.now().toString(36)+Math.random().toString(36).slice(2,7),name:f.name,w:im.width,h:im.height,s,m,ft,
        t:dt?+new Date(dt):null,hour:dt?new Date(dt).getHours():null,lon:ex.longitude??null,lat:ex.latitude??null,alt:ex.GPSAltitude??null,place:null,pick:false,gps:ex.latitude!=null};
      if(p.lat!=null)p.place=await nearest(p.lon,p.lat);
      await db.put(p);out.push(p)}catch(e){console.warn('skip',f.name,e)}}
  // 没有 GPS 的照片：按拍摄时间，跟 36 小时内最近的一张有地点的照片放在一起
  const all=await db.all(),known=all.filter(p=>p.place!=null&&p.t);
  for(const p of out)if(p.place==null&&p.t){let best=null,bd=36*3600e3;for(const q of known){const d=Math.abs(q.t-p.t);if(d<bd){bd=d;best=q}}
    if(best){p.place=best.place;p.guess=1;await db.put(p)}}
  return out}

/* ---------- 小人场景：按用户自己的内容生成 ---------- */
const SCN={tree:'看树',sky:'看天',ground:'低头看路',talk:'和路人聊天',friend:'遇见朋友',airport:'去机场',family:'家人送别',think:'想事情',subway:'坐地铁',listen:'听街头音乐',photo:'拍照',mountains:'看远山',write:'写东西',rest:'坐下休息',rest2:'坐下休息',aurora:'看极光',horse:'骑马',bike:'骑单车',kayak:'划皮划艇',ferry:'坐渡轮',rain:'下雨',snow:'下雪',grass:'躺草地',pottery:'做陶',coffee:'喝咖啡',sea:'看海',stars:'看星星',torii:'走过鸟居',tulips:'郁金香和蝴蝶',float:'海里仰漂',fish:'船上海钓',help:'帮路人捡东西',dance:'看街头舞蹈',museum:'逛美术馆',open:'张开双臂晒太阳',plant:'种树',monkey:'看猴子',deer:'和鹿鞠躬',leaves:'接落叶',stones:'坐在河边',ferris:'坐摩天轮',hike:'徒步',onsen:'泡温泉',volcano:'看火山',flags:'经幡',buddha:'拜大佛',sunset:'看日落',pagoda:'看古塔',thangka:'画唐卡',swan:'看天鹅',cat:'摸猫',eggtart:'吃蛋挞',polaroid:'拍立得',lotus:'闻荷花',spring:'看清泉',concert:'听演唱会',skewers:'烤串',crown:'戴花环',spin:'转圈',waterfall:'看瀑布',dimsum:'吃早茶',eiffel:'看铁塔',icecream:'吃冰淇淋',colosseum:'斗兽场',wade:'海边踢水',xmastree:'圣诞树',cablecar:'坐缆车',urchin:'捡海胆壳',waffle:'吃华夫饼'};
const BASE=['tree','sky','ground','think','rest','rest2','write','photo','talk','listen','coffee','help'];
const CITY=[ // [英文城市名(小写)或国家ISO, 场景...]
 ['paris','eiffel','icecream','museum'],['rome','colosseum','icecream'],['firenze','museum','icecream'],['florence','museum','icecream'],['venice','ferry'],['milan','museum'],
 ['barcelona','ferris'],['amsterdam','bike','museum'],['kyoto','torii','leaves','stones'],['nara','deer','torii'],['osaka','torii'],['tokyo','subway','torii'],
 ['lhasa','flags','thangka'],['shigatse','flags'],['datong','buddha','pagoda'],['macau','eggtart','polaroid'],['hong kong','dimsum','ferry','subway'],['guangzhou','dimsum','concert'],
 ['yangzhou','swan','dimsum'],['kunming','lotus','crown'],['jingdezhen','pottery'],['zhangjiajie','cablecar','monkey'],['tromso','aurora','fish','waffle'],['tromsø','aurora','fish','waffle'],
 ['doha','sunset'],['dubai','sunset'],['new york','subway','museum','dance'],['london','subway','museum'],['toronto','xmastree'],
 ['NL','bike','tulips'],['JP','torii','onsen'],['NO','aurora','fish','urchin','float'],['IS','aurora','volcano'],['CH','mountains','snow','hike'],['AT','mountains','snow'],['MT','wade','sea'],['IT','icecream'],['FR','icecream'],['TH','swan'],['ID','volcano'],['NZ','hike','mountains']];
const SEA=['sea','wade','kayak','ferry','float'],BIG=['subway','museum','dance','concert'];
function scenesFor(ps,P){ps=ps.map(p=>p.pl!==undefined?p:{...p,pl:p.place!=null&&P?P[p.place]:null});const why={};const add=(k,r)=>{if(SCN[k]&&!why[k])why[k]=r};BASE.forEach(k=>add(k,'每个人都有'));
  const cs=new Set();
  for(const p of ps){if(!p.pl)continue;const pl=p.pl,en=pl[1].toLowerCase(),iso=pl[5];cs.add(iso);
    for(const [key,...sc] of CITY)if(key===en||key===iso)sc.forEach(k=>add(k,`你去过 ${pl[0]}`));
    if(pl[7]>3e6)BIG.forEach(k=>add(k,`${pl[0]} 是大城市`))}
  for(const p of ps){const f=p.ft||{},mo=p.t?new Date(p.t).getMonth()+1:0,when=p.t?new Date(p.t).toISOString().slice(0,7):'';
    if(f.blueLow>.28)SEA.forEach(k=>add(k,'照片里有大片的海和水'));
    if(f.warmTop>.35)add('sunset','照片里有晚霞');
    if((p.hour!=null&&(p.hour>=20||p.hour<5))||f.l<.18)add('stars',`有夜里拍的照片（${when}）`);
    if(f.white>.3&&(mo>=11||mo<=3))add('snow',`冬天的照片里有雪（${when}）`);
    if(f.green>.32){add('grass','照片里有很多绿色');add('hike','照片里有很多绿色');add('plant','照片里有很多绿色')}
    if(p.alt!=null&&p.alt>1500){add('mountains',`在海拔 ${Math.round(p.alt)} 米拍过照`);add('hike','在高处拍过照');add('cablecar','在高处拍过照')}
    if((mo===10||mo===11)&&f.red>.12)add('leaves',`秋天的红叶（${when}）`);
    if(mo===12)add('xmastree','十二月的照片');
    if(f.grey>.55&&f.l>.4)add('rain','阴天的照片');
    if(mo>=6&&mo<=8&&f.l>.55)add('icecream','夏天的照片');
  }
  if(cs.size>=2){add('airport',`去过 ${cs.size} 个国家/地区`);add('family','出远门时有人送别')}
  if(ps.length>=30)add('polaroid','拍了很多照片');
  return why}

/* ---------- 生成和 index.html 同样格式的数据 ---------- */
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ym=t=>{const d=new Date(t);return d.getFullYear()+'.'+(d.getMonth()+1)};
const hsl2hex=(h,s,l)=>{const f=n=>{const k=(n+h/30)%12,a=s*Math.min(l,1-l);return Math.round(255*(l-a*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,'0')};return'#'+f(0)+f(8)+f(4)};
function tint(ps){let r=0,g=0,b=0;ps.forEach(p=>{const c=(p.ft&&p.ft.rgb)||[.5,.5,.5];r+=c[0];g+=c[1];b+=c[2]});r/=ps.length;g/=ps.length;b/=ps.length;
  const mx=Math.max(r,g,b),mn=Math.min(r,g,b);let h=0;if(mx!==mn){h=mx===r?((g-b)/(mx-mn))%6:mx===g?(b-r)/(mx-mn)+2:(r-g)/(mx-mn)+4;h*=60;if(h<0)h+=360}
  return hsl2hex(h,mx===mn?0:.1,.44)} // 和原网站一样：接近黑白灰，只留一点色调
// 统一的数据形状：photo {id,w,h,t,hour,alt,ft,pick,pl:[显示名,英文,中文,lon,lat,ISO2,国家,人口]|null,m:url,s:url}；word {id,t,y,b,pn,pl}
function assemble(ps,words,prof,cols=[],sounds=[]){ps=ps.slice().sort((a,b)=>(b.t||0)-(a.t||0));
  const UIMG={},locs={},photos=[],key=pl=>'u'+(pl[1]+'_'+pl[3]+'_'+pl[4]).replace(/[^\w]/g,'');
  const by={};ps.forEach(p=>{if(p.pl)(by[key(p.pl)]=by[key(p.pl)]||{pl:p.pl,ps:[]}).ps.push(p)});
  for(const k in by){const pl=by[k].pl;locs[k]={n:esc(pl[0]),e:esc(pl[1]),o:esc(pl[0]),c:[pl[3],pl[4]],col:tint(by[k].ps)}}
  let picks=ps.filter(p=>p.pick);if(!picks.length)picks=autoPick(ps);const pickIds=new Set(picks.map(p=>p.id));
  ps.forEach(p=>{UIMG[p.m]={s:p.s,m:p.m};const pl=p.pl;
    photos.push({t:pl?esc(pl[1]):'',pn:pl?esc(pl[0]):'',y:p.t?ym(p.t):'',src:p.m,r:`${p.w}/${p.h}`,f:'day',l:pl?key(pl):null,g:pickIds.has(p.id),o:99,s:'',so:''})});
  const W=words.map(w=>{const l=w.pl?key(w.pl):null;if(l&&!locs[l])locs[l]={n:esc(w.pl[0]),e:esc(w.pl[1]),o:esc(w.pl[0]),c:[w.pl[3],w.pl[4]],col:'#555'};
    return{y:esc(w.y||''),t:esc(w.t||'无题'),p:esc(w.pn||''),po:esc(w.pn||''),img:null,b:String(w.b||'').split(/\n+/).map(x=>x.trim()).filter(Boolean).map(esc),l,g:true}});
  const why=scenesFor(ps,null);
  const S=cols.includes('sounds')?sounds.map(x=>({t:esc(x.t),y:esc(x.y),pn:esc(x.pn||''),dur:x.dur,url:x.url})):null;
  if(S&&S.length&&!why.listen)why.listen='你录过声音';
  return{D:{words:W,photos,locs,lines:[]},UIMG,scenes:Object.keys(why),why,prof:prof||{},sounds:S}}
async function local(){const P=await places();
  const ps=(await db.all()).map(p=>({id:p.id,w:p.w,h:p.h,t:p.t,hour:p.hour,alt:p.alt,ft:p.ft,pick:p.pick,pl:p.place!=null?P[p.place]:null,m:URL.createObjectURL(p.m),s:URL.createObjectURL(p.s)}));
  const words=((await db.get('words'))||[]).map(w=>({...w,pl:w.place!=null?P[w.place]:null}));
  const sounds=((await db.get('sounds'))||[]).map(x=>({...x,pl:x.place!=null?P[x.place]:null,url:URL.createObjectURL(x.blob)}));
  return{ps,words,prof:(await db.get('profile'))||{},cols:(await db.get('cols'))||[],sounds}}
async function build(){const {ps,words,prof,cols,sounds}=await local();return assemble(ps,words,prof,cols,sounds)}
function autoPick(ps){const land=ps.filter(p=>p.w>p.h*1.2),seen=new Set(),out=[];
  for(const p of land){const k=p.place??'x'+out.length;if(seen.has(k))continue;seen.add(k);out.push(p);if(out.length===6)break}
  for(const p of land)if(out.length<6&&!out.includes(p))out.push(p);return out}

window.Mine={db,places,addPlace,placeOf,nearest,search,addFiles,scenesFor,build,assemble,local,SCN,esc};
})();
