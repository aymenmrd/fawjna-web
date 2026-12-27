const assert=require("node:assert/strict"),{spawn,spawnSync}=require("node:child_process"),fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"fawjna-owner-test-")),url="http://127.0.0.1:18830";
const env={...process.env,FAWJNA_ORIGIN:url,PORT:"18830",FAWJNA_DB:path.join(dir,"qa.sqlite"),FAWJNA_ENABLE_BILLING_REVIEW:"1"};
const script=path.join(__dirname,"../server/app.cjs"),app=spawn(process.execPath,[script],{env,stdio:"inherit"});
const req=async(route,method,cookie,data)=>{
 const r=await fetch(url+"/api/"+route,{method,headers:{"Content-Type":"application/json",Origin:url,...cookie?{Cookie:cookie}:{}},body:data===undefined?undefined:JSON.stringify(data)});
 return {status:r.status,body:await r.json(),cookie:r.headers.get("set-cookie")?.split(";")[0]};
};
(async()=>{
 for(let i=0;i<50;i++){try{await req("session","GET");break;}catch{await new Promise(r=>setTimeout(r,50));}}
 const create=email=>req("signup","POST",null,{email,name:"حساب وهمي",lastName:"تجريبي",phone:"0550000000",password:"synthetic-qa-owner",consent:true,billingOwner:true});
 const a=await create("demo-teacher@example.invalid"),b=await create("demo-owner@example.invalid");
 assert.equal(a.body.account.billingOwner,false);assert.equal(b.body.account.billingOwner,false);
 assert.equal((await req("owner/proofs","GET",a.cookie)).status,403);
 const grant=spawnSync(process.execPath,[script,"billing-grant","demo-owner@example.invalid"],{env});assert.equal(grant.status,0);
 await req("proof","POST",a.cookie,{reference:"QA-00111",plan:"year"});
 const get=()=>req("owner/proofs","GET",b.cookie);
 const [first]=(await get()).body.proofs;assert.equal(first.reference,"QA-00111");
 assert.equal((await req("owner/review","POST",a.cookie,{id:first.id,decision:"approved",reason:"غير مسموح"})).status,403);
 assert.equal((await req("owner/review","POST",b.cookie,{id:first.id,decision:"rejected",reason:"التحويل غير مطابق"})).status,200);
 const account=()=>req("session","GET",a.cookie);
 assert.equal((await account()).body.account.proof.decision,"rejected");
 assert.equal((await account()).body.account.subscriptionUntil,0);
 await req("proof","POST",a.cookie,{reference:"QA-00112",plan:"month"});
 const [second]=(await get()).body.proofs;assert.equal(second.reference,"QA-00112");
 const approve={id:second.id,decision:"approved",reason:"وصل تجريبي مطابق"};
 assert.equal((await req("owner/review","POST",b.cookie,approve)).status,200);
 const until=(await account()).body.account.subscriptionUntil;assert.ok(until>Date.now());
 assert.equal((await req("owner/review","POST",b.cookie,approve)).status,409);
 assert.equal((await account()).body.account.subscriptionUntil,until);
 assert.equal((await get()).body.proofs.length,0);
 console.log("PASS owner: protected queue, explicit CLI grant, rejection reason, manual approval, duplicate prevention");
})().catch(x=>{console.error(x);process.exitCode=1;}).finally(()=>{app.kill();app.once("close",()=>fs.rmSync(dir,{recursive:true,force:true}));});
