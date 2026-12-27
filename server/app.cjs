"use strict";
const http=require("node:http"),fs=require("node:fs"),path=require("node:path");
const crypto=require("node:crypto"),{promisify,isDeepStrictEqual}=require("node:util"),{DatabaseSync}=require("node:sqlite");
const scrypt=promisify(crypto.scrypt);
const {setup:makeRelease,fieldsForSignup}=require("./release.cjs");
const DAY=86400000;
const origin=new URL(process.env.FAWJNA_ORIGIN||"http://127.0.0.1:8080");
if(origin.protocol!=="https:"&&!["127.0.0.1","localhost"].includes(origin.hostname))throw Error("HTTPS required outside loopback.");
process.umask(0o077);
const db=new DatabaseSync(process.env.FAWJNA_DB||"fawjna.sqlite");
db.exec(`PRAGMA foreign_keys=ON;PRAGMA busy_timeout=3000;
CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,name TEXT NOT NULL,salt TEXT NOT NULL,secret TEXT NOT NULL,created INTEGER NOT NULL,until_ms INTEGER NOT NULL DEFAULT 0,marketing INTEGER NOT NULL DEFAULT 0,profile TEXT NOT NULL DEFAULT '{}',workspace TEXT NOT NULL,rev INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES accounts(id),expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS proofs(id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES accounts(id),reference TEXT UNIQUE NOT NULL,plan TEXT NOT NULL,created INTEGER NOT NULL,reviewed INTEGER);
CREATE TABLE IF NOT EXISTS billing_owners(account TEXT PRIMARY KEY REFERENCES accounts(id));
CREATE TABLE IF NOT EXISTS proof_reviews(proof TEXT PRIMARY KEY REFERENCES proofs(id),decision TEXT NOT NULL,reason TEXT NOT NULL,reviewer TEXT NOT NULL,reviewed INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS throttles(bucket TEXT PRIMARY KEY,start INTEGER NOT NULL,hits INTEGER NOT NULL);`);
const q=s=>db.prepare(s);
const empty=()=>({groups:[],students:[],payments:[],absences:[]});
const cookieName=origin.protocol==="https:"?"__Host-fawjna":"fawjna_session";
const seal=s=>crypto.createHash("sha256").update(s).digest("hex");
const cookie=(s,age)=>`${cookieName}=${s}; Path=/; Max-Age=${age}; HttpOnly; SameSite=Lax${origin.protocol==="https:"?"; Secure":""}`;
function startSession(res,id){
 const token=crypto.randomBytes(32).toString("hex");q("DELETE FROM sessions WHERE expires <= ?").run(Date.now());
 q("INSERT INTO sessions VALUES(?,?,?)").run(seal(token),id,Date.now()+DAY*14);res.setHeader("Set-Cookie",cookie(token,86400*14));
}
function getToken(req){return (req.headers.cookie||"").split(";").map(s=>s.trim()).find(s=>s.startsWith(cookieName+"="))?.split("=")[1];}
function account(req){
 const token=getToken(req);if(!/^[a-f0-9]{64}$/.test(token||""))return;
 return q("SELECT a.* FROM sessions s JOIN accounts a ON a.id=s.account WHERE s.token=? AND s.expires>?").get(seal(token),Date.now());
}
function readonly(a){const now=Date.now();return release.archived(a.id)||a.created+7*DAY<=now&&a.until_ms<=now;}
function projection(a,req){
 const age=Date.now()-a.created;
 const p=q("SELECT p.plan,p.created,p.reviewed,r.decision,r.reason FROM proofs p LEFT JOIN proof_reviews r ON r.proof=p.id WHERE p.account=? ORDER BY p.created DESC LIMIT 1").get(a.id);
 return {id:a.id,firstName:a.name,email:a.email,trialEnds:a.created+7*DAY,subscriptionUntil:a.until_ms,marketingConsent:Boolean(a.marketing),...JSON.parse(a.profile),proof:p||null,billingOwner:isOwner(a.id),ownerUnlocked:release.unlock(a,req),ownerCodeRequired:release.ownerCodeRequired,archived:release.archived(a.id),created:a.created,trialNotice:!a.until_ms&&age>=4*DAY&&age<7*DAY?(age>=6*DAY?7:5):null,paymentRIP:release.billingEnabled?release.paymentRip:"",rev:a.rev,data:JSON.parse(a.workspace),readOnly:readonly(a)};
}
function send(res,status,out){res.writeHead(status,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});res.end(JSON.stringify(out));}
function reject(message,status=400){throw Object.assign(Error(message),{status});}
async function body(req){
 if(!String(req.headers["content-type"]||"").toLowerCase().startsWith("application/json"))reject("نوع الطلب غير صالح",415);
 const chunks=[];let len=0;for await(const chunk of req){len+=chunk.length;if(len>800000)reject("الطلب أكبر من الحد",413);chunks.push(chunk);}
 let v;try{v=JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{reject("البيانات غير صالحة");}
 if(!v||typeof v!=="object"||Array.isArray(v))reject("البيانات غير صالحة");return v;
}
function throttle(bucket){
 const now=Date.now(),row=q("SELECT start,hits FROM throttles WHERE bucket=?").get(bucket);
 if(row&&now-row.start<900000){if(row.hits>=12)reject("محاولات كثيرة، حاول لاحقًا",429);q("UPDATE throttles SET hits=hits+1 WHERE bucket=?").run(bucket);}
 else{q("DELETE FROM throttles WHERE start<?").run(now-900000);q("INSERT OR REPLACE INTO throttles VALUES(?,?,1)").run(bucket,now);}
}
function harden(value,depth=0){
 if(value===null||typeof value!=="object")return;
 if(depth>32)reject("السجل متداخل أكثر من المسموح");
 for(const [key,item] of Object.entries(value)){
  if(["__proto__","prototype","constructor"].includes(key))reject("مفتاح غير صالح في السجل");
  harden(item,depth+1);
 }
}
function cleanSpace(v){
 if(!v||typeof v!=="object"||Array.isArray(v))reject("سجل غير صالح");
 harden(v);
 const out=empty();
 for(const k of ["groups","students","payments","absences","expenses"]){if(v[k]===undefined&&k==="expenses")continue;if(!Array.isArray(v[k])||v[k].length>12000||v[k].some(x=>!x||typeof x!=="object"||Array.isArray(x)))reject("سجل غير صالح");out[k]=v[k];}
 for(const k of ["sessions","monthly"]){if(v[k]===undefined)continue;if(!v[k]||typeof v[k]!=="object"||Array.isArray(v[k])||Object.keys(v[k]).length>10000)reject("سجل غير صالح");out[k]=v[k];}
 return out;
}
const files={"/":"index.html","/index.html":"index.html","/app":"index.html","/css/styles.css":"css/styles.css","/js/config.js":"js/config.js","/js/books.js":"js/books.js","/js/workflows.js":"js/workflows.js","/js/daily.js":"js/daily.js","/js/app.js":"js/app.js","/js/release.js":"js/release.js","/js/connection.js":"js/connection.js"};
function isOwner(id){return !!q("SELECT account FROM billing_owners WHERE account=?").get(id);}
const release=makeRelease({db,q,origin,seal,body,send,reject,throttle,getToken,isOwner,readonly,cleanSpace});
const pixelId=/^[0-9]{5,30}$/.test(process.env.FAWJNA_META_PIXEL_ID||"")?process.env.FAWJNA_META_PIXEL_ID:"";
const supportPhone=/^\+[1-9][0-9]{6,14}$/.test(process.env.FAWJNA_SUPPORT_PHONE||"")?process.env.FAWJNA_SUPPORT_PHONE:"";
const review=(id,decision,reason,reviewer)=>{
 db.exec("BEGIN IMMEDIATE");
 try{
  const p=q("SELECT * FROM proofs WHERE id=?").get(id);if(!p||p.reviewed)reject("عملية غير موجودة أو تمت مراجعتها",409);
  if(p.account===reviewer)reject("لا تراجع تحويل حسابك الشخصي",403);
  if(!["approved","rejected"].includes(decision)||!reason||reason.length>250)reject("القرار وسبب المراجعة مطلوبان");
  const a=q("SELECT until_ms FROM accounts WHERE id=?").get(p.account),now=Date.now();
  if(decision==="approved"){
   const live=q("SELECT created FROM accounts WHERE id=?").get(p.account);
   q("UPDATE accounts SET until_ms=? WHERE id=?").run(Math.max(a.until_ms,live.created+7*DAY,now)+(p.plan==="year"?365:30)*DAY,p.account);
   q("DELETE FROM archives WHERE account=?").run(p.account);
  }
  q("INSERT INTO proof_reviews(proof,decision,reason,reviewer,reviewed) VALUES(?,?,?,?,?)").run(id,decision,reason,reviewer,now);
  q("UPDATE proofs SET reviewed=? WHERE id=?").run(now,id);db.exec("COMMIT");
 }catch(e){db.exec("ROLLBACK");throw e}
};
async function handler(req,res){
 res.setHeader("X-Content-Type-Options","nosniff");res.setHeader("Referrer-Policy","same-origin");
 if(origin.protocol==="https:")res.setHeader("Strict-Transport-Security","max-age=31536000");
 const method=req.method,pathname=new URL(req.url,origin).pathname;
 if(pathname==="/app/"&&method==="GET"){res.writeHead(308,{Location:"/app"+new URL(req.url,origin).search, "Cache-Control":"no-store"});return res.end();}
 if(files[pathname]&&method==="GET"){
  const f=files[pathname],ext=path.extname(f);let content=fs.readFileSync(path.join(__dirname,"..",f),"utf8");
  if(f==="js/config.js")content+="\nObject.assign(window.FAWJNA_CONFIG,"+JSON.stringify({serverMode:true,billingReview:release.billingEnabled,pixelId,supportPhone,mailEnabled:release.mailEnabled})+");\n";
  if(ext===".html"){
   const marketing=Boolean(pixelId&&pathname==="/"),script=marketing?" https://connect.facebook.net":"",request=marketing?" https://www.facebook.com https://connect.facebook.net":"";
   res.setHeader("Content-Security-Policy","default-src 'self'; script-src 'self'"+script+"; style-src 'self' 'unsafe-inline'; img-src 'self' data:"+request+"; connect-src 'self'"+request+"; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self';");
  }
  res.writeHead(200,{"Content-Type":{".js":"text/javascript",".css":"text/css",".html":"text/html"}[ext]+"; charset=utf-8","Cache-Control":"no-store"});return res.end(content);
 }
 if(!pathname.startsWith("/api/"))return send(res,404,{error:"غير موجود"});
 if(method!=="GET"&&req.headers.origin!==origin.origin)reject("مصدر الطلب غير مقبول",403);
 if(await release.publicRoute(req,res,pathname,method))return;
 if(pathname==="/api/session"&&method==="GET"){const a=account(req);return send(res,200,{account:a?projection(a,req):null});}
 if(pathname==="/api/signout"&&method==="POST"){const s=getToken(req);if(s)q("DELETE FROM sessions WHERE token=?").run(seal(s));res.setHeader("Set-Cookie",cookie("",0));return send(res,200,{});}
 if(method==="POST"&&["/api/signup","/api/signin"].includes(pathname)){
  const v=await body(req),email=String(v.email||"").trim().toLowerCase(),password=typeof v.password==="string"?v.password:"",name=String(v.name||"").trim();
  const ip=req.socket.remoteAddress;
  throttle("ip:"+seal(ip||"unknown"));if(email.length<=200)throttle("user:"+seal(email));
  if(email.length>200||!/^[a-z0-9_.+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(email)||password.length>200||password.length<(pathname.endsWith("signup")?12:1))reject("الإيميل أو كلمة السر غير صالحين");
  let a=q("SELECT * FROM accounts WHERE email=?").get(email);
  if(pathname.endsWith("signup")){
   const profile=fieldsForSignup(v);
   if(!name||name.length>100||/[\u0000-\u001f\u007f]/.test(name)||!profile.lastName||!profile.phone||v.consent!==true)reject("الاسم واللقب ورقم هاتف جزائري صالح والموافقة مطلوبة");
   if(a)reject("الإيميل مسجل",409);
   const salt=crypto.randomBytes(24).toString("hex"),id=crypto.randomUUID(),secret=(await scrypt(password,salt,64)).toString("hex");
   const created=Date.now(),marketing=v.marketing===true;
   try{release.transaction(()=>{
    q("INSERT INTO accounts(id,email,name,salt,secret,created,marketing,profile,workspace) VALUES(?,?,?,?,?,?,?,?,?)").run(id,email,name,salt,secret,created,marketing?1:0,JSON.stringify(profile),JSON.stringify(empty()));
    release.consent(id,"terms_and_privacy",true,created);release.consent(id,"marketing",marketing,created);
   });}
   catch(e){if((e.errcode & 255)===19)reject("الإيميل مسجل",409);throw e;}
   a=q("SELECT * FROM accounts WHERE id=?").get(id);
  }else{
   const calc=await scrypt(password,a?.salt||"fawjna-dummy-no-user",64);
   const normalized=a?Buffer.from(a.secret,"hex"):Buffer.alloc(64);
   if(!crypto.timingSafeEqual(calc,normalized)||!a||q("SELECT secret FROM accounts WHERE id=?").get(a.id)?.secret!==a.secret)reject("الإيميل أو كلمة السر غير صحيحة",401);
  }
  startSession(res,a.id);return send(res,200,{account:projection(a,req)});
 }
 let a=account(req);if(!a)reject("سجّل الدخول أولًا",401);
 if(await release.authRoute(req,res,pathname,method,a))return;
 if(pathname==="/api/owner/proofs"&&method==="GET"){
  if(!release.billingEnabled)reject("غير مسموح",403);release.owner(a,req);
  return send(res,200,{proofs:q("SELECT p.id,a.email,p.reference,p.plan,p.created FROM proofs p JOIN accounts a ON a.id=p.account WHERE p.reviewed IS NULL AND p.account<>? ORDER BY p.created LIMIT 100").all(a.id)});
 }
 if(pathname==="/api/owner/review"&&method==="POST"){
  if(!release.billingEnabled)reject("غير مسموح",403);release.owner(a,req);
  const v=await body(req);review(String(v.id||""),v.decision,String(v.reason||"").trim(),a.id);
  return send(res,200,{});
 }
 if(pathname==="/api/workspace"&&method==="PUT"){
  if(readonly(a))reject("الحساب للقراءة فقط",403);
  const v=await body(req),data=cleanSpace(v.data);
  if(!Number.isSafeInteger(v.rev)||v.rev<0)reject("نسخة غير صالحة");
  const current=q("SELECT * FROM accounts WHERE id=?").get(a.id);
  if(readonly(current))reject("الحساب للقراءة فقط",403);
  if(current.rev!==v.rev)reject("تغيّرت البيانات من جهاز آخر، أعد تحميل الصفحة",409);
  const old=JSON.parse(current.workspace);
  if(old.payments.some((entry,index)=>!isDeepStrictEqual(entry,data.payments[index])))
   reject("لا تُعدّل الدفعات المسجّلة؛ أضف قيد تصحيح",409);
  if(Object.entries(old.monthly||{}).some(([period,report])=>!isDeepStrictEqual(report,data.monthly?.[period])))
   reject("تقارير الشهور المغلقة لا تُعدّل",409);
  const payById=new Map(old.payments.map(p=>[p.id,p])),reversed=new Set(old.payments.filter(p=>p.reverses).map(p=>p.reverses)),studentIds=new Set(data.students.map(s=>s.id));
  for(const payment of data.payments.slice(old.payments.length)){
   if(typeof payment.id!=="string"||!payment.id||payById.has(payment.id)||!studentIds.has(payment.studentId)||!Number.isSafeInteger(payment.at)||payment.at<0||
    typeof payment.amount!=="number"||!Number.isFinite(payment.amount)||payment.amount<0.01||payment.amount>100000000||Math.abs(payment.amount*100-Math.round(payment.amount*100))>0.000001)reject("بيانات دفعة غير صالحة");
   if(payment.reverses){
    const target=payById.get(payment.reverses);
    if(!target||target.reverses||reversed.has(payment.reverses)||target.studentId!==payment.studentId||target.amount!==payment.amount)reject("قيد التصحيح غير صالح",409);
    reversed.add(payment.reverses);
   }
   payById.set(payment.id,payment);
  }
  const now=Date.now(),row=q("UPDATE accounts SET workspace=?,rev=rev+1 WHERE id=? AND rev=? AND (created+?>? OR until_ms>?) AND NOT EXISTS(SELECT 1 FROM archives WHERE account=?)").run(JSON.stringify(data),a.id,v.rev,7*DAY,now,now,a.id);
  if(row.changes!==1){if(readonly(q("SELECT * FROM accounts WHERE id=?").get(a.id)))reject("الحساب للقراءة فقط",403);reject("تغيّرت البيانات من جهاز آخر، أعد تحميل الصفحة",409);}
  return send(res,200,{rev:v.rev+1});
 }
 if(pathname==="/api/preferences"&&method==="POST"){
  const v=await body(req);if(typeof v.marketing!=="boolean")reject("قيمة الموافقة غير صالحة");
  release.transaction(()=>{
   const flag=v.marketing?1:0;
   const result=q("UPDATE accounts SET marketing=? WHERE id=? AND marketing<>?").run(flag,a.id,flag);
   if(result.changes)release.consent(a.id,"marketing",v.marketing);
  });
  return send(res,200,{});
 }
 if(pathname==="/api/proof"&&method==="POST"){
  if(process.env.FAWJNA_ENABLE_BILLING_REVIEW!=="1")reject("التفعيل اليدوي غير مفعّل في هذه البيئة",403);
  const v=await body(req),reference=String(v.reference||"").trim();
  if(!/^[A-Za-z0-9-]{6,48}$/.test(reference)||!["month","year"].includes(v.plan))reject("تحقق من رقم العملية والباقة");
  if(q("SELECT id FROM proofs WHERE account=? AND reviewed IS NULL").get(a.id))reject("توجد عملية قيد التحقق",409);
  try{q("INSERT INTO proofs(id,account,reference,plan,created) VALUES(?,?,?,?,?)").run(crypto.randomUUID(),a.id,reference,v.plan,Date.now());}catch(e){if((e.errcode & 255)===19)reject("رقم العملية مستخدم",409);throw e;}
  return send(res,201,{state:"pending"});
 }
 return send(res,404,{error:"غير موجود"});
}
if(process.argv[2]==="billing-list"){
 console.log(q("SELECT p.id,a.email,p.reference,p.plan,p.created FROM proofs p JOIN accounts a ON a.id=p.account WHERE p.reviewed IS NULL ORDER BY p.created").all());db.close();
}else if(process.argv[2]==="billing-approve"){
 review(process.argv[3],"approved","مراجعة يدوية من المشغّل","operator-cli");console.log("approved");db.close();
}else if(process.argv[2]==="restore-workspaces"){
 const input=process.argv[3];if(!input)throw Error("Usage: restore-workspaces FILE [--apply]");
 console.log(release.restore(JSON.parse(fs.readFileSync(input,"utf8")),{apply:process.argv[4]==="--apply"}));db.close();
}else if(process.argv[2]==="restore-snapshot"){
 const input=process.argv[3];if(!input)throw Error("Usage: FAWJNA_DB=EMPTY.sqlite restore-snapshot FILE [--apply]");
 console.log(release.restoreSnapshot(JSON.parse(fs.readFileSync(input,"utf8")),{apply:process.argv[4]==="--apply"}));db.close();
}else if(process.argv[2]==="billing-grant"||process.argv[2]==="billing-revoke"){
 const email=String(process.argv[3]||"").trim().toLowerCase(),a=q("SELECT id FROM accounts WHERE email=?").get(email);
 if(!a)throw Error("Account not found");
 if(process.argv[2]==="billing-grant")q("INSERT OR IGNORE INTO billing_owners VALUES(?)").run(a.id);
 else q("DELETE FROM billing_owners WHERE account=?").run(a.id);
 console.log(process.argv[2]+" applied");db.close();
}else http.createServer((req,res)=>handler(req,res).catch(e=>{if(!res.headersSent){if(!e.status)console.error(e);send(res,e.status||500,{error:e.status?e.message:"خطأ في الخادم"});}else res.destroy();})).listen(Number(process.env.PORT||origin.port||8080),process.env.FAWJNA_BIND||"127.0.0.1");
