const {onCall,HttpsError}=require('firebase-functions/v2/https');
const {initializeApp}=require('firebase-admin/app');
const {getAuth}=require('firebase-admin/auth');
const {getFirestore}=require('firebase-admin/firestore');
const {createHash}=require('node:crypto');
initializeApp();
const db=getFirestore(),auth=getAuth(),tenant='global-aviation-attendance',base='artifacts/'+tenant+'/public/data';
// Subscription is checked on the trusted server, not in the browser.
const TEMPORARY_PLANS=new Set(['12_months','24_months','trial_7','trial_14','trial_30']);
function millis(value) {
  if(!value||typeof value.toMillis!=='function')return NaN;
  const n=value.toMillis();
  return Number.isFinite(n)?n:NaN;
}
async function requireActiveSubscription() {
  let snap;
  try {snap=await db.doc('skyopsSubscription/license').get();}
  catch {throw new HttpsError('unavailable','Unable to verify the company subscription.');}
  const license=snap.exists?snap.data():null;
  const now=millis(snap.readTime),start=millis(license?.periodStart),end=millis(license?.expiresAt);
  const active=license&&Number.isFinite(now)&&Number.isFinite(start)&&start<=now&&
    ((license.plan==='lifetime'&&license.expiresAt===null)||
      (TEMPORARY_PLANS.has(license.plan)&&Number.isFinite(end)&&end>start&&now<end));
  if(!active)throw new HttpsError('permission-denied','Company subscription inactive or expired.');
}
const options={region:'asia-southeast2',maxInstances:10};
const fail=(msg='Data tidak valid')=>{throw new HttpsError('invalid-argument',msg)};
const check=(v,msg)=>{if(!v)fail(msg)};
const deny=()=>{throw new HttpsError('permission-denied','Akses ditolak')};
function actor(req){const t=req.auth?.token;if(t?.attendanceTenant!==tenant||!['admin','user','news_admin'].includes(t.attendanceRole)||!t.attendanceId)deny();return {role:t.attendanceRole,id:String(t.attendanceId),uid:req.auth.uid,superAdmin:t.attendanceRole==='admin'&&t.attendanceSuperAdmin===true&&t.email==='u-737570657261646d696e@attendance.global-aviation.invalid'}}
const id=v=>{const s=String(v);check(/^[a-zA-Z0-9._-]{1,100}$/.test(s)&&s!=='.'&&s!=='..');return s};
const str=(v,n=200)=>typeof v==='string'&&v.length<=n&&!/[<>"'&]/.test(v);
const url=v=>v===''||(str(v,2000)&&/^https:\/\//i.test(v));
const obj=v=>v&&typeof v==='object'&&!Array.isArray(v);
const keys=(v,allowed,required=allowed)=>obj(v)&&Object.keys(v).every(k=>allowed.includes(k))&&required.every(k=>Object.hasOwn(v,k));
const media=(v,folder)=>v==null||v===''||(typeof v==='string'&&v.startsWith('attendance-media/'+folder+'/')&&/^[a-zA-Z0-9._-]{1,100}$/.test(v.slice(('attendance-media/'+folder+'/').length)));
function alias(u){u=String(u).trim().toLowerCase();if(/^[a-z0-9._-]{1,30}$/.test(u))return 'u-'+Buffer.from(u).toString('hex')+'@attendance.global-aviation.invalid';if(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(u)&&u.length<=200)return 'e-'+createHash('sha256').update(u).digest('hex').slice(0,60)+'@attendance.global-aviation.invalid';fail('Username tidak valid')}
// Public employee recovery: never return an account identifier or reset URL to the caller.
const leaveBase='global_leave/data';
const sharedRef=employeeId=>db.doc(base+'/sharedAccounts/'+id(employeeId));
async function ordinaryLeave(uid,email){
 const [staff,head,admin,superadmin]=await Promise.all(['users','heads','admins','superadmins'].map(n=>db.doc(leaveBase+'/'+n+'/'+uid).get()));
 return staff.exists&&!head.exists&&!admin.exists&&!superadmin.exists&&String(staff.data().Email||'').trim().toLowerCase()===email;
}
exports.attendanceEmployeeReset=onCall({...options,maxInstances:3,timeoutSeconds:60},async req=>{
 const raw=typeof req.data?.email==='string'?req.data.email.trim():'';
 check(raw.length<=254&&/^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/.test(raw),'Masukkan email yang valid');
 await requireActiveSubscription();
 const email=raw.toLowerCase(),hash=v=>createHash('sha256').update(v).digest('hex');
 const now=Date.now(),windowMs=3600000,rate=db.collection(base+'/employeeResetRate');
 const refs=[rate.doc('global'),rate.doc('ip-'+hash(req.rawRequest.ip||'unknown')),rate.doc('email-'+hash(email))];
 const limits=[30,6,1],windows=[windowMs,windowMs,300000];
 const allowed=await db.runTransaction(async tx=>{
  const snaps=await Promise.all(refs.map(r=>tx.get(r)));
  const values=snaps.map((snap,i)=>{const d=snap.data();return d&&now-d.start<windows[i]?d:{start:now,count:0};});
  if(values.some((v,i)=>v.count>=limits[i]))return false;
  refs.forEach((r,i)=>tx.set(r,{start:values[i].start,count:values[i].count+1}));return true;
 });
 if(!allowed)return {ok:true};
 try{
  const target=await auth.getUserByEmail(email),c=target.customClaims||{};
  if(target.disabled||c.attendanceTenant!==tenant||c.attendanceRole!=='user'||c.attendanceSuperAdmin===true||!c.attendanceId)return {ok:true};
  const link=(await sharedRef(c.attendanceId).get()).data();
  if(!link||link.uid!==target.uid||link.email!==email||!await ordinaryLeave(target.uid,email))return {ok:true};
  const result=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=AIzaSyDiSjYP1qJ3V4hzdgi6j569N2qJJCIMGlc',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestType:'PASSWORD_RESET',email}),signal:AbortSignal.timeout(10000)});
  if(!result.ok)console.error('Native reset rejected',result.status);
 }catch(err){console.error('Native reset lookup failed',String(err.code||'unknown'));}
 return {ok:true};
});
// Only the verified owner can inspect or change shared-employee mappings.
async function sharedOwner(req,a,write=false){
 if(!a.superAdmin)deny();
 const u=await auth.getUser(a.uid),c=u.customClaims||{};
 if(u.disabled||u.email!==alias('superadmin')||c.attendanceTenant!==tenant||c.attendanceRole!=='admin'||c.attendanceSuperAdmin!==true)deny();
 if(write&&(!Number.isFinite(req.auth.token.auth_time)||Date.now()/1000-req.auth.token.auth_time>300))throw new HttpsError('failed-precondition','Konfirmasi password Super Admin terlebih dahulu');
}
async function sharedCandidate(employeeId){
 const profile=(await db.doc(base+'/users/'+employeeId).get()).data();
 check(profile?.role==='user'&&String(profile.id)===employeeId,'Profil karyawan tidak ditemukan');
 const email=String(profile.email||'').trim().toLowerCase();
 check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)&&!email.endsWith('.invalid'),'Email aktif belum diisi');
 const old=await auth.getUser('ga-'+employeeId),c=old.customClaims||{};
 check(old.email===alias(profile.username)&&c.attendanceTenant===tenant&&c.attendanceRole==='user'&&c.attendanceId===employeeId&&!c.attendanceSuperAdmin,'Identitas Absensi tidak sesuai');
 const target=await auth.getUserByEmail(email).catch(e=>{if(e.code==='auth/user-not-found')fail('Email belum terdaftar di Cuti');throw e});
 const t=target.customClaims||{};
 check(target.uid!==old.uid&&!target.disabled&&!t.attendanceSuperAdmin&&(!t.attendanceTenant||(t.attendanceTenant===tenant&&t.attendanceRole==='user'&&t.attendanceId===employeeId&&t.attendanceShared===true)),'Akun memiliki hak akses lain atau tidak aktif');
 check(await ordinaryLeave(target.uid,email),'Hanya karyawan biasa Cuti yang dapat dihubungkan');
 for(const collection of ['heads','admins','superadmins']){
  const s=await db.collection(leaveBase+'/'+collection).where('Email','==',email).limit(1).get();
  check(s.empty,'Akun pengelola tidak dapat dihubungkan');
 }
 const staff=(await db.doc(leaveBase+'/users/'+target.uid).get()).data();
 return {profile,email,old,target,staff};
}
async function sharedAction(req,a,action,d){
 await sharedOwner(req,a,['sharedLink','sharedUnlink'].includes(action));
 if(action==='sharedList'){
  const [users,links]=await Promise.all([db.collection(base+'/users').get(),db.collection(base+'/sharedAccounts').get()]);
  const map=new Map(links.docs.map(x=>[x.id,x.data()]));
  return {rows:users.docs.filter(x=>x.data().role==='user').map(x=>({id:x.id,name:x.data().name||'',email:x.data().email||'',username:x.data().username||'',status:map.has(x.id)?(map.get(x.id).state||'linked'):'unlinked'}))};
 }
 const employeeId=id(d.id),ref=sharedRef(employeeId);
 if(action==='sharedCheck'){
  const m=(await ref.get()).data();
  if(m&&m.state!=='linking')return {linked:true,email:m.email,status:m.state||'linked'};
  const {profile,email,staff}=await sharedCandidate(employeeId);
  return {linked:false,email,attendanceName:profile.name||'',leaveName:staff.Name||staff.Nama||'',leavePosition:staff.Position||staff.Jabatan||'',status:m?'linking':'unlinked'};
 }
 check(d.confirm===true,'Konfirmasi identitas diperlukan');
 const release=await acquireAccountLock();
 try{
  const m=(await ref.get()).data();
  const hrUid=m?.uid||'ga-'+employeeId;
  check((await db.collection('hr_cv/data/personnel').where('ownerUid','==',hrUid).limit(1).get()).empty,'Lepaskan hubungan HR & CV terlebih dahulu');
  if(action==='sharedLink'){
   const {profile,email,old,target,staff}=await sharedCandidate(employeeId);
   check(d.email===email&&d.attendanceName===profile.name&&d.leaveName===(staff.Name||staff.Nama||''),'Data berubah, periksa kembali');
   check(!m||(m.uid===target.uid&&m.email===email&&m.legacyUid===old.uid&&m.state==='linking'),'Akun sudah terhubung atau proses lain belum selesai');
   await ref.set({uid:target.uid,email,legacyUid:old.uid,state:'linking'});
   await auth.setCustomUserClaims(target.uid,{...target.customClaims,attendanceTenant:tenant,attendanceRole:'user',attendanceId:employeeId,attendanceShared:true});
   await auth.updateUser(old.uid,{disabled:true});
   await auth.revokeRefreshTokens(old.uid);
   await ref.update({state:'linked'});
   return {ok:true};
  }
  check(action==='sharedUnlink'&&m&&m.legacyUid==='ga-'+employeeId,'Akun belum terhubung');
  check(typeof d.password==='string'&&d.password.length>=12&&d.password.length<=128,'Password Absensi baru minimal 12 karakter');
  const old=await auth.getUser(m.legacyUid),c=old.customClaims||{};
  check(c.attendanceTenant===tenant&&c.attendanceRole==='user'&&c.attendanceId===employeeId&&!c.attendanceSuperAdmin,'Identitas Absensi tidak sesuai');
  const target=await auth.getUser(m.uid),t={...target.customClaims};
  check(target.email===m.email&&target.uid!==old.uid&&!t.attendanceSuperAdmin,'Identitas Cuti tidak sesuai');
  check((t.attendanceTenant===tenant&&t.attendanceRole==='user'&&t.attendanceId===employeeId&&t.attendanceShared===true)||(m.state==='unlinking'&&!t.attendanceTenant),'Hak akses berubah; hubungi pengelola Firebase');
  await ref.update({state:'unlinking'});
  for(const k of ['attendanceTenant','attendanceRole','attendanceId','attendanceShared'])delete t[k];
  await auth.setCustomUserClaims(target.uid,t);await auth.revokeRefreshTokens(target.uid);
  await auth.updateUser(old.uid,{password:d.password,disabled:false});await auth.revokeRefreshTokens(old.uid);
  await ref.delete();return {ok:true};
 }finally{await release();}
}
async function acquireAccountLock(){
 const lock=db.doc(base+'/sharedLocks/accountOperations'),nonce=require('node:crypto').randomUUID();
 await db.runTransaction(async tx=>{const s=await tx.get(lock);if(s.exists&&s.data().until>Date.now())throw new HttpsError('aborted','Proses akun lain sedang berjalan. Coba kembali.');tx.set(lock,{nonce,until:Date.now()+180000});});
 return ()=>db.runTransaction(async tx=>{const s=await tx.get(lock);if(s.data()?.nonce===nonce)tx.delete(lock);});
}

