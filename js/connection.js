"use strict";
let cloud=null,cloudQueue=Promise.resolve(),cloudFailure=false,cloudEpoch=0;
async function api(route,method="GET",data){
 const res=await fetch("/api/"+route,{method,credentials:"same-origin",cache:"no-store",headers:data===undefined?{}:{"Content-Type":"application/json"},body:data===undefined?undefined:JSON.stringify(data)});
 const payload=await res.json();
 if(!res.ok)throw Error(payload.error||"تعذّر الاتصال بالخادم");
 return payload;
}
function setCloud(record){cloud=record;cloudFailure=false;cloudEpoch++;cloudQueue=Promise.resolve();}
function writeCloud(){
 if(!cloud||cloudFailure)return;
 const copy=structuredClone(cloud.data),epoch=cloudEpoch;
 cloudQueue=cloudQueue.then(async()=>{
  if(!cloud||cloudFailure||epoch!==cloudEpoch)return;
  try{const {rev}=await api("workspace","PUT",{rev:cloud.rev,data:copy});if(epoch===cloudEpoch)cloud.rev=rev;}
  catch(e){if(epoch===cloudEpoch){cloudFailure=true;cloudAlert(e.message);}}
 });
}
function cloudAlert(message){
 const el=document.getElementById("server-status");
 if(el){el.hidden=false;el.textContent=message+" — لم تتأكد مزامنة آخر تعديل. صدّر نسخة قبل التحديث.";}
}
async function serverEnter(type,input){
 const form=document.getElementById("f"),btn=form?.querySelector("button[type=submit],button:last-of-type"),feedback=document.getElementById("authFeedback");
 if(btn)btn.disabled=true;
 try{const {account}=await api(type,"POST",input);setCloud(account);viewDashboard("today");}
 catch(e){if(feedback)feedback.textContent=e.message;else alert(e.message);}
 finally{if(btn)btn.disabled=false;}
}
async function initApp(){
 if(!CFG.serverMode){me()?viewDashboard("today"):viewHome();return;}
 if(location.pathname==="/"||location.pathname==="/index.html"){viewHome();FawjnaRelease.analytics();return;}
 const mode=new URLSearchParams(location.search).get("mode");
 const token=new URLSearchParams(location.hash.slice(1)).get("reset");
 if(token){history.replaceState(null,"",location.pathname+location.search);FawjnaRelease.password(token);return;}
 if(mode==="demo"){startDemo();return;}
 try{
   const {account}=await api("session");if(account){setCloud(account);viewDashboard("today");}
   else if(mode==="register")viewRegister();else viewLogin();
 }catch(e){viewLogin();cloudAlert("تعذر استرجاع جلسة الحساب");}
}
