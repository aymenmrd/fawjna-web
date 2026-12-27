"use strict";
(function(root){
 const ZONE="Africa/Algiers",fmtDate=new Intl.DateTimeFormat("en-CA",{timeZone:ZONE,year:"numeric",month:"2-digit",day:"2-digit"});
 const monthPattern=/^\d{4}-(0[1-9]|1[0-2])$/;
 function validDate(v){
  if(!/^\d{4}-(0[1-9]|1[0-2])-([012]\d|3[01])$/.test(v||""))return false;
  const t=new Date(v+"T12:00:00Z");
  return !Number.isNaN(+t)&&t.toISOString().slice(0,10)===v;
 }
 function dateOf(t){
  if(typeof t==="string"&&validDate(t))return t;
  const a=new Date(t);if(!Number.isFinite(+a))return "";
  const p=Object.fromEntries(fmtDate.formatToParts(a).map(x=>[x.type,x.value]));
  return p.year+"-"+p.month+"-"+p.day;
 }
 const month=t=>dateOf(t).slice(0,7);
 const after=m=>{const [y,n]=m.split("-").map(Number);return new Date(Date.UTC(y,n,1)).toISOString().slice(0,7);};
 const before=m=>{const [y,n]=m.split("-").map(Number);return new Date(Date.UTC(y,n-2,1)).toISOString().slice(0,7);};
 const daysIn=m=>{const [y,n]=m.split("-").map(Number);return new Date(Date.UTC(y,n,0)).getUTCDate();};
 const cash=x=>Number.isFinite(+x)&&+x>0?Math.round(+x):0; // whole integers: seats, rates, legacy callers
 const cents=x=>{const n=Number(x);return Number.isFinite(n)&&Math.abs(n)<=1e10?Math.round((Math.abs(n)+Number.EPSILON)*100)*Math.sign(n):0;};
 const money=x=>Math.max(0,cents(x))/100;
 const total=(xs,fn)=>xs.reduce((n,x)=>n+cents(fn(x)),0)/100;
 const subtract=(a,b)=>(cents(a)-cents(b))/100;
 const payment=p=>p.reverses?-money(p.amount):money(p.amount);
 const validTime=t=>typeof t==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t);
 // Date-only keys remain untouched so old attendance records retain their original meaning.
 const key=(g,m,t)=>g+"@"+m+(validTime(t)?"T"+t:"");
 const roster=(d,g)=>d.students.filter(s=>s.groupId===g.id&&!s.waiting&&!s.inactive);
 const room=(d,g)=>g.capacity?Math.max(0,g.capacity-roster(d,g).length):Infinity;
 const nextWait=(d,g)=>d.students.filter(s=>s.groupId===g.id&&s.waiting&&!s.inactive).sort((a,b)=>(dateOf(a.joinedDate||a.joinedAt)||"").localeCompare(dateOf(b.joinedDate||b.joinedAt)||"")||(a.joinedAt||0)-(b.joinedAt||0))[0];
 function activate(d,g){const s=nextWait(d,g);if(!s||!room(d,g))return null;s.waiting=false;s.activeFrom=Date.now();return s;}
 const closed=(d,m)=>d.monthly?.[m];
 const effectiveJoin=s=>[validDate(s.joinedDate)?s.joinedDate:s.joinedAt?dateOf(s.joinedAt):"",s.activeFrom?dateOf(s.activeFrom):""].sort()[1];
 const started=(s,m)=>!s.waiting&&(!s.inactive||s.inactiveDate&&s.inactiveDate.slice(0,7)>=m)&&(!effectiveJoin(s)||effectiveJoin(s).slice(0,7)<=m);
 function slots(g,day){
  const slots=Array.isArray(g?.slots)?g.slots:[];
  return [...new Map(slots.filter(s=>s&&Number.isInteger(s.day)&&s.day>=0&&s.day<=6&&validTime(s.time)&&(day===undefined||s.day===day)).map(s=>[s.day+"-"+s.time,s])).values()].sort((a,b)=>a.day-b.day||a.time.localeCompare(b.time));
 }
 const slotDay=date=>validDate(date)?new Date(date+"T12:00:00Z").getUTCDay():-1;
 function forecastSessions(g,m,s){
  const schedule=slots(g);if(!schedule.length)return 0;
  const first=[m+"-01",g.starts||"",effectiveJoin(s)].sort().at(-1);
  const last=[m+"-"+daysIn(m),g.ends||"9999",s.inactiveDate||"9999"].sort()[0];
  let n=0;
  for(let day=1;day<=daysIn(m);day++){
   const date=m+"-"+String(day).padStart(2,"0");
   if(date>=first&&date<=last)n+=schedule.filter(x=>x.day===slotDay(date)).length;
  }
  return n;
 }
 function due(d,s,m,{forecast=false}={}){
  const g=d.groups.find(g=>g.id===s.groupId);
  if(!g||!monthPattern.test(m)||!started(s,m)||(g.starts&&m<g.starts.slice(0,7))||(g.ends&&m>g.ends.slice(0,7)))return 0;
  const related=s.family&&d.students.some(o=>(o.personId||o.id)!==(s.personId||s.id)&&started(o,m)&&o.family===s.family);
  let amount=cents(money(g.fee));
  if(g.billing==="session")amount*=forecast?forecastSessions(g,m,s):Object.values(d.sessions||{}).filter(q=>q.groupId===g.id&&q.date?.slice(0,7)===m&&q.states?.[s.id]==="present"&&(!effectiveJoin(s)||q.date>=effectiveJoin(s))&&(!s.inactiveDate||q.date<=s.inactiveDate)).length;
  else if(g.billing==="intensive")amount=(g.starts||"").slice(0,7)===m?amount:0;
  else if(s.firstMonthPolicy==="prorata"){
   const billableFrom=[effectiveJoin(s),validDate(g.starts)?g.starts:""].sort().at(-1);
   if(billableFrom?.slice(0,7)===m){const days=daysIn(m);amount=Math.round(amount*(days-Number(billableFrom.slice(-2))+1)/days);}
  }
  if(related)amount=g.discountMode==="fixed"?Math.max(0,amount-cents(money(g.discount))):Math.round(amount*(100-Math.min(100,money(g.discount)))/100);
  return amount/100;
 }
 function ledger(d,m){
  if(closed(d,m))return closed(d,m);
  const allocated=new Map();
  for(const p of d.payments)if((p.period||month(p.at))===m)allocated.set(p.studentId,(allocated.get(p.studentId)||0)+cents(payment(p)));
  const students=d.students.map(s=>{
   const charge=due(d,s,m),paid=(allocated.get(s.id)||0)/100;
   return {id:s.id,name:s.name,charge,paid,balance:Math.max(0,subtract(charge,paid))};
  });
  return {month:m,students,charge:total(students,s=>s.charge),paid:total(students,s=>s.paid),balance:total(students,s=>s.balance),expenses:total((d.expenses||[]).filter(e=>e.month===m),e=>money(e.amount))};
 }
 function close(d,m,now=Date.now()){
  d.monthly??={};
  if(!closed(d,m))d.monthly[m]={...ledger(d,m),closedAt:+now,cashCollected:collected(d,m)};
  return d.monthly[m];
 }
 function outstanding(d,l,s){
  if(!l||!s)return 0;
  return Math.max(0,subtract(s.balance,total(d.payments.filter(p=>p.studentId===s.id&&p.period===l.month&&p.at>l.closedAt),payment)));
 }
 function arrears(d,m){return total(Object.values(d.monthly||{}).filter(l=>l.month<m),l=>total(l.students,s=>outstanding(d,l,s)));}
 function otherPeriods(d,m){return Object.values(d.monthly||{}).filter(l=>l.month<m&&l.students.some(s=>outstanding(d,l,s)>0)).map(l=>l.month).sort().reverse();}
 function collected(d,m){return total(d.payments.filter(p=>month(p.at)===m),payment);}
 function forecast(d,m){return total(d.students,s=>due(d,s,m,{forecast:true}));}
 function summary(d,m){
  const l=ledger(d,m), received=collected(d,m);
  const allocated=total(l.students,s=>Math.max(0,Math.min(s.charge,s.paid)));
  return {expected:l.charge,collected:received,arrears:arrears(d,m),balance:l.balance,expenses:l.expenses,net:subtract(received,l.expenses),
   collectionRate:l.charge?Math.round(1000*cents(allocated)/cents(l.charge))/10:null,nextExpected:forecast(d,after(m))};
 }
 function record(d,g,date,states,time=""){
  if(!g||!validDate(date)||closed(d,date.slice(0,7))||g.starts&&date<g.starts||g.ends&&date>g.ends||time&&!slots(g,slotDay(date)).some(x=>x.time===time))return false;
  const ids=new Set(roster(d,g).filter(s=>!effectiveJoin(s)||date>=effectiveJoin(s)).map(s=>s.id));d.sessions??={};
  const old=d.sessions[key(g.id,date,time)];
  // Preserve historical students not on the current roster.
  const merged={...old?.states};
  for(const [id,status] of Object.entries(states))if(ids.has(id)&&["present","absent","unset"].includes(status)){if(status==="unset")delete merged[id];else merged[id]=status}
  d.sessions[key(g.id,date,time)]={groupId:g.id,date,...(time?{time}:{}),states:merged};
  return true;
 }
 function cancellable(d,p,now=Date.now()){
  const m=month(now),period=p?.period||(p?.at?month(p.at):"");
  if(!p||p.reverses||month(p.at)!==m||closed(d,m)||d.payments.some(r=>r.reverses===p.id))return false;
  return !closed(d,period)||p.at>closed(d,period).closedAt;
 }
 function correct(d,p,reason,replacement,makeId,now=Date.now()){
  if(!cancellable(d,p,now)||!String(reason||"").trim())return false;
  const period=p.period||month(p.at),amount=money(replacement),report=closed(d,period);
  const line=(report||ledger(d,period)).students.find(s=>s.id===p.studentId);
  const current=report?outstanding(d,report,line):line?.balance||0;
  if(!line||cents(amount)>cents(current)+cents(p.amount))return false;
  const at=Math.max(now,(report?.closedAt||0)+1);
  d.payments.push({id:makeId(),studentId:p.studentId,amount:money(p.amount),period,at,reason:String(reason).trim().slice(0,250),reverses:p.id});
  if(amount){
   const remaining=report?outstanding(d,report,line):ledger(d,period).students.find(s=>s.id===p.studentId)?.balance||0;
   d.payments.push({id:makeId(),studentId:p.studentId,amount,period,at,replaces:p.id,balanceAfter:Math.max(0,subtract(remaining,amount))});
  }
  return true;
 }
 const api={payment,cancellable,correct,after,before,month,dateOf,cash,money,cents,total,subtract,roster,room,nextWait,activate,closed,due,ledger,close,arrears,outstanding,otherPeriods,collected,forecast,forecastSessions,summary,record,key,validDate,slotDay,slots,effectiveJoin};
 if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.FawjnaBooks=api;
})(globalThis);
