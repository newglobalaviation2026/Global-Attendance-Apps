// Run with Application Default Credentials. Existing Firebase Auth account only.
const {initializeApp}=require('firebase-admin/app');
const {getAuth}=require('firebase-admin/auth');
const {createHash}=require('node:crypto');
const [username,role='admin']=process.argv.slice(2);
if(!username||!['admin','news_admin'].includes(role))throw Error('Usage: node bootstrap.js USERNAME admin|news_admin');
const u=username.trim().toLowerCase();
const key=/^[a-z0-9._-]{1,30}$/.test(u)?'u-'+Buffer.from(u).toString('hex'):'e-'+createHash('sha256').update(u).digest('hex').slice(0,60);
const email=key+'@attendance.global-aviation.invalid';
initializeApp({projectId:'e-project-aviation'});
(async()=>{const auth=getAuth(),user=await auth.getUserByEmail(email);if(user.customClaims?.attendanceTenant&&user.customClaims.attendanceTenant!=='global-aviation-attendance')throw Error('Tenant berbeda');await auth.setCustomUserClaims(user.uid,{...user.customClaims,attendanceTenant:'global-aviation-attendance',attendanceRole:role,attendanceId:'staff-'+user.uid});console.log('Role diatur:',role,email)})().catch(e=>{console.error(e.message);process.exitCode=1});
