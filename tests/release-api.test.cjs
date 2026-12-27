"use strict";
const assert=require("node:assert/strict"),{spawn,spawnSync}=require("node:child_process"),fs=require("node:fs"),os=require("node:os"),path=require("node:path"),{DatabaseSync}=require("node:sqlite");
const folder=fs.mkdtempSync(path.join(os.tmpdir(),"fawjna-release-")),base="http://127.0.0.1:18838",script=path.resolve(__dirname,"../server/app.cjs");
const spy=path.join(folder,"sendmail-qa");
fs.writeFileSync(spy,'#!/bin/sh\ncat > "$FAWJNA_QA_MAIL"\n',{mode:0o700});
const env={...process.env,PORT:"18838",FAWJNA_ORIGIN:base,FAWJNA_DB:path.join(folder,"qa.sqlite"),FAWJNA_ENABLE_BILLING_REVIEW:"1",
 FAWJNA_OWNER_CODE:"only-synthetic-owner-code-28",FAWJNA_PAYMENT_RIP:"00000000000000000000",FAWJNA_META_PIXEL_ID:"12345678901",FAWJNA_SENDMAIL:spy,FAWJNA_MAIL_FROM:"qa@example.invalid",FAWJNA_QA_MAIL:path.join(folder,"mail")};
