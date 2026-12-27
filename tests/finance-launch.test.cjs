const test=require("node:test");
const assert=require("node:assert/strict");
const B=require("../js/books");
const t=s=>Date.parse(s+"T12:00:00+01:00");
const start=(groups,students)=>({groups,students,payments:[],expenses:[],sessions:{}});
test("37500 expected / 29000 received / 8500 balance, with 77.3 percent collected",()=>{
 const month="2026-11", d=start([{id:"a",fee:37500,billing:"monthly"}],[{id:"x",groupId:"a",joinedDate:"2026-10-07"}]);
 d.payments.push({studentId:"x",period:month,at:t("2026-11-18"),amount:29000});
 d.expenses.push({month,amount:123.45},{month,amount:0.55});
 assert.deepEqual(B.summary(d,month),{expected:37500,collected:29000,arrears:0,balance:8500,expenses:124,net:28876,collectionRate:77.3,nextExpected:37500});
});
test("cash dates use Algiers and arrears do not inflate current dues or get counted twice",()=>{
 const nov="2026-11",dec="2026-12",d=start([{id:"a",fee:1600.25}],[{id:"x",groupId:"a",joinedDate:"2026-11-02"}]);
 d.payments.push({studentId:"x",period:nov,at:t("2026-11-04"),amount:400.12});
 const old=B.close(d,nov,t("2026-12-01"));
 d.groups[0].fee=2000;
 assert.equal(B.arrears(d,dec),1200.13);
 d.payments.push({studentId:"x",period:nov,at:t("2026-12-02"),amount:700.05});
 const decSummary=B.summary(d,dec);
 assert.equal(decSummary.expected,2000);
 assert.equal(decSummary.collected,700.05);
 assert.equal(decSummary.balance,2000);
 assert.equal(decSummary.collectionRate,0);
 assert.equal(decSummary.arrears,500.08);
 assert.equal(B.ledger(d,nov).balance,1200.13);
 assert.equal(B.ledger(d,nov).cashCollected,400.12);
 assert.strictEqual(old,B.close(d,nov,t("2026-12-06")));
 assert.equal(B.month(Date.parse("2026-11-30T23:45:00Z")),dec);
});
test("first-month day proration is inclusive, leap-year aware, and waitlist starts at activation",()=>{
 const d=start([{id:"a",fee:2000,billing:"monthly"}],[]);
 const a={id:"a1",groupId:"a",joinedDate:"2028-02-15",firstMonthPolicy:"prorata"};
 const b={...a,id:"a2",firstMonthPolicy:"full"};
 const w={...a,id:"w",joinedDate:"2028-01-03",activeFrom:t("2028-02-29")};
 const pending={...w,id:"pending",waiting:true};
 d.students.push(a,b,w,pending);
 assert.equal(B.due(d,a,"2028-01"),0);
 assert.equal(B.due(d,a,"2028-02"),1034.48);
 assert.equal(B.due(d,b,"2028-02"),2000);
 assert.equal(B.due(d,w,"2028-02"),68.97);
 assert.equal(B.due(d,pending,"2028-02"),0);
 assert.equal(B.due(d,a,"2028-03"),2000);
 assert.equal(B.validDate("2026-02-29"),false);
});
test("two same-day scheduled sessions stay independent, legacy record is untouched, forecast counts dates",()=>{
 const g={id:"a",fee:200,billing:"session",slots:[{day:2,time:"09:00"},{day:2,time:"14:30"},{day:2,time:"14:30"}]};
 const s={id:"s",groupId:"a",joinedDate:"2026-12-01"};
 const d=start([g],[s]),date="2026-12-01";
 assert.equal(B.record(d,g,"2026-12-02",{s:"present"}),true);
 assert.equal(B.record(d,g,date,{s:"present"},"09:00"),true);
 assert.equal(B.record(d,g,date,{s:"absent"},"14:30"),true);
 assert.equal(B.record(d,g,date,{s:"present"},"13:30"),false);
 assert.equal(B.record(d,g,"2026-11-31",{s:"present"}),false);
 assert.equal(d.sessions[B.key(g.id,date,"14:30")].states.s,"absent");
 assert.equal(d.sessions[B.key(g.id,"2026-12-02")].states.s,"present");
 assert.equal(B.due(d,s,"2026-12"),400);
 assert.equal(B.forecast(d,"2026-12"),2000); // December 2026 has five Tuesdays.
 assert.equal(B.summary(d,"2026-12").nextExpected,1600); // January 2027 has four Tuesdays.
});
test("sibling fixed discounts never create negative dues and same profile is not a sibling",()=>{
 const g={id:"a",fee:1200,billing:"monthly",discountMode:"fixed",discount:1500};
 const d=start([g],[{id:"1",personId:"p1",groupId:"a",family:"a"},{id:"2",personId:"p1",groupId:"other",family:"a"}]);
 assert.equal(B.due(d,d.students[0],"2026-12"),1200);
 d.students.push({id:"3",personId:"p3",groupId:"a",family:"a"});
 assert.equal(B.due(d,d.students[0],"2026-12"),0);
});
