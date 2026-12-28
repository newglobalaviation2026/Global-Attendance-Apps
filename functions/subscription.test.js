const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const code=fs.readFileSync(path.join(__dirname,'index.js'),'utf8'),ts=n=>({toMillis:()=>n}),now=10000;
const valid={plan:'trial_7',periodStart:ts(now-100),expiresAt:ts(now+100)};
const authReq={uid:'a',token:{attendanceTenant:'global-aviation-attendance',attendanceRole:'admin',attendanceId:'1'}};
const calls={attendanceWrite:{auth:authReq,data:{path:'artifacts/global-aviation-attendance/public/data/news/news-1',remove:true}},attendanceAccount:{auth:authReq,data:{action:'staffProfile'}},attendanceEmployeeReset:{data:{email:'test@example.invalid'},rawRequest:{ip:'test'}}};
function harness(license){
 let reads=0,operations=0;
 const db={doc(p){if(p==='skyopsSubscription/license')return {get:async()=>{reads++;if(license instanceof Error)throw license;return {exists:!!license,data:()=>license,readTime:ts(now)}}};return {get:async()=>{operations++;return {data:()=>({email:'test@example.invalid'})}},delete:async()=>{operations++}}},collection(){return {doc:()=>({})}},runTransaction:async()=>{operations++;return false}};
 const auth={getUser:async()=>({uid:'a',disabled:false,customClaims:authReq.token})};
 class HttpsError extends Error{constructor(code,msg){super(msg);this.code=code}}
 const ctx={exports:{},require:n=>n==='node:crypto'?require(n):({'firebase-functions/v2/https':{onCall:(_,fn)=>fn,HttpsError},'firebase-admin/app':{initializeApp(){}},'firebase-admin/firestore':{getFirestore:()=>db},'firebase-admin/auth':{getAuth:()=>auth}}[n])};
 vm.runInNewContext(code,ctx);
 return {invoke:(name,req=calls[name])=>ctx.exports[name](req),reads:()=>reads,operations:()=>operations};
}
for(const name of Object.keys(calls)){
 for(const [state,license,err] of [
 ['expired',{...valid,expiresAt:ts(now-1)},'permission-denied'],
 ['exact expiry',{...valid,expiresAt:ts(now)},'permission-denied'],
 ['missing',null,'permission-denied'],
 ['future start',{...valid,periodStart:ts(now+1)},'permission-denied'],
 ['bad plan',{...valid,plan:'bad'},'permission-denied'],
 ['malformed expiry',{...valid,expiresAt:'tomorrow'},'permission-denied'],
 ['read failure',new Error('offline'),'unavailable']
 ])test(name+' '+state,async()=>{const f=harness(license);await assert.rejects(f.invoke(name),{code:err});assert.equal(f.reads(),1);assert.equal(f.operations(),0)});
 for(const [state,license] of [['trial',valid],['annual',{...valid,plan:'12_months'}],['lifetime',{...valid,plan:'lifetime',expiresAt:null}]])test(name+' active '+state,async()=>{const f=harness(license);await f.invoke(name);assert.equal(f.reads(),1);assert.equal(f.operations(),1)});
}
test('unauthenticated writes rejected before lookup',async()=>{const f=harness(valid);await assert.rejects(f.invoke('attendanceWrite',{data:calls.attendanceWrite.data}),{code:'permission-denied'});assert.equal(f.reads(),0);assert.equal(f.operations(),0)});
test('invalid reset address rejected before lookup',async()=>{const f=harness(valid);await assert.rejects(f.invoke('attendanceEmployeeReset',{data:{email:'bad'}}),{code:'invalid-argument'});assert.equal(f.reads(),0);assert.equal(f.operations(),0)});