const proc=spawn(process.execPath,[script],{env,stdio:"inherit"});
async function req(route,method="GET",cookie=null,v){
 const r=await fetch(base+route,{method,headers:{"Content-Type":"application/json",Origin:base,...cookie?{Cookie:cookie}:{}},body:v===undefined?undefined:JSON.stringify(v)});
 const type=r.headers.get("content-type")||"";
 return {status:r.status,result:type.includes("json")?await r.json():type.includes("spreadsheet")?Buffer.from(await r.arrayBuffer()):await r.text(),cookie:r.headers.get("set-cookie")?.split(";")[0],headers:r.headers};
}
const api=(route,...p)=>req("/api/"+route,...p);
const auth=(email,other={})=>({name:"اسم",lastName:"وهمي",email,password:"test-credentials-only-42",phone:"٠٥٥٠٠٠٠٠٠٠",consent:true,...other});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 for(let i=0;i<50;i++){try{await api("session");break;}catch{await wait(50);}}
 assert.equal((await api("signup","POST",null,auth("bad@example.invalid",{phone:""}))).status,400);
 const teacherEmail="teacher@example.invalid",ownerEmail="owner@example.invalid";
 const t=await api("signup","POST",null,auth(teacherEmail)), o=await api("signup","POST",null,auth(ownerEmail)), b=await api("signup","POST",null,auth("other@example.invalid",{marketing:true}));
 assert.equal(t.status,200);assert.equal(t.result.account.lastName,"وهمي");assert.equal(t.result.account.phone,"+213550000000");
 assert.equal(t.result.account.trialEnds-t.result.account.created,7*86400000);
 assert.equal(t.result.account.paymentRIP,env.FAWJNA_PAYMENT_RIP);
 assert.ok(!(await req("/js/config.js")).result.includes(env.FAWJNA_PAYMENT_RIP));
 assert.match((await req("/")).headers.get("content-security-policy"),/connect.facebook.net/);
 assert.doesNotMatch((await req("/app")).headers.get("content-security-policy"),/facebook/);
 assert.equal(spawnSync(process.execPath,[script,"billing-grant",ownerEmail],{env}).status,0);
 assert.equal((await api("owner/accounts","GET",o.cookie)).status,403);
 assert.equal((await api("owner/unlock","POST",b.cookie,{code:env.FAWJNA_OWNER_CODE})).status,403);
 assert.equal((await api("owner/unlock","POST",o.cookie,{code:"wrong"})).status,403);
 assert.equal((await api("owner/unlock","POST",o.cookie,{code:env.FAWJNA_OWNER_CODE})).status,200);
 const accounts=await api("owner/accounts","GET",o.cookie);
 assert.equal(accounts.result.unreadRegistrations,2);assert.equal(accounts.result.accounts.find(x=>x.id===t.result.account.id).marketingConsent,false);
 const opt=await api("owner/accounts.csv?marketing=1","GET",o.cookie);
 assert.match(opt.result,/other@example.invalid/);assert.doesNotMatch(opt.result,/teacher@example.invalid/);
 assert.equal((await api("owner/registrations/seen","POST",o.cookie,{})).status,200);
 assert.equal((await api("owner/accounts","GET",o.cookie)).result.unreadRegistrations,0);
 assert.equal((await api("review","POST",t.cookie,{rating:5,comment:"تعليق تجريبي"})).status,400);
 assert.equal((await api("review","POST",t.cookie,{rating:4,comment:"تعليق تجريبي",publicConsent:true})).status,200);
 assert.equal((await api("reviews")).result.count,0);
 const rr=(await api("owner/reviews","GET",o.cookie)).result.reviews[0];
 assert.equal((await api("owner/reviews","POST",o.cookie,{id:rr.id,decision:"approved"})).status,200);
 const r=(await api("reviews")).result;assert.equal(r.count,1);assert.equal(r.average,4);assert.equal(r.reviews[0].displayName,"اسم");
 assert.doesNotMatch(JSON.stringify(r),/@example.invalid|\+213|وهمي/);
 await api("review","POST",t.cookie,{rating:5,comment:"تعديل ينتظر",publicConsent:true});
 assert.equal((await api("reviews")).result.count,0);
 const ws={groups:[{id:"test-G",name:"اختبار",fee:37500}],students:[{id:"student-1"}],payments:[{id:"payment-1",studentId:"student-1",at:Date.now(),amount:29000}],absences:[],monthly:{"2026-01":{charge:37500,paid:29000,balance:8500}}};
 assert.equal((await api("workspace","PUT",t.cookie,{rev:0,data:ws})).status,200);
 for(const payload of [{...ws,payments:[]},{...ws,monthly:{}},{...ws,payments:[{...ws.payments[0],amount:1}]}])
  assert.equal((await api("workspace","PUT",t.cookie,{rev:1,data:payload})).status,409);
 const db=new DatabaseSync(env.FAWJNA_DB),id=t.result.account.id;
 for(const days of [4,6]){
  db.prepare("UPDATE accounts SET created=? WHERE id=?").run(Date.now()-days*86400000-1000,id);
  assert.equal((await api("session","GET",t.cookie)).result.account.trialNotice,days===4?5:7);
 }
 db.prepare("UPDATE accounts SET created=? WHERE id=?").run(Date.now()-8*86400000,id);
 assert.equal((await api("owner/archive","POST",o.cookie,{ids:[id],confirm:"حذف"})).status,400);
 assert.equal((await api("owner/archive","POST",o.cookie,{ids:[id],confirm:"أرشفة"})).status,200);
 const archived=(await api("session","GET",t.cookie)).result.account;
 assert.ok(archived.archived&&archived.readOnly);assert.equal(archived.data.groups[0].id,"test-G");
 assert.equal((await api("workspace","PUT",t.cookie,{rev:1,data:ws})).status,403);
 const exportR=await api("export.xlsx","GET",t.cookie);assert.equal(exportR.status,200);assert.equal(exportR.result.subarray(0,2).toString(),"PK");
 assert.equal((await api("proof","POST",t.cookie,{reference:"REF-QA-009",plan:"month"})).status,201);
 assert.equal((await api("owner/archive","POST",o.cookie,{ids:[id],confirm:"أرشفة"})).status,409);
 const {id:proof}=(await api("owner/proofs","GET",o.cookie)).result.proofs[0];
 assert.equal((await api("owner/review","POST",o.cookie,{id:proof,decision:"approved",reason:"تجربة"})).status,200);
 const activated=(await api("session","GET",t.cookie)).result.account;assert.equal(activated.readOnly,false);assert.equal(activated.archived,false);
 assert.equal((await api("owner/archive","POST",o.cookie,{ids:[id],confirm:"أرشفة"})).status,409);
 const backup=await api("owner/backup","POST",o.cookie,{});
 assert.equal(backup.status,200);assert.equal(backup.result.tables.accounts.length,3);
 assert.ok(backup.result.tables.owner_audit.some(event=>event.action==="backup_download"));
 for(const account of backup.result.tables.accounts){assert.ok(!("secret" in account));assert.ok(!("salt" in account));}
 assert.ok(!("password_resets" in backup.result.tables)&&!("sessions" in backup.result.tables));
 const file=path.join(folder,"backup.json");fs.writeFileSync(file,JSON.stringify(backup.result));
 assert.equal(spawnSync(process.execPath,[script,"restore-workspaces",file],{env}).status,0);
 const tmpEnv={...env,FAWJNA_DB:path.join(folder,"restored.sqlite")};
 const restoreArgs=[script,"restore-snapshot",file,"--apply"];
 assert.equal(spawnSync(process.execPath,restoreArgs,{env:tmpEnv}).status,0);
 assert.notEqual(spawnSync(process.execPath,restoreArgs,{env:tmpEnv}).status,0);
 const recovered=new DatabaseSync(tmpEnv.FAWJNA_DB);
 assert.equal(recovered.prepare("SELECT COUNT(*) AS c FROM accounts").get().c,3);
 assert.equal(recovered.prepare("SELECT COUNT(*) AS c FROM billing_owners").get().c,0);
 assert.equal(recovered.prepare("SELECT COUNT(*) AS c FROM sessions").get().c,0);
 assert.equal(recovered.prepare("SELECT COUNT(*) AS c FROM accounts WHERE marketing=1").get().c,0);
 assert.notEqual(recovered.prepare("SELECT secret FROM accounts WHERE id=?").get(id).secret,db.prepare("SELECT secret FROM accounts WHERE id=?").get(id).secret);
 assert.equal(JSON.parse(recovered.prepare("SELECT workspace FROM accounts WHERE id=?").get(id).workspace).groups[0].id,"test-G");
 recovered.close();
 assert.equal((await api("password/request","POST",null,{email:teacherEmail})).status,200);
 let mail="";for(let tries=0;tries<40;tries++){try{mail=fs.readFileSync(env.FAWJNA_QA_MAIL,"utf8");if(mail.includes("#reset="))break;}catch{}await wait(50);}
 const token=mail.match(/#reset=([0-9a-f]{64})/)?.[1];assert.ok(token);
 assert.equal((await api("password/reset","POST",null,{token,password:"new-password-from-qa-42"})).status,200);
 assert.equal((await api("password/reset","POST",null,{token,password:"reuse-denied-qa-42"})).status,400);
 assert.equal((await api("session","GET",t.cookie)).result.account,null);
 assert.equal((await api("signin","POST",null,{email:teacherEmail,password:"test-credentials-only-42"})).status,401);
 assert.equal((await api("signin","POST",null,{email:teacherEmail,password:"new-password-from-qa-42"})).status,200);
 db.close();
 console.log("PASS signup, 7-day trial notices, access-controlled owner code, marketing opt-in exports, review moderation, subscription archiving, XLSX, sanitized backup, same-identity restore dry-run and single-use reset");
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{proc.kill();proc.once("close",()=>fs.rmSync(folder,{recursive:true,force:true}));});
