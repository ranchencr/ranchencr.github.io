/* 云同步（Supabase，纯 fetch，不引第三方库）。
   登录：邮箱收 6 位验证码（不用密码，也不需要“用 Apple 登录”）。
   上传：本机已经压缩好的 s/m 两档照片 + 文字 + 录音；网站用 ?u=handle 公开读取。
   没有配置 lib/cloud-config.js 时，Cloud.on 为 false，一切只存在本机。 */
(function(){
const C=window.CLOUD||{},on=!!(C.url&&C.anonKey),SK='ontheroad-session';
let ses=null;try{ses=JSON.parse(localStorage.getItem(SK))}catch(e){}
// 新版 sb_publishable_ key 不是 JWT：只放在 apikey 里；登录后 Authorization 放用户的 access token
const H=(json=true)=>({apikey:C.anonKey,...(ses?{Authorization:'Bearer '+ses.access_token}:{}),...(json?{'Content-Type':'application/json'}:{})});
async function req(path,opt={}){const r=await fetch(C.url+path,{...opt,headers:{...H(!(opt.body instanceof Blob)),...(opt.headers||{})}});
  if(r.status===401&&ses&&ses.refresh_token&&!opt._retry){await refresh();return req(path,{...opt,_retry:true})}
  if(!r.ok)throw new Error((await r.text()).slice(0,200)||r.status);const t=await r.text();return t?JSON.parse(t):null}
const save=s=>{ses=s;s?localStorage.setItem(SK,JSON.stringify(s)):localStorage.removeItem(SK)};
async function refresh(){const s=await fetch(C.url+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:C.anonKey,'Content-Type':'application/json'},body:JSON.stringify({refresh_token:ses.refresh_token})});if(s.ok)save(await s.json());else save(null)}
const uid=()=>ses&&ses.user&&ses.user.id;
// 登录：邮件里的链接（Supabase 默认模板）。网站跳回 make.html，app 跳回 ontheroad://login
const back=()=>window.Capacitor&&Capacitor.isNativePlatform&&Capacitor.isNativePlatform()?'ontheroad://login':location.origin+location.pathname;
// 目前只给已有账号登录（不开放注册）；第一次建账号用 make.html?login=new
const sendCode=(email,create=false)=>req('/auth/v1/otp?redirect_to='+encodeURIComponent(back()),{method:'POST',body:JSON.stringify({email,create_user:create})});
// 链接点开后地址里带 #access_token=…&refresh_token=…
async function fromLink(href){const h=new URLSearchParams((String(href).split('#')[1])||'');if(!h.get('access_token'))return null;
  if(h.get('error_description'))throw new Error(h.get('error_description'));
  ses={access_token:h.get('access_token'),refresh_token:h.get('refresh_token')};
  const user=await req('/auth/v1/user');save({...ses,user});return user}
async function verify(email,token){save(await req('/auth/v1/verify',{method:'POST',body:JSON.stringify({type:'email',email,token})}));return ses.user}
const signOut=()=>save(null);
const upsert=(t,rows)=>rows.length?req(`/rest/v1/${t}`,{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify(rows)}):null;
const put=(path,blob)=>req(`/storage/v1/object/media/${path}`,{method:'POST',headers:{'x-upsert':'true','Content-Type':blob.type||'application/octet-stream','Cache-Control':'max-age=31536000'},body:blob});
const pub=path=>`${C.url}/storage/v1/object/public/media/${path}`;

