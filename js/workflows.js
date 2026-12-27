"use strict";
function financialPanel(d,ro){
 const B=FawjnaBooks,m=B.month(Date.now()),l=B.summary(d,m),next=B.after(m),closed=Object.values(d.monthly||{}).sort((a,b)=>b.month.localeCompare(a.month));
 const unknown=d.groups.filter(g=>g.billing==="session"&&!B.slots(g).length).length;
 return `<div class="stack"><section class="card"><h3>دفتر التحصيل</h3><p>المحصّل يُحسب بتاريخ استلام الدفعة، حتى لو كانت تسدّد شهرًا قديمًا. نسبة التحصيل تخص دفعات مستحقات الشهر الحالي فقط.</p><div class="grid" style="margin-top:12px">
 <div class="stat">المبالغ المتوقّع تحصيلها هذا الشهر<b>${fmt(l.expected)}</b></div><div class="stat">المحصّل فعلًا هذا الشهر<b>${fmt(l.collected)}</b></div><div class="stat">المتبقّي من مستحقات هذا الشهر<b>${fmt(l.balance)}</b></div>
 <div class="stat">متأخرات الشهور المغلقة<b>${fmt(l.arrears)}</b></div><div class="stat">المتوقع للشهر القادم ${esc(next)}<b>${fmt(l.nextExpected)}</b></div><div class="stat">نسبة تحصيل مستحقات الشهر<b>${l.collectionRate===null?"—":l.collectionRate.toLocaleString("fr-DZ",{minimumFractionDigits:1,maximumFractionDigits:1})+"%"}</b></div>
 <div class="stat">مصاريف هذا الشهر<b>${fmt(l.expenses)}</b></div><div class="stat">الصافي التقريبي (المحصّل − المصاريف)<b>${fmt(l.net)}</b></div></div>
 <p>الحساب بالحصة يعتمد الحضور المسجّل لهذا الشهر؛ توقع الشهر القادم يستخدم الحصص المبرمجة.${unknown?" لا يشمل التقدير أفواج الحصة التي ليس لها جدول أسبوعي مضبوط.":""}</p></section>
 ${ro?"":`<section class="card"><h3>سجّل مصروفًا</h3><form id="expenseForm"><label for="expenseName">وصف المصروف</label><input id="expenseName" name="name" required maxlength="120" placeholder="كراء القاعة، النقل، الطباعة…"><label for="expenseGroup">الفوج المعني (اختياري)</label><select id="expenseGroup" name="group"><option value="">مصروف عام</option>${d.groups.map(g=>`<option value="${esc(g.id)}">${esc(g.name)}</option>`).join("")}</select><label for="expenseAmount">المبلغ (دج)</label><input id="expenseAmount" name="amount" type="number" step="0.01" min="0.01" max="100000000" required><button>حفظ المصروف</button></form></section>
 <section class="card"><h3>إغلاق شهر سابق</h3><p>يُحفَظ تقرير ثابت. يبقى المتبقّي في متأخرات شهره الأصلي حتى لا يُحتسب مرتين.</p><form id="closeMonth"><label for="closePeriod">الشهر</label><input id="closePeriod" name="period" type="month" required max="${B.before(m)}"><label><input name="agree" type="checkbox" required> راجعت سجلات الشهر</label><button style="margin-top:8px">أغلق الشهر</button></form></section>`}
 <section class="card"><h3>تقارير الشهور المغلقة</h3>${closed.length?closed.map(x=>`<details><summary>${esc(x.month)} · المتبقّي وقت الإغلاق ${fmt(x.balance)}</summary><p>مستحق ${fmt(x.charge)} · مخصّص لهذا الشهر وقت الإغلاق ${fmt(x.paid)} · مصاريف ${fmt(x.expenses)}</p><p>المتبقّي الآن من متأخرات هذا الشهر: ${fmt(B.total(x.students,s=>B.outstanding(d,x,s)))}</p></details>`).join(""):'<p>لا توجد تقارير مغلقة بعد.</p>'}</section>
 <section class="card"><h3>نسخة احتياطية</h3><p>تصدير بيانات أفواجك دون كلمات السر. احفظها في مكان آمن؛ قد تتضمن معلومات شخصية.</p><button class="secondary" id="backupData">تحميل بياناتي JSON</button></section></div>`;
}
function attendancePanel(d,ro){
 const date=FawjnaBooks.dateOf(Date.now());
 if(!d.groups.length)return '<p class="empty">أضف فوجًا وتلاميذ قبل تسجيل الحصة.</p>';
 return `<section class="card"><h3>نداء الحصة</h3><p>اختر الفوج وتاريخ الحصة. إذا كان للفوج أكثر من حصة في اليوم نفسه، اختر وقتها.</p>
 <form id="attendanceForm"><label for="attGroup">الفوج</label><select id="attGroup" name="group">${d.groups.map(g=>`<option value="${esc(g.id)}">${esc(g.name)}</option>`).join("")}</select>
 <label for="attDate">تاريخ الحصة</label><input type="date" id="attDate" name="date" value="${date}" required>
 <label for="attTime">وقت الحصة</label><select id="attTime" name="time"></select><div id="attRows"></div>
 ${ro?"":'<div class="actions" style="margin-top:12px"><button id="attAll" class="secondary" type="button">علّم الجميع حاضرًا</button><button id="attSave">حفظ نداء الحصة</button><button id="attUndo" class="secondary" type="button" hidden>تراجع عن آخر حفظ</button></div>'}</form></section>
 <section class="card" style="margin-top:12px"><h3>غياب فردي ورسالة واتساب</h3><p>لا تُرسل رسالة تلقائيًا. راجع الرسالة قبل إرسالها داخل واتساب.</p></section>`;
}
function wireWorkflows(tab,d,ro){
 const B=FawjnaBooks,m=B.month(Date.now());
 function bind(id,cb){const f=$(id);if(f)f.onsubmit=e=>{e.preventDefault();if(!ro)cb(new FormData(e.currentTarget));};}
 if(tab==="finance"){
  bind("#expenseForm",fd=>{const name=fd.get("name").trim(),amount=B.money(fd.get("amount")),groupId=fd.get("group");if(!name||!amount||B.closed(d,m)||groupId&&!d.groups.some(g=>g.id===groupId))return;d.expenses??=[];d.expenses.push({id:uid(),month:m,name,amount,...(groupId?{groupId}:{})});save();viewDashboard("finance");notice("تم حفظ المصروف");});
  bind("#closeMonth",fd=>{const period=fd.get("period");if(!fd.get("agree")||!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)||period>=m)return;if(!d.payments.some(p=>(p.period||B.month(p.at))===period)&&!d.students.some(s=>B.due(d,s,period)>0)&&!d.expenses?.some(e=>e.month===period))return notice("لا توجد حركة في هذا الشهر");B.close(d,period);save();viewDashboard("finance");notice("تم حفظ التقرير دون حذف الدفعات");});
  $("#backupData").onclick=()=>{const a=document.createElement("a");const url=URL.createObjectURL(new Blob([JSON.stringify({format:"fawjna-backup-v1",createdAt:new Date().toISOString(),data:d},null,2)],{type:"application/json"}));a.href=url;a.download="fawjna-backup.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 }
 if(tab==="absences"&&$("#attendanceForm")){
  const group=$("#attGroup"),date=$("#attDate"),time=$("#attTime"),all=$("#attAll"),undo=$("#attUndo");let previous=null;
  if(attendanceGroup&&[...group.options].some(o=>o.value===attendanceGroup))group.value=attendanceGroup;
  attendanceGroup="";
  let initialTime=typeof attendanceTime!=="undefined"?attendanceTime:"";
  if(typeof attendanceTime!=="undefined")attendanceTime="";
  function recalc(){
   const g=d.groups.find(x=>x.id===group.value),on=date.value;
   const options=B.slots(g,B.slotDay(on)),legacy=d.sessions?.[B.key(g.id,on)];
   const current=initialTime||time.value;initialTime="";
   time.innerHTML=options.map(s=>`<option value="${esc(s.time)}">${esc(s.time)}</option>`).join("")
    +(!options.length||legacy?`<option value="">${legacy?"سجل سابق دون وقت":"حصة دون توقيت مبرمج"}</option>`:"");
   if([...time.options].some(o=>o.value===current))time.value=current;
   const k=B.key(g.id,on,time.value),session=d.sessions?.[k], locked=ro||B.closed(d,on.slice(0,7))||g.starts&&on<g.starts||g.ends&&on>g.ends;
   const rows=B.roster(d,g).filter(s=>!B.effectiveJoin(s)||on>=B.effectiveJoin(s));
   $("#attRows").innerHTML=rows.length?rows.map(s=>`<div class="control-row attendance-row"><label for="att-${esc(s.id)}">${esc(s.name)}</label><select ${locked?"disabled":""} name="state-${esc(s.id)}" id="att-${esc(s.id)}"><option value="unset">غير مسجّل</option>${[["present","حضور"],["absent","غياب"]].map(([k,v])=>`<option value="${k}" ${session?.states[s.id]===k?"selected":""}>${v}</option>`).join("")}</select></div>`).join(""):"<p class='empty'>لا يوجد تسجيل نشط في هذا الفوج لهذا التاريخ.</p>";
   const btn=$("#attSave");if(btn)btn.disabled=Boolean(locked||!rows.length||!B.validDate(on));
   if(all)all.disabled=Boolean(locked||!rows.length||!B.validDate(on));
   if(undo)undo.hidden=Boolean(locked||!previous||previous.key!==k);
  }
  group.onchange=recalc;date.onchange=recalc;time.onchange=recalc;recalc();
  if(all)all.onclick=()=>{if(readOnly(me()))return;$("#attRows").querySelectorAll("select:not(:disabled)").forEach(x=>x.value="present");};
  if(undo)undo.onclick=()=>{if(!previous||readOnly(me()))return;const k=B.key(group.value,date.value,time.value);if(k!==previous.key||B.closed(d,date.value.slice(0,7)))return;
   if(previous.snapshot)d.sessions[k]=previous.snapshot;else delete d.sessions[k];
   previous=null;save();recalc();notice("تم التراجع. لم تُرسل أي رسالة.");
  };
  bind("#attendanceForm",fd=>{const g=d.groups.find(x=>x.id===fd.get("group")),on=fd.get("date"),slot=fd.get("time");if(!g||readOnly(me()))return;
   const k=B.key(g.id,on,slot),snapshot=d.sessions?.[k]?structuredClone(d.sessions[k]):null;
   const states=Object.fromEntries([...fd.entries()].filter(([k])=>k.startsWith("state-")).map(([k,v])=>[k.slice(6),v]));
   if(!B.record(d,g,on,states,slot))return notice("لا يمكن تعديل هذه الحصة");previous={key:k,snapshot};save();recalc();notice("تم حفظ نداء الحصة");});
 }
}

function bulkPanel(d){
 return `<details class="card" style="margin-top:12px"><summary>إضافة تلاميذ بالجملة</summary>
 <p>الصق اسمًا في كل سطر، أو عمود الأسماء من Excel. لن نقرأ أعمدة أرقام الهاتف.</p>
 <form id="bulkForm">
 <label for="bulkGroup">الفوج</label><select id="bulkGroup">${d.groups.map(g=>`<option value="${esc(g.id)}">${esc(g.name)}</option>`).join("")}</select>
 <label for="bulkNames">الأسماء (لحد 150 سطر)</label><textarea id="bulkNames" rows="5" maxlength="20000" required></textarea>
 <div class="actions"><button id="bulkPreview" type="button" class="secondary">معاينة الأسماء</button><button id="bulkApply" type="submit" disabled>اعتمد الإضافة</button></div>
 <div id="bulkResult" aria-live="polite"></div></form></details>`;
}
function wireBulk(d){
 const form=$("#bulkForm");if(!form)return;
 const names=$("#bulkNames"),group=$("#bulkGroup"),result=$("#bulkResult"),apply=$("#bulkApply");
 const B=FawjnaBooks,D=FawjnaDaily;let ready=null;
 const reset=()=>{ready=null;apply.disabled=true;result.replaceChildren();};
 names.oninput=reset;group.onchange=reset;
 $("#bulkPreview").onclick=()=>{
  const g=d.groups.find(x=>x.id===group.value);if(!g||readOnly(me()))return;
  const review=D.preview(d,g,names.value);
  const good=review.filter(x=>x.status==="ready").length,waiting=Math.max(0,good-B.room(d,g));
  ready=good?{group:g.id,input:names.value}:null;apply.disabled=!ready;
  const namesStatus={ready:"جاهز",invalid:"اسم غير صالح",duplicate:"مكرر في القائمة",exists:"مسجل في الفوج"};
  result.innerHTML=`<p>${good} اسم صالح، ${review.length-good} متجاوز، ${waiting} في الانتظار.</p><ul class="bulk-results">${review.map(x=>`<li>${esc(x.name||"سطر فارغ")} · ${namesStatus[x.status]}</li>`).join("")}</ul>`;
 };
 form.onsubmit=e=>{
  e.preventDefault();if(!ready||ready.group!==group.value||ready.input!==names.value||readOnly(me()))return;
  const g=d.groups.find(x=>x.id===group.value);if(!g)return;
  const entries=D.preview(d,g,names.value).filter(x=>x.status==="ready");let waiting=0,added=0;
  for(const entry of entries){const row=D.add(d,g,entry.name,uid);if(row){added++;if(row.waiting)waiting++;}}
  if(added)save();viewDashboard("students");notice(`أُضيف ${added} تلميذ، منهم ${waiting} في الانتظار`);
 };
}

function showReceipt(d,p){
 const box=$("#paymentDetail");if(!box||!p||p.reverses||d.payments.some(r=>r.reverses===p.id))return;
 const B=FawjnaBooks,s=d.students.find(x=>x.id===p.studentId),g=d.groups.find(x=>x.id===s?.groupId);
 const text=["وصل دفع · فوجنا","التلميذ: "+(s?.name||"—"),"الفوج: "+(g?.name||"—"),"الشهر: "+(p.period||B.month(p.at)),"المدفوع: "+fmt(B.payment(p)),p.balanceAfter===undefined?"الباقي وقت الدفع: غير محفوظ للدفعة القديمة":"الباقي وقت الدفع: "+fmt(p.balanceAfter),"مرجع: "+p.id].join("\n");
 box.hidden=false;box.innerHTML=`<div class="control-row"><h3>وصل الدفع</h3><button class="secondary" id="receiptClose">إغلاق</button></div><p>راجع بيانات الوصل قبل مشاركته مع الولي.</p><textarea id="receiptContent" aria-label="محتوى الوصل" readonly rows="7">${esc(text)}</textarea><button type="button" id="receiptCopy">نسخ الوصل</button>`;
 $("#receiptClose").onclick=()=>box.hidden=true;
 $("#receiptCopy").onclick=async()=>{try{await navigator.clipboard.writeText(text);notice("نُسخ الوصل. لم يُرسل لأي أحد.");}catch{$("#receiptContent").select();notice("حددت الوصل لتنسخه يدويًا");}};
 box.scrollIntoView({block:"nearest"});
}
function wireReceipts(d,ro){
 const B=FawjnaBooks;
 $("#app").querySelectorAll(".receipt-btn").forEach(btn=>btn.onclick=()=>showReceipt(d,d.payments.find(p=>p.id===btn.dataset.id)));
 if(ro)return;
 $("#app").querySelectorAll(".correct-btn").forEach(btn=>btn.onclick=()=>{
  const p=d.payments.find(x=>x.id===btn.dataset.id),box=$("#paymentDetail");
  if(readOnly(me())||!B.cancellable(d,p))return;
  box.hidden=false;box.innerHTML=`<h3>تصحيح دفعة ${fmt(p.amount)}</h3><p>تُحفظ الدفعة الأصلية ويضاف قيد عكسي. اكتب 0 إذا كانت الدفعة بالكامل بالخطأ.</p>
  <form id="correctForm"><label for="correctAmount">المبلغ الصحيح (دج)</label><input id="correctAmount" type="number" step="0.01" required min="0" max="100000000"><label for="correctReason">السبب</label><input id="correctReason" required maxlength="250"><div class="actions"><button>تأكيد التصحيح</button><button type="button" class="secondary" id="abortCorrection">رجوع</button></div></form>`;
  $("#abortCorrection").onclick=()=>box.hidden=true;
  $("#correctForm").onsubmit=e=>{e.preventDefault();if(readOnly(me()))return;if(!B.correct(d,p,$("#correctReason").value,$("#correctAmount").value,uid))return notice("تعذّر التصحيح. راجع المبلغ والسجل.");save();viewDashboard("payments");notice("حُفظ التصحيح وبقيت الدفعة الأصلية في السجل.");};
  box.scrollIntoView({block:"nearest"});
 });
}

async function ownerQueue(){
 const box=$("#ownerQueue");if(!box)return;
 try{
  const {proofs}=await api("owner/proofs");if(!box.isConnected)return;
  box.innerHTML=`<h3>طلبات التفعيل قيد التحقق</h3><p>راجع التحويل خارج فوجنا أولًا. هذه الشاشة لا تتحقق تلقائيًا ولا تحوّل أموالًا.</p>
  ${proofs.length?proofs.map(p=>`<form class="card owner-proof" data-id="${esc(p.id)}" style="margin-top:12px"><h4>${esc(p.email)} · ${p.plan==="year"?"سنوية":"شهرية"}</h4><p>رقم العملية: <b dir="ltr">${esc(p.reference)}</b></p>
  <label>سبب القرار<input name="reason" maxlength="250" required></label><div class="actions"><button name="decision" value="approved">قبول وتفعيل</button><button name="decision" value="rejected" class="secondary">رفض</button></div></form>`).join(""):"<p>لا توجد طلبات معلّقة.</p>"}`;
  box.querySelectorAll(".owner-proof").forEach(form=>form.onsubmit=async e=>{
   e.preventDefault();const decision=e.submitter?.value,reason=new FormData(form).get("reason").trim();
   if(!reason||!["approved","rejected"].includes(decision))return;
   if(!confirm(decision==="approved"?"هل تحققت من التحويل وتريد تفعيل الاشتراك؟":"هل تريد رفض الطلب وإظهار السبب للأستاذ؟"))return;
   form.querySelectorAll("button").forEach(b=>b.disabled=true);
   try{await api("owner/review","POST",{id:form.dataset.id,decision,reason});notice(decision==="approved"?"تم تفعيل الاشتراك":"تم توثيق الرفض");await ownerQueue();}
   catch(err){notice(err.message);form.querySelectorAll("button").forEach(b=>b.disabled=false);}
  });
 }catch(e){if(box.isConnected)box.textContent=e.message;}
}
