"use strict";
(function(root){
 const norm=v=>String(v||"").normalize("NFKC").replace(/[\u0610-\u061a\u0640\u064b-\u065f\u0670]/g,"").replace(/[أإآٱ]/g,"ا").replace(/ى/g,"ي").replace(/\s+/g," ").trim().toLowerCase();
 const personId=s=>s.personId||s.id;
 const related=(d,s)=>d.students.filter(x=>personId(x)===personId(s));
 function preview(d,g,raw){
  const existing=new Set(d.students.filter(s=>s.groupId===g.id).map(s=>norm(s.name)));
  const batch=new Set(),review=[];
  for(const input of String(raw).split(/\r?\n/).filter(s=>s.trim())){
   const name=input.split("\t")[0].trim().replace(/^\s*(?:[-•*]|[0-9٠-٩]+[.)])\s*/,"").replace(/\s+/g," ");
   const id=norm(name);
   const status=!id||name.length>100||!/\p{L}/u.test(name)?"invalid":existing.has(id)?"exists":batch.has(id)?"duplicate":"ready";
   if(status==="ready")batch.add(id);
   review.push({name,status});
   if(review.length===150)break;
  }
  return review;
 }
 function add(d,g,label,makeId,source,now=Date.now()){
  const book=root.FawjnaBooks||(typeof require==="function"?require("./books"):null);
  if(!g||!label.trim()||source&&related(d,source).some(x=>x.groupId===g.id))return null;
  const row={id:makeId(),name:label.trim(),groupId:g.id,waiting:!book.room(d,g),joinedAt:now,parentPhone:source?.parentPhone||"",family:source?.family||""};
  row.personId=source?personId(source):row.id;
  d.students.push(row);return row;
 }
 const days=["الأحد","الاثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"];
 const localDate=(date=new Date())=>new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Algiers",year:"numeric",month:"2-digit",day:"2-digit"}).format(date);
 const localDay=(date=new Date())=>new Date(localDate(date)+"T12:00:00Z").getUTCDay();
 const overlap=(a,b)=>a.some(x=>b.some(y=>x.day===y.day&&x.time<y.end&&y.time<x.end));
 function agenda(d,day=new Date()){
  const k=localDay(day),key=norm(days[k]),date=localDate(day);
  return d.groups.filter(g=>(!g.starts||g.starts<=date)&&(!g.ends||g.ends>=date)).flatMap(g=>g.slots?.length?
   g.slots.filter(x=>x.day===k).map(x=>({g,slot:days[k]+" "+x.time+"–"+x.end,time:x.time})):
   String(g.schedule||"").split(/[·؛،;\n]/).map(s=>s.trim()).filter(s=>norm(s).split(" ").includes(key)).map(slot=>({g,slot})))
   .sort((a,b)=>(a.time||"").localeCompare(b.time||""));
 }
 const api={norm,personId,related,preview,add,agenda,days,localDate,localDay,overlap};
 if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.FawjnaDaily=api;
})(globalThis);
