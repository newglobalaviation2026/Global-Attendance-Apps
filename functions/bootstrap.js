// Run with Application Default Credentials. Existing Firebase Auth account only.
const {initializeApp}=require('firebase-admin/app');
const {getAuth}=require('firebase-admin/auth');
const {createHash}=require('node:crypto');
const [username,role='admin']=process.argv.slice(2);
if(!username||!['admin','news_admin','superadmin'].includes(role))throw Error('Usage: node bootstrap.js USERNAME admin|news_admin|superadmin');
const u=username.trim().toLowerCase();
if((u==='superadmin')!==(role==='superadmin'))throw Error('Username superadmin hanya untuk role superadmin');
const key=/^[a-z0-9._-]{1,30}$/.test(u)?'u-'+Buffer.from(u).toString('hex'):'e-'+createHash('sha256').update(u).digest('hex').slice(0,60);
const email=key+'@attendance.global-aviation.invalid';
initializeApp({projectId:'e-project-aviation'});
(async()=>{const auth=getAuth(),user=await auth.getUserByEmail(email);if(user.customClaims?.attendanceTenant&&user.customClaims.attendanceTenant!=='global-aviation-attendance')throw Error('Tenant berbeda');if(role==='superadmin'&&user.uid.startsWith('ga-'))throw Error('Buat akun Super Admin terpisah melalui Firebase Authentication');await auth.setCustomUserClaims(user.uid,{...user.customClaims,attendanceTenant:'global-aviation-attendance',attendanceRole:role==='superadmin'?'admin':role,attendanceSuperAdmin:role==='superadmin',attendanceId:'staff-'+user.uid});await auth.revokeRefreshTokens(user.uid);console.log('Role diatur:',role,email)})().catch(e=>{console.error(e.message);process.exitCode=1});