// Private menu catalog: the callable returns only menus assigned to the authenticated employee.
const personalIconNames=new Set(["id-card", "file-alt", "folder-open", "graduation-cap", "chart-line", "calendar-alt", "clipboard-list", "book", "plane", "helicopter", "building", "users", "briefcase", "wallet", "clock", "shield-alt", "link", "globe", "cogs", "envelope", "user-tie", "tasks", "cloud", "file-pdf"]);
function personalIcon(v){if(v==null)return null;check(typeof v==="string"&&v.length<=6000&&(personalIconNames.has(v)||/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v)),"Ikon menu tidak valid");return v;}
async function personalMenus(a,action,d){
 const catalog=db.doc(base+'/privateMenus/catalog'), revision=db.doc(base+'/settings/personalMenuRevision');
 if(action==='personalMenuList'){
  if(a.role!=='user'&&!a.superAdmin)deny();
  const snap=await catalog.get(), menus=snap.data()?.menus||[];
  if(a.superAdmin){
   const users=await db.collection(base+'/users').get();
   return {iconSupport:true,menus,legacy:users.docs.filter(x=>x.data().cvLink).map(x=>({id:x.id,name:x.data().cvMenuName||'Personal Data',url:x.data().cvLink,scope:'selected',ids:[x.id]}))};
  }
  const p=(await db.doc(base+'/users/'+id(a.id)).get()).data();if(!p||p.role!=='user')deny();
  return {iconSupport:true,menus:menus.filter(m=>m.scope==='all'||m.ids.includes(a.id)).map(({id,name,url,icon})=>({id,name,url,icon:icon||"id-card"})),legacy:p.cvLink?{name:p.cvMenuName||'Personal Data',url:p.cvLink}:null};
 }
 if(!a.superAdmin)deny();
 const live=await auth.getUser(a.uid);if(live.disabled||live.customClaims?.attendanceSuperAdmin!==true)deny();
 const menuId=id(d.id);const legacy=!!d.legacy;
 const deleting=action==='personalMenuDelete';
 let menu;
 if(!deleting){
  check(str(d.name,80)&&d.name.trim()&&typeof d.url==='string'&&d.url.length<=2048);
  let u;try{u=new URL(d.url);}catch{fail('URL HTTPS tidak valid');}
  check(u.protocol==='https:'&&u.hostname&&!u.username&&!u.password);
  check(['all','selected'].includes(d.scope)&&Array.isArray(d.ids)&&d.ids.length<=5000);
  const ids=d.scope==='all'?[]:[...new Set(d.ids.map(id))];check(d.scope==='all'||ids.length>0);
  if(ids.length){const matches=await db.getAll(...ids.map(x=>db.doc(base+'/users/'+x)));check(matches.every(x=>x.exists&&x.data().role==='user'),'Karyawan tidak ditemukan');}
  const icon=personalIcon(d.icon);
  menu={id:legacy?'menu-'+require('node:crypto').randomUUID():menuId,name:d.name.trim(),url:u.href,scope:d.scope,ids,...(icon?{icon}:{})};
 }
 await db.runTransaction(async tx=>{
  const snap=await tx.get(catalog), menus=snap.data()?.menus||[];
  if(legacy){const ref=db.doc(base+'/users/'+menuId), old=await tx.get(ref);check(old.exists&&old.data().cvLink,'Link lama tidak ditemukan');tx.update(ref,{cvLink:'',cvMenuName:''});}
  const next=legacy?menus.slice():menus.filter(m=>m.id!==menuId);
  if(!deleting){const at=legacy?-1:menus.findIndex(m=>m.id===menuId);if(at>=0){if(!menu.icon&&menus[at].icon)menu.icon=menus[at].icon;next.splice(at,0,menu);}else next.push(menu);}
  check(next.length<=100&&Buffer.byteLength(JSON.stringify(next))<800000,'Batas kapasitas menu tercapai');
  tx.set(catalog,{menus:next});tx.set(revision,{updated:require('node:crypto').randomUUID()});
 });return {ok:true};
}
// HR records retain their own data; only ownerUid is linked to the active attendance identity.
async function hrIdentity(employeeId){
 const profile=(await db.doc(base+'/users/'+employeeId).get()).data();
 check(profile?.role==='user'&&String(profile.id)===employeeId,'Karyawan tidak ditemukan');
 const link=(await sharedRef(employeeId).get()).data();
 check(!link||!link.state||link.state==='linked','Integrasi Cuti belum selesai');
 const uid=link?link.uid:'ga-'+employeeId;
 const user=await auth.getUser(uid),c=user.customClaims||{};
 check(!user.disabled&&c.attendanceTenant===tenant&&c.attendanceRole==='user'&&c.attendanceId===employeeId&&!c.attendanceSuperAdmin,'Akun Absensi aktif tidak ditemukan');
 if(link){check(link.legacyUid==='ga-'+employeeId&&c.attendanceShared===true&&user.email===link.email&&await ordinaryLeave(uid,link.email),'Akun Cuti bersama tidak valid');const legacy=await auth.getUser(link.legacyUid);check(legacy.disabled,'Akun Absensi lama belum dinonaktifkan');}
 return {uid,profile};
}
async function hrLinkAction(req,a,action,d){
 await sharedOwner(req,a,action!=='hrLinkList');
 const people=db.collection('hr_cv/data/personnel');
 if(action==='hrLinkList'){
  const [staff,records,links]=await Promise.all([db.collection(base+'/users').get(),people.get(),db.collection(base+'/sharedAccounts').get()]);
  const shared=new Map(links.docs.map(x=>[x.id,x.data()]));
  const rows=staff.docs.filter(x=>x.data().role==='user').map(x=>{const p=x.data(),l=shared.get(x.id);return {id:x.id,name:p.name||'',email:p.email||'',uid:l?(!l.state||l.state==='linked'?l.uid:''):'ga-'+x.id};});
  return {rows,people:records.docs.map(x=>{const p=x.data();return {key:x.id,id:p.id||'',name:p.name||'',email:p.email||'',ownerUid:p.ownerUid||''};})};
 }
 check(d.confirm===true,'Konfirmasi identitas diperlukan');
 const employeeId=id(d.id),key=d.key;
 check(typeof key==='string'&&key.length<=200&&key.length>0&&!key.includes('/')&&key!=='.'&&key!=='..','ID personel tidak valid');
 const release=await acquireAccountLock();
 try{
  const {uid,profile}=await hrIdentity(employeeId),ref=people.doc(key);
  await db.runTransaction(async tx=>{
   const snap=await tx.get(ref),p=snap.data();
   check(snap.exists&&p.name===d.hrName&&profile.name===d.attendanceName,'Data berubah, muat ulang');
   if(action==='hrLinkRemove'){check(p.ownerUid===uid,'Profil bukan milik akun ini');tx.update(ref,{ownerUid:''});return;}
   check(action==='hrLinkApply'&&(!p.ownerUid||p.ownerUid===uid),'Profil sudah terhubung ke akun lain');
   const existing=await tx.get(people.where('ownerUid','==',uid));
   check(existing.docs.every(x=>x.id===key),'Akun sudah memiliki profil HR lain');
   tx.update(ref,{ownerUid:uid});
  });
  return {ok:true};
 }finally{await release();}
}
exports.attendanceAccount=onCall(options,async req=>{
 const a=actor(req);
 await requireActiveSubscription();
 const actionName=req.data?.action;
 if(['hrLinkList','hrLinkApply','hrLinkRemove'].includes(actionName))return hrLinkAction(req,a,actionName,req.data?.data||{});
 if(['personalMenuList','personalMenuSave','personalMenuDelete'].includes(actionName))return personalMenus(a,actionName,req.data?.data||{});
 if(['sharedList','sharedCheck','sharedLink','sharedUnlink'].includes(actionName))return sharedAction(req,a,actionName,req.data?.data||{});
 if(['staffProfile','staffEmail','adminRecovery','adminPassword','adminResetLink'].includes(actionName)){
  if(a.role!=='admin')deny();
  const d=req.data?.data||{};
  const ownUser=await auth.getUser(a.uid);
  if(ownUser.customClaims?.attendanceTenant!==tenant||ownUser.customClaims?.attendanceRole!=='admin'||ownUser.disabled)deny();
  const recoveryRef=u=>db.doc(base+'/staffRecovery/'+id(u.uid));
  const readEmail=async u=>(await recoveryRef(u).get()).data()?.email||'';
  if(actionName==='staffProfile')return {email:await readEmail(ownUser)};
  if(actionName==='staffEmail'){
   check(typeof d.email==='string'&&d.email.length<=254&&/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(d.email)&&!d.email.endsWith('.invalid'),'Email aktif tidak valid');
   if(Date.now()/1000-req.auth.token.auth_time>300)throw new HttpsError('failed-precondition','Konfirmasi password saat ini terlebih dahulu');
   await recoveryRef(ownUser).set({email:d.email.trim()});return {ok:true};
  }
  if(!a.superAdmin||ownUser.customClaims?.attendanceSuperAdmin!==true)deny();
  const target=await auth.getUserByEmail(alias('admin'));
  if(target.disabled||target.customClaims?.attendanceTenant!==tenant||target.customClaims?.attendanceRole!=='admin'||target.customClaims?.attendanceSuperAdmin===true||target.uid===a.uid)deny();
  if(actionName==='adminRecovery')return {email:await readEmail(target)};
  if(Date.now()/1000-req.auth.token.auth_time>300)throw new HttpsError('failed-precondition','Login ulang sebagai Super Admin sebelum mereset password');
  if(actionName==='adminPassword'){
   check(typeof d.password==='string'&&d.password.length>=12&&d.password.length<=128,'Password minimal 12 karakter');
   await auth.updateUser(target.uid,{password:d.password});await auth.revokeRefreshTokens(target.uid);return {ok:true};
  }
  const email=await readEmail(target);check(email,'Admin belum mengisi email aktif');
  const link=await auth.generatePasswordResetLink(target.email);return {email,link};
 }
 if(a.role!=='admin')deny();
 const {action,data}=req.data||{};check(obj(data));const uid='ga-'+id(data.id),ref=db.doc(base+'/users/'+id(data.id)),dir=db.doc(base+'/directory/'+id(data.id));
 const release=await acquireAccountLock();
 try{
 const old=(await ref.get()).data(), shared=(await sharedRef(data.id).get()).data();
 if(shared){
  if(action==='delete')throw new HttpsError('failed-precondition','Akun terhubung Cuti. Lepaskan akses Absensi melalui pengelola Firebase terlebih dahulu.');
  check(action==='save'&&old&&old.role==='user');
  check(String(data.email||'').trim().toLowerCase()===shared.email&&data.username===old.username&&!data.password,'Email/username akun bersama tidak dapat diubah; gunakan reset password bersama.');
 }
 if(action==='delete'){
  check((await db.collection('hr_cv/data/personnel').where('ownerUid','==',uid).limit(1).get()).empty,'Lepaskan hubungan HR & CV terlebih dahulu');
  check(old&&old.role==='user','Akun tidak ditemukan');await auth.deleteUser(uid).catch(e=>{if(e.code!=='auth/user-not-found')throw e});const batch=db.batch();batch.delete(ref);batch.delete(dir);await batch.commit();return {ok:true};
 }
 check(action==='save');const allowed=['id','name','dob','rank','jabatan','divisi','email','username','password','profilePic','signature','cvLink','cvMenuName','role'];
 check(keys(data,allowed,['id','name','rank','jabatan','divisi','username'])); if(old&&old.role!=='user')deny();
 for(const k of ['name','rank','jabatan','divisi','username'])check(str(data[k])&&data[k].trim());
 for(const k of ['email','dob','cvMenuName'])check(data[k]==null||str(data[k]));
 for(const k of ['signature','cvLink'])check(data[k]==null||url(data[k]));
 check(media(data.profilePic,'directory')); const email=alias(data.username);check(email!=='u-737570657261646d696e@attendance.global-aviation.invalid','Username superadmin khusus pemilik aplikasi');
 const p=data.password;check(p==null||p===''||(typeof p==='string'&&p.length>=6&&p.length<=128));
 const existing=await auth.getUser(uid).catch(e=>{if(e.code==='auth/user-not-found')return null;throw e});
 if(shared){check(shared.uid&&await ordinaryLeave(shared.uid,shared.email),'Akun Cuti bukan karyawan aktif');}
 else if(existing){if(existing.customClaims?.attendanceSuperAdmin===true)deny();if(existing.customClaims?.attendanceTenant!==tenant && (existing.customClaims?.attendanceTenant || existing.email!==email || old))deny();await auth.updateUser(uid,{email,...(p?{password:p}:{})});if(p)await auth.revokeRefreshTokens(uid);}
 else {check(p,'Password diperlukan');await auth.createUser({uid,email,password:p});}
 if(!shared)await auth.setCustomUserClaims(uid,{attendanceTenant:tenant,attendanceRole:'user',attendanceId:id(data.id)});
 const profile={id:id(data.id),role:'user',name:data.name,rank:data.rank,jabatan:data.jabatan,divisi:data.divisi,username:data.username,email:data.email||'',dob:data.dob||'',profilePic:data.profilePic||null,signature:data.signature||'',cvLink:old?.cvLink||'',cvMenuName:old?.cvMenuName||''};
 const {name,rank,jabatan,divisi,dob,profilePic}=profile;
 const batch=db.batch();batch.set(ref,profile);batch.set(dir,{id:profile.id,name,rank,jabatan,divisi,dob,profilePic});await batch.commit();return {ok:true};
 }finally{await release();}
});
const coord=p=>obj(p)&&Number.isFinite(p.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p.lng)&&Math.abs(p.lng)<=180;
const distance=(a,b)=>{const r=Math.PI/180,dlat=(b.lat-a.lat)*r,dlng=(b.lng-a.lng)*r;const h=Math.sin(dlat/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dlng/2)**2;return 6371000*2*Math.asin(Math.sqrt(Math.min(1,h)))};
const reason=v=>str(v,2000)&&v.trim()&&!/^[-\s]+$/.test(v);
function point(p,folder,out){const core=['time','lat','lng','photo','timestamp','isWithinRadius'], extra=['remarks','workPhoto','statusOut','statusReason','outsideReason','overtimeLabel'];check(keys(p,out?core.concat(extra):core,core)&&coord(p)&&str(p.time,40)&&Number.isFinite(p.timestamp)&&p.timestamp>0&&typeof p.isWithinRadius==='boolean'&&media(p.photo,folder));if(out){check(reason(p.remarks)&&media(p.workPhoto,folder));for(const k of ['statusOut','statusReason','outsideReason','overtimeLabel'])check(p[k]==null||str(p[k],2000));}}
function log(d,docId){const fields=['id','userId','userName','userPosition','userDivision','userProfilePic','workType','dutyAs','statusIn','lateReason','outsideOfficeReason','checkIn','checkOut'];check(keys(d,fields,fields.filter(k=>k!=='userProfilePic'))&&id(d.id)===docId);const folder='logs/'+id(d.userId);for(const k of ['userName','userPosition','userDivision','workType','dutyAs','statusIn','lateReason','outsideOfficeReason'])check(str(d[k],2000));check(media(d.userProfilePic,'directory'));point(d.checkIn,folder,false);if(d.checkOut!==null){point(d.checkOut,folder,true);check(d.checkOut.timestamp>=d.checkIn.timestamp);}}
function settings(d,k){if(k==='hrcv'){check(keys(d,['url','enabled'])&&d.url==='https://newglobalaviation2026.github.io/HR-CV-Personel/cloud.html'&&typeof d.enabled==='boolean');}else if(k==='leave'){check(keys(d,['url'])&&str(d.url,2048));if(d.url!==''){let u;try{u=new URL(d.url);}catch{deny();}check(u.protocol==='https:'&&u.hostname&&!u.username&&!u.password);}}else if(k==='branding'){check(keys(d,['logo','shape'])&&typeof d.logo==='string'&&d.logo.length<=650000&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(d.logo)&&['rounded','circle','square','original'].includes(d.shape));}else if(k==='offices'){check(keys(d,['points'])&&Array.isArray(d.points)&&d.points.length<=30&&d.points.every(p=>keys(p,['name','lat','lng','radius'])&&coord(p)&&str(p.name,100)&&p.name.trim()&&Number.isInteger(p.radius)&&p.radius>=1&&p.radius<=100000));}else if(k==='worklists'){check(keys(d,['types','roles'],[])&&Object.keys(d).length>0&&Object.values(d).every(v=>Array.isArray(v)&&v.length<=100&&v.every(x=>str(x,150))));}else if(k==='config'){const s=d.schedule;check(keys(d,['schedule'])&&keys(s,['weekday','saturday','holiday']));for(const k of ['weekday','saturday'])check(keys(s[k],['in','out','ot'])&&Object.values(s[k]).every(x=>typeof x==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(x)));check(keys(s.holiday,['date','name'])&&str(s.holiday.date,10)&&str(s.holiday.name,150));}else deny();}
exports.attendanceWrite=onCall(options,async req=>{
 const a=actor(req),{path,data,remove,merge}=req.data||{};
 await requireActiveSubscription();
 if(typeof path!=='string'||!path.startsWith(base+'/'))deny();
 const parts=path.slice(base.length+1).split('/');check(parts.length===2);const [c,k]=parts;id(k);const ref=db.doc(path);
 if(remove){if(c==='logs'&&a.role==='admin'){await db.runTransaction(async tx=>{const old=(await tx.get(ref)).data();if(old){const ar=db.doc(base+'/active/'+id(old.userId));const active=await tx.get(ar);if(active.data()?.logId===k)tx.delete(ar);}tx.delete(ref);});return {ok:true}}if(c==='news'&&['admin','news_admin'].includes(a.role)){await ref.delete();return {ok:true}}deny();}
 check(obj(data));let d={...data};
 if(c==='settings'){if(a.role!=='admin'||(['branding','offices','leave','hrcv'].includes(k)&&!a.superAdmin))deny();settings(d,k);}
 else if(c==='reportSettings'){if(!a.superAdmin||k!=='hrd')deny();check(keys(d,['name','position','signature'])&&str(d.name,150)&&d.name.trim()&&str(d.position,150)&&d.position.trim()&&typeof d.signature==='string'&&d.signature.length<=500000&&(d.signature===''||/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(d.signature)));}
 else if(c==='news'){if(!['admin','news_admin'].includes(a.role))deny();check(keys(d,['id','title','type','content','image','date'])&&id(d.id)===k,'Format berita tidak valid');const newsText=(v,n)=>typeof v==='string'&&v.trim()&&[...v].length<=n;check(newsText(d.title,250),'Judul wajib diisi, maksimal 250 karakter');check(newsText(d.content,90000),'Isi wajib diisi, maksimal 90.000 karakter');check(['news','info'].includes(d.type)&&str(d.date,40)&&media(d.image,'news'),'Tipe, tanggal atau gambar berita tidak valid');}
 else if(c==='greetings'){if(a.role!=='user')deny();check(keys(d,['toId','fromName','timestamp']));const sender=(await db.doc(base+'/users/'+a.id).get()).data();check(sender&& (await db.doc(base+'/directory/'+id(d.toId)).get()).exists);d={toId:id(d.toId),fromName:(sender.rank?sender.rank+' ':'')+sender.name,timestamp:new Date().toISOString()};}
 else if(c==='logs'){
  log(d,k);if(a.role==='admin'){d.userId=id(d.userId);await db.runTransaction(async tx=>{const old=(await tx.get(ref)).data();check(!old||String(old.userId)===d.userId,'Pemilik log tidak boleh berubah');const ar=db.doc(base+'/active/'+d.userId),active=await tx.get(ar);if(d.checkOut===null){check(!active.exists||active.data().logId===k,'Karyawan memiliki sesi aktif');tx.set(ar,{logId:k});}else if(active.data()?.logId===k)tx.delete(ar);tx.set(ref,d);});return {ok:true}}if(a.role!=='user'||String(d.userId)!==a.id)deny();
  await db.runTransaction(async tx=>{
   const [old,office,profile,active]=await Promise.all([tx.get(ref),tx.get(db.doc(base+'/settings/offices')),tx.get(db.doc(base+'/users/'+a.id)),tx.get(db.doc(base+'/active/'+a.id))]);
   const p=profile.data(),points=office.data()?.points;check(p&&Array.isArray(points)&&points.length>0,'Lokasi kantor belum diatur');
   const prev=old.data(),now=Date.now(),stamp=prev?d.checkOut:d.checkIn;
   check(stamp&&Math.abs(stamp.timestamp-now)<=300000,'Waktu perangkat tidak sesuai');
   check(stamp.photo,'Foto absensi wajib');stamp.timestamp=now;stamp.time=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(now);
   stamp.isWithinRadius=points.some(o=>distance(o,stamp)<=o.radius);
   check(stamp.isWithinRadius||reason(prev?stamp.outsideReason:d.outsideOfficeReason),'Alasan di luar radius wajib');
   if(prev){check(prev.checkOut===null&&active.data()?.logId===k&&String(prev.userId)===a.id,'Sesi tidak aktif');d={...prev,workType:d.workType,dutyAs:d.dutyAs,checkOut:stamp};tx.delete(db.doc(base+'/active/'+a.id));}
   else {check(d.checkOut===null&&!active.exists,'Masih ada sesi aktif');d.userId=a.id;d.userName=(p.rank?p.rank+(['Capt','FO'].includes(p.rank)?'. ':' '):'')+p.name;d.userPosition=p.jabatan;d.userDivision=p.divisi;d.userProfilePic=p.profilePic||null;tx.set(db.doc(base+'/active/'+a.id),{logId:k});}
   tx.set(ref,d);
  });return {ok:true};
 }else deny();
 await ref.set(d,{merge:c==='settings'&&!!merge});return {ok:true};
});

