const assert=require("node:assert/strict"),{spawn,spawnSync}=require("node:child_process"),fs=require("node:fs"),os=require("node:os"),path=require("node:path"),{DatabaseSync}=require("node:sqlite");
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"fawjna-test-"));
const origin="http://127.0.0.1:18831",env={...process.env,FAWJNA_ORIGIN:origin,PORT:"18831",FAWJNA_DB:path.join(dir,"qa.sqlite"),FAWJNA_ENABLE_BILLING_REVIEW:"1"};
const script=path.join(__dirname,"../server/app.cjs");
const app=spawn(process.execPath,[script],{env,stdio:"inherit"});
const request=async(route,{method="GET",cookie,originOverride=origin,data}={})=>{
 const r=await fetch(origin+"/api/"+route,{method,headers:{"Content-Type":"application/json",Origin:originOverride,...cookie?{Cookie:cookie}:{}},body:data===undefined?undefined:JSON.stringify(data)});
 return [r.status,await r.json(),r.headers.get("set-cookie")?.split(";")[0],r.headers.get("set-cookie")];
};
(async()=>{
 for(let i=0;i<50;i++){try{await request("session");break;}catch{await new Promise(r=>setTimeout(r,50));}}
 const sign=(email)=>request("signup",{method:"POST",data:{email,name:"أستاذ اختبار",lastName:"تجريبي",phone:"0550000000",password:"synthetic-qa-001",consent:true}});
 const [a,pa,ca,headers]=await sign("teacher-a@example.invalid"),[b,pb,cb]=await sign("teacher-b@example.invalid");
 assert.equal(a,200);assert.equal(b,200);assert.match(headers,/HttpOnly/);assert.ok(ca&&cb);
 assert.equal((await request("workspace",{method:"PUT",data:{}}))[0],401);
 assert.equal((await request("workspace",{method:"PUT",cookie:ca,originOverride:"https://example.invalid",data:{}}))[0],403);
 const data={groups:[{id:"a-group"}],students:[],payments:[],absences:[]};
 assert.equal((await request("workspace",{method:"PUT",cookie:ca,data:{rev:0,data}}))[0],200);
 assert.equal((await request("workspace",{method:"PUT",cookie:ca,data:{rev:0,data}}))[0],409);
 assert.equal((await request("session",{cookie:cb}))[1].account.data.groups.length,0);
 const [,login,device]=await request("signin",{method:"POST",data:{email:"teacher-a@example.invalid",password:"synthetic-qa-001"}});
 assert.equal(login.account.data.groups[0].id,"a-group");
 assert.notEqual(device,ca);
 assert.equal((await request("preferences",{method:"POST",cookie:ca,data:{marketing:true}}))[0],200);
 assert.equal((await request("session",{cookie:device}))[1].account.marketingConsent,true);
 assert.equal((await request("proof",{method:"POST",cookie:ca,data:{plan:"month",reference:"QA-TXN-0001"}}))[0],201);
 assert.equal((await request("proof",{method:"POST",cookie:cb,data:{plan:"month",reference:"QA-TXN-0001"}}))[0],409);
 const db=new DatabaseSync(env.FAWJNA_DB);db.prepare("UPDATE accounts SET created=? WHERE id=?").run(0,pa.account.id);
 assert.equal((await request("workspace",{method:"PUT",cookie:ca,data:{rev:1,data}}))[0],403);
 const proof=db.prepare("SELECT id FROM proofs WHERE account=?").get(pa.account.id);
 const approval=spawnSync(process.execPath,[script,"billing-approve",proof.id],{env});assert.equal(approval.status,0);
 assert.equal((await request("session",{cookie:device}))[1].account.readOnly,false);
 assert.equal((await request("signout",{method:"POST",cookie:ca,data:{}}))[0],200);
 assert.equal((await request("session",{cookie:ca}))[1].account,null);
 db.close();console.log("PASS server: two isolated accounts, second device, stale write, trial expiry, billing proof and manual activation, logout");
})().catch(x=>{console.error(x);process.exitCode=1;}).finally(()=>{app.kill();app.once("close",()=>fs.rmSync(dir,{recursive:true,force:true}));});
