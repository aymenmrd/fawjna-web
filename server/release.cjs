"use strict";
const crypto=require("node:crypto");
const {spawn}=require("node:child_process");
const {xlsx}=require("./xlsx.cjs");
const XLSX="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const {promisify}=require("node:util");
const scrypt=promisify(crypto.scrypt);
const DAY=86400000;
const LEGAL="2026-12-27-v1";
const normalizePhone=v=>{
 const s=typeof v==="string"?v.trim().replace(/[٠-٩۰-۹]/g,x=>String(x.charCodeAt(0)&15)).replace(/[ ().-]/g,""):"";
 if(/^0[567][0-9]{8}$/.test(s))return "+213"+s.slice(1);
 if(/^(\+213|00213)[567][0-9]{8}$/.test(s))return "+213"+s.slice(-9);
 return "";
};
const field=(value,max=100)=>typeof value==="string"?value.trim().replace(/[\u0000-\u001f\u007f]/g,"").slice(0,max):"";
const csv=rows=>"\ufeff"+rows.map(row=>row.map(value=>{
 let s=String(value??"");if(/^\s*[=+@-]|^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';
}).join(",")).join("\r\n")+"\r\n";
function download(res,type,name,content){
 res.writeHead(200,{"Content-Type":type,"Content-Disposition":'attachment; filename="'+name+'"',"Cache-Control":"no-store"});
 res.end(content);return true;
}
function fieldsForSignup(v){
 return {lastName:field(v.lastName),phone:normalizePhone(v.phone),subject:field(v.subject,80),wilaya:field(v.wilaya,80)};
}
function setup({db,q,origin,seal,body,send,reject,throttle,getToken,isOwner,readonly,cleanSpace}){
 const ownerCode=process.env.FAWJNA_OWNER_CODE||"", sender=process.env.FAWJNA_MAIL_FROM||"", sendmail=process.env.FAWJNA_SENDMAIL||"";
 const billingEnabled=process.env.FAWJNA_ENABLE_BILLING_REVIEW==="1";
 const ownerCodeRequired=Boolean(ownerCode||origin.protocol==="https:");
 const rip=process.env.FAWJNA_PAYMENT_RIP||"";
 if(ownerCode&&(ownerCode.length<16||ownerCode.length>200))throw Error("FAWJNA_OWNER_CODE must be 16–200 characters.");
 if(billingEnabled&&origin.protocol==="https:"&&!ownerCode)throw Error("Set FAWJNA_OWNER_CODE before enabling production billing.");
 if(rip&&!/^[0-9 ]{18,30}$/.test(rip))throw Error("Invalid FAWJNA_PAYMENT_RIP.");
 if(billingEnabled&&origin.protocol==="https:"&&!rip)throw Error("Set FAWJNA_PAYMENT_RIP before enabling production billing.");
 const mailEnabled=Boolean(/^\/[^\r\n]+$/.test(sendmail)&&/^[0-9A-Z_.+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i.test(sender));
 db.exec(`
 CREATE TABLE IF NOT EXISTS consent_events(id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES accounts(id),kind TEXT NOT NULL,allowed INTEGER NOT NULL,version TEXT NOT NULL,created INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS owner_unlocks(token TEXT PRIMARY KEY REFERENCES sessions(token) ON DELETE CASCADE,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS owner_cursor(owner TEXT PRIMARY KEY REFERENCES accounts(id),registrations_seen INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS owner_audit(id TEXT PRIMARY KEY,actor TEXT NOT NULL REFERENCES accounts(id),action TEXT NOT NULL,detail TEXT NOT NULL,created INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS archives(account TEXT PRIMARY KEY REFERENCES accounts(id),owner TEXT NOT NULL REFERENCES accounts(id),created INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS reviews(id TEXT PRIMARY KEY,account TEXT NOT NULL UNIQUE REFERENCES accounts(id),rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),comment TEXT NOT NULL,display_name TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN ('pending','approved','rejected')),created INTEGER NOT NULL,published_at INTEGER);
 CREATE TABLE IF NOT EXISTS password_resets(token TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES accounts(id),expires INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS resets_account_idx ON password_resets(account);
 `);
 function transaction(fn){
  db.exec("BEGIN IMMEDIATE");
  try{const result=fn();db.exec("COMMIT");return result;}
  catch(e){db.exec("ROLLBACK");throw e;}
 }
 const archived=id=>Boolean(q("SELECT account FROM archives WHERE account=?").get(id));
 const unlock=(a,req)=>Boolean(isOwner(a.id)&&(!ownerCodeRequired||(ownerCode&&q("SELECT u.token FROM owner_unlocks u JOIN sessions s ON s.token=u.token WHERE u.token=? AND u.expires>? AND s.account=?").get(seal(getToken(req)||""),Date.now(),a.id))));
 const owner=(a,req)=>{if(!unlock(a,req))reject("الدخول إلى لوحة المالك يتطلب صلاحية ورمزًا صالحًا",403);};
 const audit=(actor,action,detail="")=>q("INSERT INTO owner_audit VALUES(?,?,?,?,?)").run(crypto.randomUUID(),actor,action,detail,Date.now());
 const consent=(id,kind,allowed,created=Date.now())=>q("INSERT INTO consent_events VALUES(?,?,?,?,?,?)").run(crypto.randomUUID(),id,kind,allowed?1:0,LEGAL,created);
 const canArchive=id=>q("SELECT id FROM accounts WHERE id=? AND created+?<=? AND until_ms=0 AND NOT EXISTS(SELECT 1 FROM billing_owners WHERE account=?) AND NOT EXISTS(SELECT 1 FROM proofs p LEFT JOIN proof_reviews r ON r.proof=p.id WHERE p.account=? AND (p.reviewed IS NULL OR r.decision='approved'))").get(id,7*DAY,Date.now(),id,id);
 function backup(actor){
  return transaction(()=>{
   audit(actor,"backup_download");
   return {format:"fawjna-owner-backup-v1",createdAt:Date.now(),tables:{
    accounts:q("SELECT id,email,name,created,until_ms,marketing,profile,workspace,rev FROM accounts").all(),
    proofs:q("SELECT * FROM proofs").all(),proof_reviews:q("SELECT * FROM proof_reviews").all(),consent_events:q("SELECT * FROM consent_events").all(),
    reviews:q("SELECT * FROM reviews").all(),archives:q("SELECT * FROM archives").all(),owner_audit:q("SELECT * FROM owner_audit").all(),owner_cursor:q("SELECT * FROM owner_cursor").all()
   }};
  });
 }
 function restore(data,{apply=false}={}){
  if(!data||data.format!=="fawjna-owner-backup-v1"||!Array.isArray(data.tables?.accounts)||!data.tables.accounts.length)reject("صيغة النسخة الاحتياطية غير معروفة");
  // Restore only same-identity workspace snapshots. An operational DB snapshot is required for account, payment, and consent disaster recovery.
  return transaction(()=>{
   const ids=new Set();
   for(const a of data.tables.accounts){
    if(ids.has(a.id))reject("معرّف مكرر في النسخة الاحتياطية");
    ids.add(a.id);
    const current=q("SELECT email FROM accounts WHERE id=?").get(a.id);
    if(!current||current.email!==a.email)reject("هوية حساب غير مطابقة؛ استرجع النسخة التشغيلية أولًا");
    const workspace=JSON.stringify(cleanSpace(JSON.parse(a.workspace)));
    if(apply)q("UPDATE accounts SET workspace=?,rev=rev+1 WHERE id=?").run(workspace,a.id);
   }
   return {accounts:ids.size,applied:apply,scope:"workspace_only"};
  });
 }
 function restoreSnapshot(data,{apply=false}={}){
  if(!data||data.format!=="fawjna-owner-backup-v1"||!Array.isArray(data.tables?.accounts)||!data.tables.accounts.length)reject("صيغة النسخة الاحتياطية غير معروفة");
  const names={proofs:["id","account","reference","plan","created","reviewed"],proof_reviews:["proof","decision","reason","reviewer","reviewed"],
   consent_events:["id","account","kind","allowed","version","created"],reviews:["id","account","rating","comment","display_name","state","created","published_at"],
   archives:["account","owner","created"],owner_audit:["id","actor","action","detail","created"],owner_cursor:["owner","registrations_seen"]};
  db.exec("BEGIN IMMEDIATE");
  try{
   if(q("SELECT id FROM accounts LIMIT 1").get())reject("الاسترجاع الكامل مسموح فقط في قاعدة فارغة");
   const insert=q("INSERT INTO accounts(id,email,name,salt,secret,created,until_ms,marketing,profile,workspace,rev) VALUES(?,?,?,?,?,?,?,0,?,?,?)");
   for(const a of data.tables.accounts){
    if(typeof a.id!=="string"||!/^[-0-9a-f]{36}$/.test(a.id)||typeof a.email!=="string"||!/^[a-z0-9_.+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(a.email)||
       ![a.created,a.until_ms,a.rev].every(v=>Number.isSafeInteger(v)&&v>=0))reject("بيانات حساب غير صالحة");
    const profile=fieldsForSignup(JSON.parse(a.profile)),workspace=cleanSpace(JSON.parse(a.workspace));
    insert.run(a.id,a.email,field(a.name),crypto.randomBytes(24).toString("hex"),crypto.randomBytes(64).toString("hex"),
     a.created,a.until_ms,JSON.stringify(profile),JSON.stringify(workspace),a.rev);
   }
   for(const [table,cols] of Object.entries(names)){
    const rows=data.tables[table];if(!Array.isArray(rows))reject("جدول غير موجود في النسخة");
    const put=q("INSERT INTO "+table+"("+cols.join(",")+") VALUES("+cols.map(()=>"?").join(",")+")");
    for(const row of rows)put.run(...cols.map(c=>{const v=row[c];if(v!==null&&typeof v!=="string"&&typeof v!=="number")reject("قيمة غير صالحة في النسخة");return v;}));
   }
   for(const a of data.tables.accounts)consent(a.id,"marketing",false);
   db.exec(apply?"COMMIT":"ROLLBACK");
   return {accounts:data.tables.accounts.length,applied:apply,scope:"sanitized_snapshot_no_sessions_passwords_or_owner_grants"};
  }catch(e){db.exec("ROLLBACK");throw e;}
 }
 function publicReviews(){
  const stats=q("SELECT COUNT(*) AS count,ROUND(AVG(rating),1) AS average FROM reviews WHERE state='approved'").get();
  const reviews=q("SELECT rating,comment,display_name AS displayName,published_at AS publishedAt FROM reviews WHERE state='approved' ORDER BY published_at DESC,id LIMIT 20").all();
  return {...stats,reviews};
 }
 function getOwnerRows(after=""){
  return q(`SELECT a.id,a.email,a.name,a.created,a.until_ms,a.marketing,a.profile,
   EXISTS(SELECT 1 FROM archives ar WHERE ar.account=a.id) AS archived,
   (SELECT CASE WHEN p.reviewed IS NULL THEN 'pending' ELSE r.decision END FROM proofs p LEFT JOIN proof_reviews r ON r.proof=p.id WHERE p.account=a.id ORDER BY p.created DESC,p.id LIMIT 1) AS proof_state,
   EXISTS(SELECT 1 FROM billing_owners WHERE account=a.id) OR EXISTS(SELECT 1 FROM proofs p JOIN proof_reviews r ON r.proof=p.id WHERE p.account=a.id AND r.decision='approved') AS protected
   FROM accounts a WHERE a.id>? ORDER BY a.id LIMIT 501`).all(after);
 }
 function ownerProjection(x){
  const user=JSON.parse(x.profile),now=Date.now();
  const state=x.archived?"archived":x.proof_state==="pending"?"pending":x.until_ms>now?"active":x.created+7*DAY>now?"trial":"expired";
  return {id:x.id,email:x.email,name:x.name,lastName:user.lastName||"",phone:user.phone||"",wilaya:user.wilaya||"",subject:user.subject||"",marketingConsent:Boolean(x.marketing),created:x.created,archived:Boolean(x.archived),state,archiveEligible:!x.archived&&!x.protected&&x.until_ms===0&&state==="expired"};
 }
 function escapeMail(s){return s.replace(/[\r\n]/g,"");}
 function dispatch(email,token){
  const url=new URL("/app",origin);url.hash="reset="+token;
  const subject="=?UTF-8?B?"+Buffer.from("استرجاع كلمة سر فوجنا").toString("base64")+"?=";
  return new Promise(resolve=>{
   const child=spawn(sendmail,["-i","-t"],{stdio:["pipe","ignore","ignore"],timeout:8000});
   child.once("error",()=>resolve(false));child.once("close",code=>resolve(code===0));
   child.stdin.on("error",()=>{});
   child.stdin.end("From: "+escapeMail(sender)+"\r\nTo: "+escapeMail(email)+"\r\nSubject: "+subject+"\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: 8bit\r\n\r\nهذا رابط استرجاع كلمة السر، صالح لـ 30 دقيقة ويُستعمل مرة واحدة. تجاهله إذا لم تطلبه.\r\n"+url.href+"\r\n");
  });
 }
 async function publicRoute(req,res,pathname,method){
  if(pathname==="/api/reviews"&&method==="GET"){send(res,200,publicReviews());return true;}
  if(pathname==="/api/password/request"&&method==="POST"){
   const v=await body(req),email=field(v.email,200).toLowerCase(),headerSafe=/^[A-Z0-9_.+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i.test(email);
   throttle("reset-ip:"+seal(req.socket.remoteAddress||"unknown"));throttle("reset-user:"+seal(email));
   if(!mailEnabled)reject("خدمة الاسترجاع البريدية غير مفعّلة بعد",503);
   const a=headerSafe?q("SELECT id FROM accounts WHERE email=?").get(email):null;
   if(a){
    const token=crypto.randomBytes(32).toString("hex");
    transaction(()=>{q("DELETE FROM password_resets WHERE account=? OR expires<=?").run(a.id,Date.now());q("INSERT INTO password_resets VALUES(?,?,?)").run(seal(token),a.id,Date.now()+30*60000);});
    // Do not block the generic reply on mail delivery or reveal whether the account exists.
    void dispatch(email,token).then(sent=>{if(!sent)q("DELETE FROM password_resets WHERE token=?").run(seal(token));});
   }
   send(res,200,{});return true;
  }
  if(pathname==="/api/password/reset"&&method==="POST"){
   const v=await body(req),token=typeof v.token==="string"?v.token:"",password=typeof v.password==="string"?v.password:"";
   throttle("reset-redeem-ip:"+seal(req.socket.remoteAddress||"unknown"));
   if(!/^[a-f0-9]{64}$/.test(token)||password.length<12||password.length>200)reject("الرابط أو كلمة السر غير صالحين");
   const hash=seal(token);
   if(!q("SELECT account FROM password_resets WHERE token=? AND expires>?").get(hash,Date.now()))reject("الرابط منتهي أو مستخدم");
   const salt=crypto.randomBytes(24).toString("hex"),secret=(await scrypt(password,salt,64)).toString("hex");
   transaction(()=>{
    const t=q("SELECT account FROM password_resets WHERE token=? AND expires>?").get(hash,Date.now());if(!t)reject("الرابط منتهي أو مستخدم");
    q("UPDATE accounts SET salt=?,secret=? WHERE id=?").run(salt,secret,t.account);
    q("DELETE FROM password_resets WHERE account=?").run(t.account);q("DELETE FROM sessions WHERE account=?").run(t.account);
   });
   send(res,200,{});return true;
  }
  return false;
 }
 async function authRoute(req,res,pathname,method,a){
  if(pathname==="/api/owner/unlock"&&method==="POST"){
   if(!isOwner(a.id)||ownerCodeRequired&&!ownerCode)reject("غير مسموح",403);
   if(ownerCode){
    throttle("owner-ip:"+seal(req.socket.remoteAddress||"unknown"));throttle("owner-user:"+seal(a.id));
    const v=await body(req),code=typeof v.code==="string"?v.code:"";
    if(code.length>200||!crypto.timingSafeEqual(Buffer.from(seal(code),"hex"),Buffer.from(seal(ownerCode),"hex")))reject("رمز المالك غير صحيح",403);
    q("INSERT OR REPLACE INTO owner_unlocks VALUES(?,?)").run(seal(getToken(req)),Date.now()+30*60000);
   }
   send(res,200,{ownerUnlocked:true});return true;
  }
  if(pathname==="/api/owner/accounts"&&method==="GET"){
   owner(a,req);
   const after=new URL(req.url,origin).searchParams.get("cursor")||"";
   const rows=getOwnerRows(after);
   const totals=q("SELECT COUNT(*) AS teachers,COALESCE(SUM(json_array_length(workspace,'$.groups')),0) AS groups,COALESCE(SUM(json_array_length(workspace,'$.students')),0) AS enrollments FROM accounts WHERE NOT EXISTS(SELECT 1 FROM archives WHERE account=accounts.id) AND NOT EXISTS(SELECT 1 FROM billing_owners WHERE account=accounts.id)").get();
   const seen=q("SELECT registrations_seen FROM owner_cursor WHERE owner=?").get(a.id)?.registrations_seen||0;
   const recent=q("SELECT id,email,name,profile,created FROM accounts WHERE created>? AND id<>? ORDER BY created DESC LIMIT 20").all(seen,a.id).map(x=>{const p=JSON.parse(x.profile);return {id:x.id,email:x.email,name:x.name,lastName:p.lastName||"",phone:p.phone||"",created:x.created};});
   const unreadRegistrations=q("SELECT COUNT(*) AS count FROM accounts WHERE created>? AND id<>?").get(seen,a.id).count;
   send(res,200,{accounts:rows.slice(0,500).map(ownerProjection),nextCursor:rows.length===501?rows[499].id:null,
    recent,unreadRegistrations,summary:{...totals,averageStudentsPerGroup:totals.groups?Math.round(10*totals.enrollments/totals.groups)/10:0}});return true;
  }
  if(pathname==="/api/owner/registrations/seen"&&method==="POST"){
   owner(a,req);q("INSERT OR REPLACE INTO owner_cursor VALUES(?,?)").run(a.id,Date.now());send(res,200,{});return true;
  }
  if(["/api/owner/accounts.csv","/api/owner/accounts.xlsx"].includes(pathname)&&method==="GET"){
   owner(a,req);const marketing=new URL(req.url,origin).searchParams.get("marketing")==="1";
   const data=[["الاسم","اللقب","الهاتف","البريد","الولاية","المادة","الاشتراك","تاريخ التسجيل"]];
   const labels={active:"مفعّل",pending:"قيد التحقق",trial:"تجربة",expired:"منتهي",archived:"مؤرشف"};
   let after="";
   for(;;){
    const rows=getOwnerRows(after);
    for(const raw of rows.slice(0,500)){
     const x=ownerProjection(raw);if(marketing&&!x.marketingConsent)continue;
     data.push([x.name,x.lastName,x.phone,x.email,x.wilaya,x.subject,labels[x.state],new Date(x.created).toISOString()]);
    }
    if(rows.length<=500)break;after=rows[499].id;
   }
   audit(a.id,marketing?"marketing_export":"accounts_export");
   if(pathname.endsWith(".xlsx"))return download(res,XLSX,marketing?"fawjna-marketing.xlsx":"fawjna-accounts.xlsx",xlsx([[marketing?"الموافقات التسويقية":"الأساتذة",data]]));
   return download(res,"text/csv; charset=utf-8",marketing?"fawjna-marketing.csv":"fawjna-accounts.csv",csv(data));
  }
  if(pathname==="/api/owner/backup"&&method==="POST"){
   owner(a,req);return download(res,"application/json; charset=utf-8","fawjna-owner-backup.json",JSON.stringify(backup(a.id)));
  }
  if(["/api/owner/archive","/api/owner/unarchive"].includes(pathname)&&method==="POST"){
   owner(a,req);const v=await body(req),ids=Array.isArray(v.ids)?v.ids:[];
   if(!ids.length||ids.length>200||ids.some(id=>typeof id!=="string"||!/^[a-f0-9-]{36}$/.test(id)))reject("اختر حسابات صالحة");
   const add=pathname.endsWith("/archive");if(add&&v.confirm!=="أرشفة")reject("اكتب أرشفة للتأكيد");
   transaction(()=>{
    for(const id of new Set(ids)){
     if(add){
      if(!canArchive(id))reject("الحساب نشط أو دفع سابقًا أو لديه تحويل قيد التحقق",409);
      q("INSERT OR IGNORE INTO archives VALUES(?,?,?)").run(id,a.id,Date.now());
     }else q("DELETE FROM archives WHERE account=?").run(id);
    }
    audit(a.id,add?"archive_accounts":"restore_accounts",JSON.stringify([...new Set(ids)]));
   });
   send(res,200,{});return true;
  }
  if(pathname==="/api/review"&&method==="GET"){
   send(res,200,{review:q("SELECT rating,comment,state,created,published_at AS publishedAt FROM reviews WHERE account=?").get(a.id)||null});return true;
  }
  if(pathname==="/api/review"&&method==="POST"){
   if(readonly(a))reject("الحساب للقراءة فقط",403);
   const v=await body(req),comment=field(v.comment,600);
   if(!Number.isInteger(v.rating)||v.rating<1||v.rating>5||!comment||v.publicConsent!==true)reject("اختر التقييم وأضف تعليقًا ووافق على نشر اسمك الأول معه");
   q("INSERT INTO reviews VALUES(?,?,?,?,?,'pending',?,NULL) ON CONFLICT(account) DO UPDATE SET id=excluded.id,rating=excluded.rating,comment=excluded.comment,display_name=excluded.display_name,state='pending',created=excluded.created,published_at=NULL")
    .run(crypto.randomUUID(),a.id,v.rating,comment,(a.name.split(/\s+/)[0]||"").slice(0,60),Date.now());
   send(res,200,{state:"pending"});return true;
  }
  if(pathname==="/api/owner/reviews"&&method==="GET"){
   owner(a,req);send(res,200,{reviews:q("SELECT id,rating,comment,display_name AS displayName,state,created FROM reviews ORDER BY state='pending' DESC,created DESC LIMIT 100").all()});return true;
  }
  if(pathname==="/api/owner/reviews"&&method==="POST"){
   owner(a,req);const v=await body(req);
   if(typeof v.id!=="string"||!["approved","rejected"].includes(v.decision))reject("قرار غير صالح");
   transaction(()=>{
    const rr=q("UPDATE reviews SET state=?,published_at=? WHERE id=? AND state='pending'").run(v.decision,v.decision==="approved"?Date.now():null,v.id);
    if(rr.changes!==1)reject("التقييم غير موجود أو تمت مراجعته",409);
    audit(a.id,"review_"+v.decision,v.id);
   });
   send(res,200,{});return true;
  }
  if(["/api/export","/api/export.xlsx"].includes(pathname)&&method==="GET"){
   const d=JSON.parse(a.workspace),data=[["القسم","المعرّف","البيانات"]];
   if(pathname.endsWith(".xlsx")){
    const season=x=>Array.isArray(d[x])?d[x]:Object.values(d[x]||{});
    const sheet=(name,rows,keys)=>[name,[keys.map(k=>k[1]),...rows.map(row=>keys.map(([k])=>typeof row[k]==="object"&&row[k]!==null?JSON.stringify(row[k]):row[k]))]];
    const more=(key,name,keys)=>sheet(name,season(key),keys);
    const id=["id","المعرّف"],label=["name","الاسم"],student=["studentId","معرف التلميذ"],group=["groupId","معرف الفوج"],amount=["amount","المبلغ (دج)"],period=["period","الشهر"],record=["at","تاريخ السجل (مللي ثانية)"];
    const all=[
     more("groups","الأفواج",[id,label,["subject","المادة"],["level","المستوى"],["billing","نوع الدفع"],["fee","السعر (دج)"],["schedule","الجدول"],["capacity","السعة"]]),
     more("students","التلاميذ والتسجيلات",[id,label,group,["personId","معرّف الملف"],["parentPhone","هاتف الولي"],["joinedAt","تاريخ الالتحاق (مللي ثانية)"],["waiting","انتظار"]]),
     more("payments","الدفعات",[id,student,period,amount,record,["reverses","إلغاء دفعة"],["balanceAfter","الباقي وقت الدفع"]]),
     more("absences","الغياب",[id,student,group,record,["date","التاريخ"]]),
     more("sessions","نداءات الحصص",[group,["date","التاريخ"],["slotId","الحصة"],["states","الحضور"]]),
     more("expenses","المصاريف",[id,label,["month","الشهر"],amount]),
     more("monthly","التقارير المغلقة",[["month","الشهر"],["charge","المستحق (دج)"],["paid","المحصّل (دج)"],["balance","الباقي (دج)"],["expenses","المصاريف (دج)"]])
    ];
    const profile=JSON.parse(a.profile),raw=[["القسم","المعرّف","الجزء","البيانات الأصلية JSON"]];
    for(const [section,rows] of Object.entries(d))for(const [key,row] of Object.entries(rows)){
     const json=Array.from(JSON.stringify(row));
     for(let offset=0;offset<json.length;offset+=12000)raw.push([section,key,offset/12000+1,json.slice(offset,offset+12000).join("")]);
    }
    all.unshift(["ملف الحساب",[["الحقل","القيمة"],["الاسم",a.name],["اللقب",profile.lastName],["البريد",a.email],["الهاتف",profile.phone],["الولاية",profile.wilaya],["المادة",profile.subject],["تاريخ التسجيل",new Date(a.created).toISOString()],["انتهاء الاشتراك",a.until_ms?new Date(a.until_ms).toISOString():""],["موافقة التسويق",a.marketing?"نعم":"لا"]]]);
    all.push(["السجل الأصلي",raw]);
    return download(res,XLSX,"fawjna-workspace.xlsx",xlsx(all));
   }
   for(const [section,rows] of Object.entries(d)){
    for(const [i,row] of Object.entries(rows))data.push([section,row?.id||i,JSON.stringify(row)]);
   }
   return download(res,"text/csv; charset=utf-8","fawjna-archive.csv",csv(data));
  }
  return false;
 }
 return {transaction,archived,unlock,owner,consent,restore,restoreSnapshot,billingEnabled,paymentRip:rip,ownerCodeRequired,mailEnabled,publicRoute,authRoute};
}
module.exports={setup,fieldsForSignup,LEGAL};
