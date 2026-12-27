"use strict";
const {DatabaseSync}=require("node:sqlite");
const HEAD=["حسابات الأساتذة النشطة","الأفواج","التسجيلات","متوسط التسجيلات لكل فوج"];
function aggregate(rows){
 const totals=[0,0,0];
 for(const {workspace} of rows){
   let data;try{data=JSON.parse(workspace);}catch{continue;}
   totals[0]++;totals[1]+=Array.isArray(data.groups)?data.groups.length:0;totals[2]+=Array.isArray(data.students)?data.students.filter(s=>!s.waiting&&!s.inactive).length:0;
 }
 // Suppress real aggregates if the sample is too small. Never export raw records.
 return totals[0]<5?["غير متاح","غير متاح","غير متاح","غير متاح"]:[...totals,totals[1]?Math.round(10*totals[2]/totals[1])/10:0];
}
async function writeSheet({id,token,values,request=fetch}){
 if(!/^[A-Za-z0-9_-]{20,200}$/.test(id||"")||!token)throw Error("Private sheet ID and access token are required.");
 const range="'Fawjna aggregate'!A1:D2";
 const url="https://sheets.googleapis.com/v4/spreadsheets/"+id+"/values/"+encodeURIComponent(range)+"?valueInputOption=RAW";
 const res=await request(url,{method:"PUT",headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify({range,majorDimension:"ROWS",values}),signal:AbortSignal.timeout(15000)});
 if(!res.ok)throw Error("Google Sheets update refused, HTTP "+res.status);
 const confirmation=await res.json();if(confirmation.updatedCells!==8)throw Error("Google Sheets did not confirm all requested cells.");
 return confirmation.updatedCells;
}
async function main(){
 const env=process.env,fixture=process.argv.includes("--test-data"),send=process.argv.includes("--send");
 let values;
 if(fixture)values=[HEAD,[6,12,128,10.7]];
 else{
  if(!env.FAWJNA_DB)throw Error("Set FAWJNA_DB explicitly.");
  const db=new DatabaseSync(env.FAWJNA_DB,{readOnly:true});
  try{
   const rows=db.prepare("SELECT workspace FROM accounts WHERE NOT EXISTS (SELECT 1 FROM archives WHERE account=accounts.id) AND NOT EXISTS (SELECT 1 FROM billing_owners WHERE account=accounts.id) AND (until_ms>? OR created>?)").all(Date.now(),Date.now()-7*86400000);
   values=[HEAD,aggregate(rows)];
  }finally{db.close();}
 }
 if(send){
  if(!fixture&&env.FAWJNA_ALLOW_AGGREGATE_SYNC!=="yes")throw Error("Real aggregates are disabled.");
  const id=fixture?env.FAWJNA_GOOGLE_TEST_SHEET_ID:env.FAWJNA_GOOGLE_REPORT_SHEET_ID;
  if(fixture&&id&&id===env.FAWJNA_GOOGLE_REPORT_SHEET_ID)throw Error("Test sheet and report sheet must differ.");
  const count=await writeSheet({id,token:env.FAWJNA_GOOGLE_ACCESS_TOKEN,values});console.log("Google Sheets confirmed "+count+" aggregate cells.");
 }else console.log(JSON.stringify(values));
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={aggregate,writeSheet,HEAD};