/* 把本机的东西推上去（只传新的；已上传的照片记在 photo.up） */
async function push(onp){const M=window.Mine,db=M.db,P=await M.places(),me=uid();if(!me)throw new Error('还没登录');
  const prof=(await db.get('profile'))||{};if(!prof.handle)throw new Error('先填一个页面地址');
  const row={id:me,handle:prof.handle,name:prof.name||'',title:prof.title||'',line:prof.line||'',about:prof.about||'',cols:(await db.get('cols'))||[],updated_at:new Date().toISOString()};
  const ideas=await db.get('ideas'),myp=await db.get('myplaces');
  // ideas / places 列还没建时，去掉那一列照常同步
  let full={...row,...(ideas?{ideas}:{}),...(myp?{places:myp}:{})};
  for(let k=0;k<3;k++){try{await upsert('profiles',[full]);break}catch(e){const m=/'(ideas|places)'/.exec(e.message);if(!m)throw e;delete full[m[1]]}}
  const ps=await db.all();let n=0;
  for(const p of ps){n++;onp&&onp(n,ps.length);const base=`${me}/p/${p.id}`;
    if(!p.up){await put(base+'-s.jpg',p.s);await put(base+'-m.jpg',p.m);p.up=1;await db.put(p)}
    await upsert('photos',[{id:p.id,user_id:me,w:p.w,h:p.h,taken_at:p.t?new Date(p.t).toISOString():null,hour:p.hour,alt:p.alt,ft:p.ft,pl:p.place!=null?P[p.place]:null,pick:!!p.pick,s_path:base+'-s.jpg',m_path:base+'-m.jpg'}])}
  const words=(await db.get('words'))||[];await upsert('words',words.map(w=>({id:w.id,user_id:me,t:w.t,y:w.y,b:w.b,pn:w.pn,pl:w.place!=null?P[w.place]:null,updated_at:new Date().toISOString()})));
  const sounds=(await db.get('sounds'))||[];
  for(const s of sounds){const path=`${me}/s/${s.id}.${/webm/.test(s.blob.type)?'webm':'m4a'}`;if(!s.up){await put(path,s.blob);s.up=1}
    await upsert('sounds',[{id:s.id,user_id:me,t:s.t,y:s.y,pn:s.pn,pl:s.place!=null?P[s.place]:null,dur:s.dur,path}])}
  await db.set('sounds',sounds);
  // 只删在这台设备上亲手删掉的（记在 kv 'gone'），别的设备传上来的不动
  const gone=(await db.get('gone'))||{};
  for(const id of gone.photos||[]){await req(`/rest/v1/photos?id=eq.${encodeURIComponent(id)}&user_id=eq.${me}`,{method:'DELETE'});await req('/storage/v1/object/media',{method:'DELETE',body:JSON.stringify({prefixes:[`${me}/p/${id}-s.jpg`,`${me}/p/${id}-m.jpg`]})}).catch(()=>{})}
  for(const id of gone.words||[])await req(`/rest/v1/words?id=eq.${encodeURIComponent(id)}&user_id=eq.${me}`,{method:'DELETE'});
  for(const id of gone.sounds||[])await req(`/rest/v1/sounds?id=eq.${encodeURIComponent(id)}&user_id=eq.${me}`,{method:'DELETE'});
  await db.set('gone',{});
  try{localStorage.removeItem('ontheroad-owner-cache')}catch(e){} // 主站下次打开读最新的
  return prof.handle}

