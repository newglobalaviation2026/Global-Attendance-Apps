// Explicit operator-approved mapping. Dry run unless --apply.
// Never changes Leave password, profile, UID, or role.
const {initializeApp}=require('firebase-admin/app');
const {getAuth}=require('firebase-admin/auth');
const {getFirestore}=require('firebase-admin/firestore');
const {createHash}=require('node:crypto');
initializeApp({projectId:'e-project-aviation'});
const auth=getAuth(),db=getFirestore();
const base='artifacts/global-aviation-attendance/public/data',leave='global_leave/data',tenant='global-aviation-attendance';
const [employeeId,rawEmail,flag]=process.argv.slice(2);
const email=String(rawEmail||'').trim().toLowerCase();
function assert(condition,message){if(!condition)throw Error(message);}
async function main(){
 assert(/^[a-zA-Z0-9._-]{1,100}$/.test(employeeId||'')&&!['.','..'].includes(employeeId)&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)&&(!flag||flag==='--apply'),'Usage: node link-employee.js ATTENDANCE_ID EMAIL [--apply]');
 const profile=(await db.doc(base+'/users/'+employeeId).get()).data();
 assert(profile?.role==='user'&&String(profile.id)===employeeId&&String(profile.email||'').trim().toLowerCase()===email,'Attendance profile/email mismatch');
 const old=await auth.getUser('ga-'+employeeId),target=await auth.getUserByEmail(email);
 const uname=String(profile.username).trim().toLowerCase();
 const key=/^[a-z0-9._-]{1,30}$/.test(uname)?'u-'+Buffer.from(uname).toString('hex'):'e-'+createHash('sha256').update(uname).digest('hex').slice(0,60);
 const c=old.customClaims||{},t=target.customClaims||{};
 assert(old.uid!==target.uid&&old.email===key+'@attendance.global-aviation.invalid'&&c.attendanceTenant===tenant&&c.attendanceRole==='user'&&c.attendanceId===employeeId&&!c.attendanceSuperAdmin,'Legacy identity mismatch');
 assert(!target.disabled&&!t.attendanceSuperAdmin&&(!t.attendanceTenant||(t.attendanceTenant===tenant&&t.attendanceRole==='user'&&t.attendanceId===employeeId&&t.attendanceShared===true)),'Target has conflicting permissions');
 const [staff,head,admin,superadmin]=await Promise.all(['users','heads','admins','superadmins'].map(n=>db.doc(leave+'/'+n+'/'+target.uid).get()));
 assert(staff.exists&&!head.exists&&!admin.exists&&!superadmin.exists&&String(staff.data().Email||'').trim().toLowerCase()===email,'Target must be ordinary Leave staff');
 const heads=await db.collection(leave+'/heads').where('Email','==',email).limit(1).get();
 assert(heads.empty,'Head Department is excluded');
 const ref=db.doc(base+'/sharedAccounts/'+employeeId),existing=(await ref.get()).data();
 assert(!existing||(existing.uid===target.uid&&existing.email===email),'Conflicting mapping');
 console.log('Mapping checked:',employeeId, '->',email,'; compare staff identity manually before apply.');
 if(flag!=='--apply')return;
 // Reservation first protects the linked account from attendance admin edits.
 await ref.set({uid:target.uid,email,legacyUid:old.uid});
 await auth.setCustomUserClaims(target.uid,{...t,attendanceTenant:tenant,attendanceRole:'user',attendanceId:employeeId,attendanceShared:true});
 await auth.updateUser(old.uid,{disabled:true});
 await auth.revokeRefreshTokens(old.uid);
 console.log('Linked. Sign out and log in to Attendance using the Leave email/password.');
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
