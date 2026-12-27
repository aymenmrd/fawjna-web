const assert=require("node:assert/strict");
const B=require("../js/books"),m="2026-11",d={groups:[
 {id:"a",fee:2000,capacity:1,billing:"monthly",discount:10},
 {id:"b",fee:200,capacity:2,billing:"session",discount:10},
 {id:"c",fee:8000,billing:"intensive",starts:"2026-11-01",ends:"2026-12-15"}],
 students:[{id:"1",groupId:"a",name:"أ",family:"A"},{id:"2",groupId:"b",name:"ب",family:"A"},{id:"3",groupId:"a",name:"ج",waiting:true,joinedAt:2},{id:"4",groupId:"c",name:"د"}],
 payments:[{studentId:"1",amount:1000,period:m,at:new Date(2026,10,15).getTime()}],absences:[]};
assert.equal(B.room(d,d.groups[0]),0);
assert.equal(B.nextWait(d,d.groups[0]).id,"3");
assert.equal(B.activate(d,d.groups[0]),null);
assert.equal(B.record(d,d.groups[1],"2026-11-12",{"2":"present"}),true);
assert.equal(B.due(d,d.students[1],m),180);
B.record(d,d.groups[1],"2026-11-12",{"2":"absent"});
assert.equal(B.due(d,d.students[1],m),0);
assert.equal(Object.keys(d.sessions).length,1);
assert.equal(B.due(d,d.students[3],"2026-12"),0);
assert.equal(B.due(d,d.students[3],m),8000);
const before=B.close(d,m);assert.equal(before.balance,8800);
d.groups[0].fee=7777;
assert.strictEqual(B.close(d,m),before);
assert.equal(B.record(d,d.groups[1],"2026-11-12",{"2":"present"}),false);
d.payments.push({studentId:"1",amount:800,period:m,at:before.closedAt+1});
assert.equal(B.arrears(d,"2026-12"),8000);
assert.equal(B.ledger(d,m).balance,8800);
d.groups[0].capacity=2;assert.equal(B.activate(d,d.groups[0]).id,"3");
console.log("PASS books: waitlist, sibling discount, attendance recorrection, course, immutable report, arrears settlement");