/* 换了设备：把自己云上有、这台设备没有的东西拉回来（照片下载 s/m 两档） */
async function pull(onp){const M=window.Mine,db=M.db,me=uid();if(!me)return 0;
  const gone=(await db.get('gone'))||{},skip=k=>new Set(gone[k]||[]);
  const q=t=>req(`/rest/v1/${t}?user_id=eq.${me}&select=*`);
  const pr=(await req(`/rest/v1/profiles?id=eq.${me}&select=*`))[0];
  if(pr){const prof=(await db.get('profile'))||{};let ch=0;for(const k of ['handle','name','title','line','about'])if(!prof[k]&&pr[k]){prof[k]=pr[k];ch=1}if(ch)await db.set('profile',prof);
    if(Array.isArray(pr.places)){const my=(await db.get('myplaces'))||[];for(const m of pr.places)if(!my.some(x=>x.id===m.id))await M.addPlace(m)}
    if(pr.cols&&!(await db.get('cols')))await db.set('cols',pr.cols);
    if(pr.ideas&&!(await db.get('ideas')))await db.set('ideas',pr.ideas)}
  const [ph,wd,sd]=await Promise.all([q('photos'),q('words'),q('sounds')]);
  const have=new Set((await db.all()).map(p=>p.id)),sp=skip('photos');let n=0;
  const todo=ph.filter(r=>!have.has(r.id)&&!sp.has(r.id));
  for(const r of todo){n++;onp&&onp(n,todo.length);
    const [s,m]=await Promise.all([r.s_path,r.m_path].map(async x=>{const z=await fetch(pub(x));if(!z.ok)throw new Error('下载失败');return z.blob()}));
    const t=r.taken_at?+new Date(r.taken_at):null;
    await db.put({id:r.id,name:r.id,w:r.w,h:r.h,s,m,ft:r.ft,t,hour:r.hour,lon:r.pl?r.pl[3]:null,lat:r.pl?r.pl[4]:null,alt:r.alt,place:await M.placeOf(r.pl),pick:!!r.pick,gps:!!r.pl,up:1})}
  const words=(await db.get('words'))||[],sw=skip('words');let wn=0;
  for(const r of wd)if(!words.some(w=>w.id===r.id)&&!sw.has(r.id)){words.push({id:r.id,t:r.t,y:r.y,b:r.b,pn:r.pn,place:await M.placeOf(r.pl)});wn++}
  if(wn){words.sort((a,b)=>String(b.y).localeCompare(String(a.y),undefined,{numeric:true}));await db.set('words',words)}
  const sounds=(await db.get('sounds'))||[],ss=skip('sounds');let sn=0;
  for(const r of sd)if(!sounds.some(x=>x.id===r.id)&&!ss.has(r.id)){const z=await fetch(pub(r.path));if(!z.ok)continue;sounds.push({id:r.id,t:r.t,y:r.y,pn:r.pn,place:await M.placeOf(r.pl),dur:r.dur,blob:await z.blob(),up:1});sn++}
  if(sn)await db.set('sounds',sounds);
  return todo.length+wn+sn}

/* 网站：按页面地址读取某个人的全部公开内容，交给 Mine.assemble（和本机预览同一套版式） */
async function site(handle){const pr=(await req(`/rest/v1/profiles?handle=eq.${encodeURIComponent(handle)}&select=*`))[0];if(!pr)throw new Error('没有这个页面');
  const q=t=>req(`/rest/v1/${t}?user_id=eq.${pr.id}&select=*`);const [ph,wd,sd]=await Promise.all([q('photos'),q('words'),pr.cols.includes('sounds')?q('sounds'):[]]);
  const ps=ph.map(p=>({id:p.id,w:p.w,h:p.h,t:p.taken_at?+new Date(p.taken_at):null,hour:p.hour,alt:p.alt,ft:p.ft,pick:p.pick,pl:p.pl,m:pub(p.m_path),s:pub(p.s_path)}));
  return window.Mine.assemble(ps,wd.map(w=>({...w})),pr,pr.cols,sd.map(s=>({...s,url:pub(s.path)})))}

const report=(target_user,target_id,reason)=>req('/rest/v1/reports',{method:'POST',body:JSON.stringify([{reporter:uid(),target_user,target_id,reason}])});
async function deleteAccount(){const me=uid();
  // 文件夹里的文件逐个删，再删账号（表里的行会跟着 on delete cascade 删除）
  for(const sub of ['p','s']){const l=await req('/storage/v1/object/list/media',{method:'POST',body:JSON.stringify({prefix:`${me}/${sub}`,limit:1000})}).catch(()=>[]);
    if(l.length)await req('/storage/v1/object/media',{method:'DELETE',body:JSON.stringify({prefixes:l.map(f=>`${me}/${sub}/${f.name}`)})})}
  await req('/rest/v1/rpc/delete_me',{method:'POST',body:'{}'});signOut()}

window.Cloud={on,pull,user:()=>ses&&ses.user,sendCode,fromLink,verify,signOut,push,site,report,deleteAccount};
})();
