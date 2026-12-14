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
  const ideas=await db.get('ideas');try{await upsert('profiles',[ideas?{...row,ideas}:row])}catch(e){if(!/ideas/.test(e.message))throw e;await upsert('profiles',[row])} // ideas 列还没建时照常同步
  const ps=await db.all();let n=0;
  for(const p of ps){n++;onp&&onp(n,ps.length);const base=`${me}/p/${p.id}`;
    if(!p.up){await put(base+'-s.jpg',p.s);await put(base+'-m.jpg',p.m);p.up=1;await db.put(p)}
    await upsert('photos',[{id:p.id,user_id:me,w:p.w,h:p.h,taken_at:p.t?new Date(p.t).toISOString():null,hour:p.hour,alt:p.alt,ft:p.ft,pl:p.place!=null?P[p.place]:null,pick:!!p.pick,s_path:base+'-s.jpg',m_path:base+'-m.jpg'}])}
  const words=(await db.get('words'))||[];await upsert('words',words.map(w=>({id:w.id,user_id:me,t:w.t,y:w.y,b:w.b,pn:w.pn,pl:w.place!=null?P[w.place]:null,updated_at:new Date().toISOString()})));
  const sounds=(await db.get('sounds'))||[];
  for(const s of sounds){const path=`${me}/s/${s.id}.${/webm/.test(s.blob.type)?'webm':'m4a'}`;if(!s.up){await put(path,s.blob);s.up=1}
    await upsert('sounds',[{id:s.id,user_id:me,t:s.t,y:s.y,pn:s.pn,pl:s.place!=null?P[s.place]:null,dur:s.dur,path}])}
  await db.set('sounds',sounds);
  // 本机删掉的，云上也删
  const keep=new Set(ps.map(p=>p.id));const remote=await req(`/rest/v1/photos?user_id=eq.${me}&select=id,s_path,m_path`);
  for(const r of remote.filter(r=>!keep.has(r.id))){await req(`/rest/v1/photos?id=eq.${encodeURIComponent(r.id)}`,{method:'DELETE'});await req('/storage/v1/object/media',{method:'DELETE',body:JSON.stringify({prefixes:[r.s_path,r.m_path]})}).catch(()=>{})}
  try{localStorage.removeItem('ontheroad-owner-cache')}catch(e){} // 主站下次打开读最新的
  return prof.handle}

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

window.Cloud={on,user:()=>ses&&ses.user,sendCode,fromLink,verify,signOut,push,site,report,deleteAccount};
})();
