"use strict";
/* نسخة الخادم للحسابات؛ وضع الملفات الثابتة للاختبار ببيانات وهمية فقط. */
const CFG = window.FAWJNA_CONFIG;
const $ = (s, el=document) => el.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt = n => Number(n||0).toLocaleString("fr-DZ",{maximumFractionDigits:2}) + " دج";
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2,8);
const store = {
  get(k, d){ try { return JSON.parse(localStorage.getItem("fawjna_"+k)) ?? d; } catch { return d; } },
  set(k, v){ localStorage.setItem("fawjna_"+k, JSON.stringify(v)); }
};
async function hash(text){
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2,"0")).join("");
}
let teachers = CFG.serverMode ? [] : store.get("teachers", []);
let session = CFG.serverMode ? null : store.get("session", null);
const me = () => demo || (CFG.serverMode ? cloud : teachers.find(t => t.id === session));
const save = () => { if(demo)return;if(CFG.serverMode)writeCloud();else store.set("teachers", teachers); };
function data(){ const t = me(); t.data ??= {groups:[],students:[],payments:[],absences:[]}; return t.data; }
function trialLeft(t){ return Math.ceil((t.trialEnds - Date.now()) / 86400000); }
function readOnlyReason(t){
 if(demo)return "";
 if(CFG.serverMode&&cloudFailure)return "المزامنة توقفت. يمكنك الاطلاع والتصدير، لكن آخر تعديل قد لا يكون محفوظًا. نزّل نسخة JSON قبل إعادة التحميل.";
 if(t.archived)return "الحساب مؤرشف. تبقى القراءة والتصدير متاحين؛ التعديل موقوف حتى إلغاء الأرشفة أو تفعيل الاشتراك.";
 if(trialLeft(t)<=0&&!(t.subscriptionUntil>Date.now()))return t.subscriptionUntil?"انتهى الاشتراك. يمكنك الاطلاع والتصدير؛ بياناتك محفوظة.":"انتهت التجربة المجانية. يمكنك الاطلاع والتصدير؛ بياناتك محفوظة.";
 return "";
}
function readOnly(t){return Boolean(readOnlyReason(t));}

let demo=null, toastTimer;
function startDemo(){
 demo={id:"demo",firstName:"أستاذ",lastName:"تجريبي",trialEnds:Date.now()+86400000,data:{
 groups:[{id:"dg",name:"رياضيات · الرابعة متوسط",fee:2000,schedule:"الجمعة 09:00 · السبت 12:00"}],
 students:["نور","ياسين","مريم","آدم","سارة"].map((name,i)=>({id:"d"+i,name:name+" (وهمي)",groupId:"dg",parentPhone:""})),
 payments:[{id:"p1",studentId:"d0",amount:2000,at:Date.now()},{id:"p2",studentId:"d1",amount:2000,at:Date.now()},{id:"p3",studentId:"d2",amount:1000,at:Date.now()}],absences:[]}};
 viewDashboard("today");
}
function notice(text){const box=$("#toast");box.textContent=text;clearTimeout(toastTimer);toastTimer=setTimeout(()=>box.textContent="",2800);}
function monthKey(ms){return FawjnaBooks.month(ms);}
function studentProfile(id){
 const d=data(),entry=d.students.find(x=>x.id===id);if(!entry)return;
 const roster=FawjnaDaily.related(d,entry),ids=new Set(roster.map(s=>s.id)), canEdit=!readOnly(me());
 const panel=$("#profile"), available=d.groups.filter(g=>!roster.some(s=>s.groupId===g.id));
 const groupName=id=>d.groups.find(g=>g.id===id)?.name||"—";
 const day=ms=>new Date(ms).toLocaleDateString("ar-DZ"), label=id=>esc(groupName(roster.find(s=>s.id===id)?.groupId));
 const payments=d.payments.filter(x=>ids.has(x.studentId)).slice().reverse();
 const absences=d.absences.filter(x=>ids.has(x.studentId)).slice().reverse();
 const records=Object.values(d.sessions||{}).flatMap(q=>Object.entries(q.states).filter(([id])=>ids.has(id)).map(([id,state])=>({...q,id,state}))).sort((a,b)=>b.date.localeCompare(a.date));
 panel.hidden=false;panel.innerHTML=`<div class="control-row"><h3 id="profile-heading" tabindex="-1">${esc(entry.name)}</h3><button class="secondary" id="closeProfile">إغلاق الملف</button></div>
 <div class="grid">${roster.map(s=>`<div class="stat">${esc(groupName(s.groupId))}${s.waiting?" · في الانتظار":""}<b>${fmt(studentPaid(d,s.id))}</b><span>دفعات هذا الشهر</span></div>`).join("")}</div>
 ${canEdit&&available.length?`<form id="linkGroup" class="control-row" style="margin:12px 0"><label for="linkGroupId">أضف نفس التلميذ لفوج آخر</label><select id="linkGroupId" name="group">${available.map(g=>`<option value="${esc(g.id)}">${esc(g.name)}</option>`).join("")}</select><button>ربط الفوج</button></form>`:""}
 <div class="grid"><div><h4>سجل الدفعات</h4>${payments.length?`<ul>${payments.map(x=>`<li>${day(x.at)} · ${label(x.studentId)} · ${x.reverses?"تصحيح ":""}${fmt(FawjnaBooks.payment(x))}</li>`).join("")}</ul>`:`<p>لا توجد دفعات.</p>`}</div>
 <div><h4>سجل الغياب</h4>${absences.length?`<ul>${absences.map(x=>`<li>${day(x.at)} · ${label(x.studentId)}</li>`).join("")}</ul>`:`<p>لا يوجد غياب فردي مسجّل.</p>`}</div>
 <div><h4>نداء الحصص</h4>${records.length?`<ul>${records.map(x=>`<li>${esc(x.date)} · ${label(x.id)} · ${x.state==="present"?"حاضر":"غائب"}</li>`).join("")}</ul>`:"<p>لا يوجد نداء مسجل.</p>"}</div></div>`;
 $("#closeProfile").onclick=()=>{panel.hidden=true;$("#q")?.focus();};
 if($("#linkGroup"))$("#linkGroup").onsubmit=e=>{e.preventDefault();if(readOnly(me()))return;const g=d.groups.find(g=>g.id===$("#linkGroupId").value);const row=FawjnaDaily.add(d,g,entry.name,uid,entry);if(!row)return;save();viewDashboard("students");studentProfile(entry.id);notice(row.waiting?"رُبط بملفه وأُضيف إلى الانتظار":"أُضيف الفوج لنفس ملف التلميذ");};
 $("#profile-heading").focus();panel.scrollIntoView({block:"nearest"});
}
let attendanceGroup="", attendanceTime="";
function openAttendance(group,time=""){attendanceGroup=group;attendanceTime=time;viewDashboard("absences");}
function dashboardToday(d){
 const agenda=FawjnaDaily.agenda(d);
 return `<div class="grid">
 <section class="card"><span class="step">الجدول</span><h3>حصص اليوم</h3>${agenda.length?agenda.map(({g,slot,time})=>`<div class="control-row attendance-row"><div><strong>${esc(g.name)}</strong><p>${esc(slot)}</p></div><button class="agenda-start" data-group="${esc(g.id)}" data-time="${esc(time||"")}">افتح النداء</button></div>`).join(""):`<p>لا توجد حصة مجدولة اليوم. أضف أوقات الحصص من صفحة الأفواج.</p><button class="secondary" style="margin-top:12px" data-action="tab-groups">فتح الأفواج</button>`}</section>
 ${demo?`<section class="card demo-quick"><span class="step">جرّب بنفسك</span><h3>كيفاش تتبدّل المستحقات بعد دفعة؟</h3><p>هذه دفعة وهمية، ماشي تحويل أموال.</p><button type="button" id="demoPracticePay" data-action="demo-pay" ${d.payments.some(p=>p.id==="demo-practice-payment")?"disabled":""}>سجّل دفعة وهمية بـ1 000 دج</button>${d.payments.some(p=>p.id==="demo-practice-payment")?`<p role="status">تسجّلت الدفعة في العرض فقط. المتبقي: ${fmt(FawjnaBooks.ledger(d,FawjnaBooks.month(Date.now())).balance)}.</p>`:""}</section>`:""}
 <section class="card"><span class="step">المتابعة اليومية</span><h3>سجّل الغياب أو الدفعة</h3><div class="actions"><button data-action="tab-absences">سجّل الحضور</button><button class="secondary" data-action="tab-payments">سجّل دفعة</button></div></section></div>`;
}
function renderNav(){const t=me();$("#nav").innerHTML=demo?'<button class="secondary" data-action="logout">خروج من الديمو</button>':t?'<span class="who">'+esc(t.firstName)+'</span> <button class="secondary" data-action="logout">خروج</button>':'<button class="ghost" data-action="login">دخول</button> <button data-action="demo">جرّب الآن</button>';}
function viewHome(){
 renderNav();
 $("#app").innerHTML=`
 <section class="hero"><div><span class="tag">مكتب رقمي لأساتذة الدعم</span><h1>فوجنا… أفواجك كاملة في جيبك</h1><p>اعرف في لحظة شكون خلّص، شكون غاب، وواش بقالك تحصّل. واجهة عربية مريحة من الهاتف.</p>
 <div class="actions"><button id="landing-start" class="primary" data-action="start">ابدأ الآن — 7 أيام</button><button class="secondary" data-action="demo">جرّب بفوج وهمي</button></div>
 <div class="offer-note"><p><strong>الفوج الوهمي:</strong> بلا حساب. ما يحفظش وما يرسلش بيانات.</p><p><strong>تجربة الحساب:</strong> 7 أيام بلا بطاقة، ثم <bdi>1 000</bdi> دج شهريًا أو <bdi>10 000</bdi> دج سنويًا. بلا اشتراك، تبقى بياناتك متاحة للقراءة والتصدير.</p></div></div>
 <div class="preview" aria-label="مثال من لوحة الأستاذ"><div class="kicker">معاينة ببيانات وهمية</div><h3>رياضيات · الرابعة متوسط</h3>
 <div class="preview-row"><p>التلاميذ</p><strong>5 تلاميذ</strong></div><div class="preview-row"><p>المقبوض هذا الشهر</p><strong>5,000 دج</strong></div>
 <div class="preview-row"><p>المتبقي تقديريًا</p><strong>5,000 دج</strong></div><div class="progress" aria-label="نصف المبلغ محصّل"><span style="width:50%"></span></div></div></section>
 <section class="section"><h2>نهار الأستاذ، خطوة بخطوة</h2><div class="grid">
 <article class="card"><span class="step">01 · نظّم</span><h3>فوج في دقيقة</h3><p>اسم الفوج، التوقيت والسعر، وبعدها أضف التلاميذ بالاسم.</p></article>
 <article class="card"><span class="step">02 · تابع</span><h3>الحضور والدفعات</h3><p>سجّل الدفعات والغياب، وافتح سجل أي تلميذ من البحث.</p></article>
 <article class="card"><span class="step">03 · تواصل</span><h3>رسالة للولي</h3><p>فوجنا يجهّز نص الغياب، وأنت تراجع الرسالة وترسلها من واتساب.</p></article></div></section>
 <section class="section"><h2>أدوات تسيير أفواج الدعم</h2>
 <p style="margin-bottom:12px">الدفتر والمقاعد والخصومات والدورات متاحة للتجربة. الإرسال للولي يبقى يدويًا.</p>
 <div class="grid"><article class="card"><span class="step">الدفتر المالي</span><h3>الشهر الجاي وإغلاق الشهر</h3><p>توقّع التحصيل منفصل عن المقبوض والمتأخرات والمصاريف. عند الإغلاق، نحفظ التقرير ونرحّل المتأخرات بلا ما نمسحو سجل الدفعات.</p></article>
 <article class="card"><span class="step">تنظيم الأفواج</span><h3>المقاعد وقائمة الانتظار</h3><p>سعة لكل فوج، وقائمة انتظار تتحرّك كي يفرغ مكان.</p></article>
 <article class="card"><span class="step">تسعير مرن</span><h3>تخفيض الإخوة</h3><p>ربط الإخوة بولي مشترك بعد التأكيد، ودفع بالحصة أو بالشهر لكل تلميذ.</p></article>
 <article class="card"><span class="step">قبل الامتحانات</span><h3>دورات مكثّفة</h3><p>باقة بسعر وتاريخ نهاية منفصلين عن الشهرية، ومسودة إعلان جماعي للأولياء.</p></article></div></section>
 <section class="section"><h2>باقات فوجنا</h2><div class="grid"><article class="card"><h3>شهري</h3><b class="price">${fmt(CFG.pricing.monthlyDZD)}</b><p>سعر الشهر</p></article><article class="card"><h3>سنوي</h3><b class="price">${fmt(CFG.pricing.yearlyDZD)}</b><p>أوفر من 12 شهرًا بالباقة الشهرية</p></article></div>
 <p style="margin-top:10px">جرّب 7 أيام بلا بطاقة بنكية. الدفع عبر بريدي موب يدوي: تُراجع العملية قبل التفعيل. CIB والذهبية قريبًا.</p></section>${FawjnaRelease.landing()}`;
 FawjnaRelease.loadReviews();
}
function viewRegister(){
  renderNav();
  $("#app").innerHTML = `<div class="card" style="max-width:480px;margin:auto"><h3>${CFG.serverMode?"إنشاء حساب أستاذ":"إنشاء حساب محلي للتجربة"}</h3><p class="notice">${CFG.serverMode?"بيئة تجريبية خادمية. استعمل بيانات وهمية إلى أن تُفعّل الخصوصية والتحقق من الإيميل.":"استعمل بيانات وهمية فقط. الحساب لا يتزامن بين الأجهزة."}</p>
  <form id="f">
    <label for="registerName">الاسم</label><input id="registerName" name="firstName" required autocomplete="given-name">
    <label for="registerLast">اللقب</label><input id="registerLast" name="lastName" required autocomplete="family-name">
    <label for="authEmail">الإيميل</label><input id="authEmail" name="email" type="email" dir="ltr" autocomplete="email" required>
    <label for="registerPhone">رقم الهاتف</label><input id="registerPhone" name="phone" type="tel" dir="ltr" autocomplete="tel" required placeholder="05xxxxxxxx">
    <label>الولاية (اختياري)</label><input name="wilaya">
    <label>المادة</label><input name="subject">
    <label for="registerPassword">كلمة السر (${CFG.serverMode?12:6} حرفًا على الأقل)</label><input id="registerPassword" name="password" type="password" required minlength="${CFG.serverMode?12:6}" autocomplete="new-password">
    ${FawjnaRelease.legal()}<label style="font-weight:400"><input type="checkbox" name="consent" required style="width:auto"> أوافق على شروط الاستعمال وسياسة الخصوصية.</label>
    <label style="font-weight:400;display:block;margin:8px 0"><input type="checkbox" name="marketing" style="width:auto"> أوافق على تلقي عروض منتجات فوجنا الأخرى (اختياري).</label>
    <p id="authFeedback" role="status"></p><button type="submit" style="width:100%">ابدأ التجربة المجانية</button>
  </form></div>`;
  $("#f").onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const email = fd.get("email").trim().toLowerCase();
    if(CFG.serverMode)return serverEnter("signup",{email,name:fd.get("firstName").trim(),lastName:fd.get("lastName").trim(),password:fd.get("password"),consent:fd.has("consent"),marketing:fd.has("marketing"),phone:fd.get("phone"),wilaya:fd.get("wilaya"),subject:fd.get("subject")});
    if (teachers.some(t => t.email === email)) return alert("هذا الإيميل مسجل من قبل.");
    const t = { id: uid(), firstName: fd.get("firstName"), lastName: fd.get("lastName"), email,
      phone: fd.get("phone"), wilaya: fd.get("wilaya"), subject: fd.get("subject"),
      passwordHash: await hash(fd.get("password")), marketingConsent: !!fd.get("marketing"),
      createdAt: Date.now(), trialEnds: Date.now() + CFG.pricing.trialDays*86400000,
      subscriptionUntil: 0, data: {groups:[],students:[],payments:[],absences:[]} };
    teachers.push(t); save(); session = t.id; store.set("session", session);
    viewDashboard("today");
  };
}
function viewLogin(){
  renderNav();
  $("#app").innerHTML = `<div class="card" style="max-width:420px;margin:auto"><h3>دخول الأستاذ</h3><p>${CFG.serverMode?"افتح حسابك من أي جهاز على هذه النسخة الخادمية.":"للحسابات التجريبية المحفوظة في هذا المتصفح."}</p>
  <div class="actions" style="margin:12px 0"><button class="secondary" data-action="register">${CFG.serverMode?"أنشئ حسابًا":"أنشئ حساب اختبار محلي"}</button></div><form id="f"><label for="authEmail">الإيميل</label><input id="authEmail" name="email" type="email" dir="ltr" autocomplete="email" required>
  <label>كلمة السر</label><input name="password" type="password" required>
  <p id="authFeedback" role="status"></p><button type="submit" style="width:100%">دخول</button></form>${CFG.mailEnabled?'<button class="secondary" data-action="forgot">نسيت كلمة السر</button>':""}</div>`;
  $("#f").onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    if(CFG.serverMode)return serverEnter("signin",{email:fd.get("email"),password:fd.get("password")});
    const t = teachers.find(x => x.email === fd.get("email").trim().toLowerCase());
    if (!t || t.passwordHash !== await hash(fd.get("password"))) return alert("الإيميل أو كلمة السر غير صحيحة.");
    session = t.id; store.set("session", session); viewDashboard("today");
  };
}
async function logout(){
 if(demo){demo=null;return me()?viewDashboard("today"):viewHome();}
 if(CFG.serverMode){try{await cloudQueue;await api("signout","POST",{});setCloud(null);$("#server-status").hidden=true;viewHome();}catch(e){cloudAlert("تعذّر تسجيل الخروج");}return;}
 session=null;store.set("session",null);viewHome();
}

function studentPaid(d, sid){ return d.payments.filter(p => p.studentId === sid && (p.period||monthKey(p.at))===monthKey(Date.now())).reduce((s,p)=>s+FawjnaBooks.payment(p),0); }
function viewDashboard(tab){
  const t = me(); if (!t) return viewHome();
  renderNav();
  const d = data(), ro = readOnly(t);
  const B=FawjnaBooks,m=B.month(Date.now()),ledger=B.ledger(d,m);
  const expected = ledger.charge;
  const collected = d.payments.filter(p=>B.month(p.at)===m).reduce((s,p)=>s+B.payment(p),0);
  const tabs = [["today","اليوم"],["groups","الأفواج"],["students","التلاميذ"],["payments","الدفعات"],["absences","الغياب"],["finance","دفتر الشهر"],["account","حسابي"]];if(!demo&&CFG.serverMode&&CFG.billingReview&&t.billingOwner)tabs.push(["owner","لوحة المالك"]);
  let body = tab==="today" ? dashboardToday(d) : tab==="finance" ? financialPanel(d,ro) : tab==="owner"?'<section class="card" id="ownerQueue"><h3>طلبات التفعيل</h3><p>جارٍ التحميل…</p></section>':"";
  if (tab === "groups") body = `
    ${ro?"":`<form id="gf" class="card"><h3>فوج جديد</h3>
      <label>اسم الفوج</label><input name="name" required placeholder="فوج السبت — 4 متوسط">
      <label for="groupFee">السعر (دج)</label><input id="groupFee" name="fee" type="number" min="0" max="100000000" step="0.01" required>
      <label for="groupBilling">نوع التسعير</label><select id="groupBilling" name="billing"><option value="monthly">شهري</option><option value="session">بالحصة المسجّلة</option><option value="intensive">دورة مكثّفة</option></select>
      <div id="courseDates" hidden><label for="groupStarts">بداية الدورة</label><input id="groupStarts" name="starts" type="date"><label for="groupEnds">نهاية الدورة</label><input id="groupEnds" name="ends" type="date"></div>
      <label for="groupCapacity">عدد المقاعد (0 = بلا حد)</label><input id="groupCapacity" name="capacity" type="number" value="0" min="0" max="10000">
      <label for="groupDiscount">تخفيض الإخوة المؤكدين</label><input id="groupDiscount" name="discount" type="number" value="0" min="0" max="1000000" step="0.01"><label>نوع التخفيض<select name="discountMode"><option value="percent">نسبة %</option><option value="fixed">مبلغ بالدينار</option></select></label>
      <label>المادة</label><input name="subject" maxlength="80"><label>المستوى</label><input name="level" maxlength="80">
      <fieldset><legend>الحصص الأسبوعية</legend><div id="weeklySlots"></div><button id="addSlot" class="secondary" type="button">أضف موعدًا</button></fieldset><input name="schedule" type="hidden">
      <button>إضافة الفوج</button></form>`}
    <div class="grid" style="margin-top:16px">${d.groups.map(g=>`
      <div class="card"><h3>${esc(g.name)}</h3><p>${fmt(g.fee)} / ${g.billing==="session"?"الحصة":g.billing==="intensive"?"الدورة":"الشهر"}<br>${esc([g.subject,g.level].filter(Boolean).join(" · "))}<br>${esc(g.schedule||"")}<br>
      ${B.roster(d,g).length}${g.capacity?"/"+g.capacity:""} مسجّلين · ${d.students.filter(s=>s.groupId===g.id&&s.waiting).length} في الانتظار</p>
      ${g.ends?`<p>حتى ${esc(g.ends)}</p>`:""}
      ${!ro&&B.nextWait(d,g)?`<div class="actions" style="margin-top:10px"><button class="secondary capacity-edit" data-id="${esc(g.id)}">إدارة المقاعد</button><button type="button" class="secondary invite-waiting" data-id="${esc(g.id)}" ${B.room(d,g)?"":"disabled"}>قبول أول منتظر</button></div>`:""}
      ${g.billing==="intensive"?`<details style="margin-top:10px"><summary>مسودة إعلان الدورة</summary><p>السلام عليكم، دورة ${esc(g.name)} من ${esc(g.starts)} إلى ${esc(g.ends)}. السعر ${fmt(g.fee)}. للتسجيل، تواصلوا مع الأستاذ.</p></details>`:""}</div>`).join("") || "<p>لا أفواج بعد.</p>"}</div>`;
  if (tab === "students") body = `
    ${ro?"":!d.groups.length?`<p class="empty">أضف فوجًا قبل إضافة التلميذ.</p>`:`<form id="sf" class="card"><h3>تلميذ جديد</h3>
      <label>الاسم الكامل</label><input name="name" required>
      <label>الفوج</label><select name="groupId">${d.groups.map(g=>`<option value="${g.id}">${esc(g.name)}</option>`).join("")}</select>
      ${demo?"":`<label>هاتف الولي (اختياري)</label><input name="parentPhone" type="tel" dir="ltr" placeholder="0550123456">`}
      <label>تاريخ الالتحاق</label><input name="joinedDate" type="date" max="${FawjnaDaily.localDate()}" value="${FawjnaDaily.localDate()}" required><label>احتساب الشهر الأول</label><select name="firstMonthPolicy"><option value="full">كامل</option><option value="prorata">نسبي حسب الأيام المتبقية، مع احتساب يوم الالتحاق</option></select><label for="studentFamily">رمز العائلة (اختياري، بعد التأكد أنهم إخوة)</label><input id="studentFamily" name="family" maxlength="60">
      <button>إضافة التلميذ</button></form>`}
    ${!ro&&d.groups.length?bulkPanel(d):""}
    <p id="noStudentResults" hidden>لا نتائج مطابقة للاسم.</p><input id="q" aria-label="ابحث باسم التلميذ" type="search" placeholder="ابحث عن تلميذ…"  style="margin-top:16px">
    <table><tr><th>التلميذ</th><th>الفوج</th><th>المستحق</th><th>المدفوع</th><th>الحالة</th></tr>
    ${d.students.filter((s,i,all)=>all.findIndex(x=>FawjnaDaily.personId(x)===FawjnaDaily.personId(s))===i).map(st=>{
      const memberships=FawjnaDaily.related(d,st),fee=memberships.reduce((n,s)=>n+B.due(d,s,m),0),paid=memberships.reduce((n,s)=>n+studentPaid(d,s.id),0);
      const cls=fee===0?"":paid>=fee?"paid":paid>0?"partial":"unpaid",label=memberships.every(s=>s.waiting)?"في الانتظار":fee===0?"لا مستحقات":cls==="paid"?"خلّص":cls==="partial"?"جزئي":"مازال";
      return `<tr class="srow"><td><button type="button" class="link profile-link" data-id="${esc(st.id)}">${esc(st.name)}</button></td><td>${memberships.map(s=>esc(d.groups.find(g=>g.id===s.groupId)?.name||"—")).join(" · ")}</td><td>${fmt(fee)}</td><td>${fmt(paid)}</td><td><span class="badge ${cls}">${label}</span></td></tr>`;}).join("")}
    </table><section id="profile" hidden class="card detail" aria-labelledby="profile-heading"></section>`;
  if (tab === "payments") body = `
    ${ro?"":!d.students.some(s=>!s.waiting&&!s.inactive)?`<p class="empty">أضف تلميذًا نشطًا قبل تسجيل دفعة.</p>`:`<form id="pf" class="card"><h3>تسجيل دفعة</h3>
      <label>التلميذ</label><select name="studentId">${d.students.filter(s=>!s.waiting&&!s.inactive).map(s=>`<option value="${esc(s.id)}">${esc(s.name)} · ${esc(d.groups.find(g=>g.id===s.groupId)?.name||"")}</option>`).join("")}</select>
      <label for="paymentPeriod">تُحسب على</label><select id="paymentPeriod" name="period"><option value="${m}">الشهر الحالي</option>${B.otherPeriods(d,m).map(q=>`<option value="${esc(q)}">متأخرات ${esc(q)}</option>`).join("")}</select>
      <p id="paymentRemaining" role="status"></p><button id="fillFullPayment" type="button" class="secondary">المبلغ كاملًا</button><label for="paymentAmount">المبلغ (دج)</label><input id="paymentAmount" name="amount" type="number" min="0.01" max="100000000" step="0.01" required>
      <button>تسجيل</button></form>`}
    <table style="margin-top:16px"><tr><th>التاريخ</th><th>التلميذ</th><th>المبلغ</th><th>الإجراء</th></tr>
    ${[...d.payments].reverse().map(p=>{const cancelled=d.payments.some(x=>x.reverses===p.id);return `<tr><td>${new Date(p.at).toLocaleDateString("fr-DZ")}</td>
      <td>${esc(d.students.find(s=>s.id===p.studentId)?.name||"")}</td><td>${fmt(B.payment(p))}${p.reverses?" · تصحيح":cancelled?" · أُلغيت":""}</td><td>
      ${!p.reverses&&!cancelled?`<button class="link receipt-btn" data-id="${esc(p.id)}">وصل الدفع</button>`:""}
      ${!ro&&B.cancellable(d,p)?`<button class="link correct-btn" style="margin-inline-start:10px" data-id="${esc(p.id)}">تصحيح</button>`:""}</td></tr>`;}).join("")}</table><section id="paymentDetail" class="card detail" hidden></section>`;
  if (tab === "absences") body = attendancePanel(d,ro) + `
    ${ro?"":!d.students.some(s=>!s.waiting&&!s.inactive)?`<p class="empty">أضف تلميذًا نشطًا قبل تسجيل غياب.</p>`:`<form id="af" class="card"><h3>غياب يومي خارج نداء الحصص</h3><p>لغياب مرتبط بموعد محدد، استعمل نداء الحصة بالأعلى.</p>
      <label>التلميذ</label><select name="studentId">${d.students.filter(s=>!s.waiting&&!s.inactive).map(s=>`<option value="${esc(s.id)}">${esc(s.name)} · ${esc(d.groups.find(g=>g.id===s.groupId)?.name||"")}</option>`).join("")}</select>
      <button>${demo?"تسجيل غياب تجريبي":"تسجيل الغياب"}</button></form>`}
    <table style="margin-top:16px"><tr><th>التاريخ</th><th>التلميذ</th><th>الإجراء</th></tr>
    ${[...d.absences].reverse().map(a=>{const st=d.students.find(s=>s.id===a.studentId), phone=guardianPhone(st?.parentPhone);
     const date=FawjnaBooks.dateOf(a.at), msg=encodeURIComponent(`السلام عليكم، سجّلنا غيابًا باسم ${st?.name||""} بتاريخ ${date}. يمكنكم الرد للاستفسار. — فوجنا`);
     return `<tr><td>${esc(date)}</td><td>${esc(st?.name||"")}</td><td>
     ${!ro&&!demo&&phone?`<a href="https://wa.me/${phone}?text=${msg}" target="_blank" rel="noopener noreferrer">فتح مسودة واتساب</a> `:""}
     ${!ro&&!B.closed(d,date.slice(0,7))?`<button type="button" class="secondary undo-daily-absence" data-id="${esc(a.id)}">إلغاء الغياب</button>`:""}</td></tr>`;}).join("")}</table>`;
  if (tab === "account") body = demo ? `<div class="card"><h3>حساب تجريبي</h3><p>الاشتراك والتصدير غير متاحين في الديمو.</p></div>` : `<div class="card"><h3>حسابي</h3>
    <p>${esc(t.firstName)} ${esc(t.lastName)} — ${esc(t.email)} — ${esc(t.wilaya)}</p>
    <p>${t.subscriptionUntil > Date.now() ? "مفعّل حتى " + new Date(t.subscriptionUntil).toLocaleDateString("fr-DZ")
      : trialLeft(t) > 0 ? `التجربة المجانية: بقي ${trialLeft(t)} يوم` : (t.subscriptionUntil?"انتهى الاشتراك":"انتهت التجربة") + " — الحساب للقراءة والتصدير فقط، وبياناتك محفوظة."}</p>
    ${t.trialNotice===5||t.trialNotice===7?`<p class="notice">${t.trialNotice===5?"أنت في اليوم الخامس من التجربة. راجع الاشتراك إذا أردت الاستمرار.":"هذا آخر يوم من التجربة المجانية."}</p>`:""}<p>الاشتراك: ${fmt(CFG.pricing.monthlyDZD)}/شهر أو ${fmt(CFG.pricing.yearlyDZD)}/سنة عبر ${esc(CFG.payment.method)}${t.paymentRIP ? " — RIP: " + esc(t.paymentRIP.trim()) + ' <button type="button" class="secondary" id="copyRip">نسخ RIP</button>' : ""}، ${CFG.serverMode&&CFG.billingReview?"ابعث رقم العملية للمراجعة.":"الدفع غير متاح في هذه النسخة."}</p>
    <button class="secondary" data-action="students-csv">تصدير التلاميذ CSV</button> <button class="secondary" data-action="export">نسخة JSON</button> ${CFG.serverMode?(cloudFailure?'<p>تصدير Excel متوقف حتى ترجع المزامنة؛ نزّل نسخة JSON للاحتفاظ بالتعديلات المحلية.</p>':'<a href="/api/export.xlsx">تصدير البيانات إلى Excel</a>'):""}</div>
    ${CFG.serverMode?`<section class="card" style="margin-top:12px"><h3>خيارات الحساب</h3><label><input id="marketingSetting" type="checkbox" ${t.marketingConsent?"checked":""}> أقبل عروض فوجنا (اختياري)</label>
    ${FawjnaRelease.reviewSection()} ${CFG.billingReview?`<p>${t.proof&&!t.proof.reviewed?"التحويل قيد التحقق":t.proof?.decision==="rejected"?"التحويل مرفوض: "+esc(t.proof.reason):t.proof?.decision==="approved"?"تم قبول آخر تحويل":"أرسل رقم عملية تحويل مؤكدة فقط."}</p><form id="proofForm"><label for="proofPlan">الباقة</label><select id="proofPlan" name="plan"><option value="month">شهرية</option><option value="year">سنوية</option></select><label for="proofRef">رقم العملية</label><input id="proofRef" name="reference" required minlength="6" maxlength="48"><button>إرسال للتحقق</button></form>`:""}</section>`:""}`;
  $("#app").innerHTML = `
    ${demo?`<div class="notice demo-label"><strong>أنت في فوج وهمي</strong>التغييرات مؤقتة، لا تُحفظ ولا تُرسل.</div>`:""}
    <header class="page-head"><p class="step">مكتب الأستاذ</p><h1>${tabs.find(x=>x[0]===tab)?.[1]||"اليوم"}</h1><p>${new Date().toLocaleDateString("ar-DZ",{weekday:"long",month:"long",day:"numeric"})}</p></header>
    ${ro?`<div class="notice" id="readOnlyNotice">${esc(readOnlyReason(t))}</div>`:""}
    <div class="stats">
      <div class="stat">مستحقات الشهر التقديرية<b>${fmt(expected)}</b></div>
      <div class="stat">المقبوض هذا الشهر<b>${fmt(collected)}</b></div>
      <div class="stat">المتبقي من الشهر<b>${fmt(ledger.balance)}</b></div><div class="stat">متأخرات الأشهر السابقة<b>${fmt(B.summary?.(d,m).arrears||0)}</b></div>
      <div class="stat">التلاميذ<b>${new Set(d.students.map(FawjnaDaily.personId)).size}</b></div>
    </div>
    <div class="tabs">${tabs.map(([k,l])=>`<button class="${k===tab?"active":""}" data-action="tab-${k}">${l}</button>`).join("")}</div>
    ${body}`;
  $("#app").querySelectorAll("table").forEach(table=>{const box=document.createElement("div");box.className="tablebox";table.before(box);box.append(table);});
  $("#app").querySelectorAll(".profile-link").forEach(btn=>btn.onclick=()=>studentProfile(btn.dataset.id));
  const bind = (id, fn) => { const f = $(id); if (f) f.onsubmit = e => { e.preventDefault(); fn(new FormData(e.target)); }; };
  const billing=$("#groupBilling");
  FawjnaRelease.wireSlots();
  if(billing)billing.onchange=()=>{const intensive=billing.value==="intensive";$("#courseDates").hidden=!intensive;$("#groupStarts").required=intensive;$("#groupEnds").required=intensive;};
  bind("#gf", fd => {
    const billing=fd.get("billing"),name=fd.get("name").trim(),starts=billing==="intensive"?fd.get("starts"):"",ends=billing==="intensive"?fd.get("ends"):"";
    if(!name||billing==="intensive"&&(!starts||!ends||ends<starts))return notice("تأكد من الاسم وتواريخ الدورة");
    let slots;try{slots=FawjnaRelease.readSlots();}catch(err){return notice(err.message);}
    if(FawjnaDaily.overlap(slots,d.groups.flatMap(g=>g.slots||[]))&&!confirm("هذا الموعد يتداخل مع حصة أخرى. هل تريد الاحتفاظ به؟"))return;
    d.groups.push({id:uid(),name,subject:fd.get("subject"),level:fd.get("level"),slots,fee:B.money(fd.get("fee")),schedule:slots.map(q=>FawjnaDaily.days[q.day]+" "+q.time+"–"+q.end).join(" · ")||fd.get("schedule"),capacity:B.cash(fd.get("capacity")),billing,discountMode:fd.get("discountMode"),discount:fd.get("discountMode")==="fixed"?B.money(fd.get("discount")):Math.min(100,B.money(fd.get("discount"))),starts,ends});
    save(); viewDashboard("groups"); notice("تمت إضافة الفوج");
  });
  $("#app").querySelectorAll(".capacity-edit").forEach(btn=>btn.onclick=()=>{
    const g=d.groups.find(x=>x.id===btn.dataset.id);if(ro||!g)return;
    const val=prompt("عدد المقاعد (0 = بلا حد)",String(g.capacity||0));if(val===null||!/^\d+$/.test(val)||+val>10000||(+val&&+val<B.roster(d,g).length))return notice("السعة لا تكون أقل من عدد المسجّلين");
    g.capacity=Number(val);save();viewDashboard("groups");notice("تم تحديث المقاعد");
  });
  $("#app").querySelectorAll(".invite-waiting").forEach(btn=>btn.onclick=()=>{
    const g=d.groups.find(x=>x.id===btn.dataset.id);if(ro||!g)return;
    const s=B.activate(d,g);if(!s)return notice("لا يوجد مقعد متاح");
    save();viewDashboard("groups");notice(s.name+" انتقل من الانتظار إلى المسجّلين");
  });
  bind("#sf", fd => { const g=d.groups.find(x=>x.id===fd.get("groupId")),name=fd.get("name").trim();if(!g||!name)return;
    const rawPhone=(fd.get("parentPhone")||"").trim(),phone=guardianPhone(rawPhone);if(rawPhone&&!phone)return notice("اكتب رقم هاتف جزائري محمول صالح للولي، أو اترك الحقل فارغًا.");
    const row=FawjnaDaily.add(d,g,name,uid);if(!row)return;row.parentPhone=phone||"";row.family=fd.get("family").trim();row.joinedDate=fd.get("joinedDate");row.joinedAt=Date.parse(row.joinedDate+"T00:00:00+01:00");row.firstMonthPolicy=fd.get("firstMonthPolicy");row.feeAtJoin=g.fee;save(); viewDashboard("students"); notice(row.waiting?"الفوج ممتلئ، أضيف التلميذ إلى الانتظار":"تمت إضافة التلميذ"); });
  const paymentForm=$("#pf");
  if(paymentForm){
   const balance=()=>{const period=$("#paymentPeriod").value,id=paymentForm.elements.studentId.value,old=B.closed(d,period);return old?B.outstanding(d,old,old.students.find(s=>s.id===id)):ledger.students.find(s=>s.id===id)?.balance||0;};
   const recalcPayment=()=>{const left=balance();$("#paymentRemaining").textContent="المتبقي لهذه الفترة: "+fmt(left);$("#fillFullPayment").disabled=left<=0;};
   paymentForm.elements.studentId.onchange=recalcPayment;$("#paymentPeriod").onchange=recalcPayment;$("#fillFullPayment").onclick=()=>{$("#paymentAmount").value=balance();$("#paymentAmount").focus();};recalcPayment();
  }
  bind("#pf", fd => { const studentId=fd.get("studentId"),amount=B.money(fd.get("amount"));if(!amount||!d.students.some(s=>s.id===studentId&&!s.waiting&&!s.inactive))return;
    const period=fd.get("period"),report=B.closed(d,period);
    if(period!==m){const line=report?.students.find(s=>s.id===studentId);if(!line||amount>B.outstanding(d,report,line))return notice("راجع المبلغ المتبقي لهذا التلميذ في الشهر المختار");}
    const currentBalance=report?B.outstanding(d,report,report.students.find(s=>s.id===studentId)):ledger.students.find(s=>s.id===studentId)?.balance||0;
    if(amount>currentBalance)return notice("مبلغ الدفعة أكبر من المتبقي. الدفع المسبق غير متاح في هذه النسخة.");
    d.payments.push({id:uid(),studentId,amount,period,balanceAfter:Math.max(0,B.subtract(currentBalance,amount)),at:Math.max(Date.now(),(report?.closedAt||0)+1)}); save(); viewDashboard("payments"); notice("تم تسجيل الدفعة");showReceipt(d,d.payments.at(-1)); });
  bind("#af", fd => {
    const st = d.students.find(s=>s.id===fd.get("studentId"));
    if(!st||readOnly(me()))return;
    const now=Date.now(),day=B.dateOf(now);
    if(B.closed(d,day.slice(0,7)))return notice("لا يمكن تعديل شهر مغلق.");
    if(d.absences.some(a=>a.studentId===st.id&&B.dateOf(a.at)===day))return notice("الغياب اليومي مسجّل من قبل.");
    if(Object.values(d.sessions||{}).some(a=>a.date===day&&a.groupId===st.groupId&&Object.hasOwn(a.states||{},st.id)))return notice("لهذا التسجيل نداء حصة اليوم. صحّح الغياب من النداء.");
    d.absences.push({id:uid(),studentId:st.id,at:now});save();
    viewDashboard("absences");notice(demo?"سُجّل غياب وهمي، لم تُرسل رسالة":"سُجّل الغياب. لم تُرسل رسالة.");
  });
  $("#app").querySelectorAll(".undo-daily-absence").forEach(btn=>btn.onclick=()=>{
   if(readOnly(me()))return;
   const i=d.absences.findIndex(a=>a.id===btn.dataset.id);
   if(i<0||B.closed(d,B.month(d.absences[i].at))||!confirm("إلغاء الغياب اليومي المحدد؟"))return;
   d.absences.splice(i,1);save();viewDashboard("absences");notice("أُلغي الغياب اليومي.");
  });
  wireWorkflows(tab,d,ro);
  $("#app").querySelectorAll(".agenda-start").forEach(btn=>btn.onclick=()=>openAttendance(btn.dataset.group,btn.dataset.time));
  if(tab==="students"&&!ro){wireBulk(d);FawjnaRelease.wireImport();}
  if(tab==="payments")wireReceipts(d,ro);
  if(tab==="owner"&&!demo&&CFG.serverMode&&CFG.billingReview&&t.billingOwner)FawjnaRelease.owner(t);
  if(tab==="account"&&!demo&&CFG.serverMode)FawjnaRelease.wireAccount(t);
  if($("#marketingSetting"))$("#marketingSetting").onchange=async e=>{const x=e.currentTarget;const was=t.marketingConsent;x.disabled=true;try{await api("preferences","POST",{marketing:x.checked});t.marketingConsent=x.checked;notice("تم حفظ تفضيل التسويق");}catch(err){x.checked=was;notice(err.message);}finally{x.disabled=false;}};
  if($("#proofForm"))$("#proofForm").onsubmit=async e=>{e.preventDefault();const fd=new FormData(e.currentTarget);try{await api("proof","POST",{plan:fd.get("plan"),reference:fd.get("reference")});t.proof={plan:fd.get("plan"),reviewed:null};viewDashboard("account");notice("تم إرسال رقم العملية للتحقق");}catch(err){notice(err.message);}};
}
function filterStudents(q){ let found=0;document.querySelectorAll(".srow").forEach(r=>{const match=FawjnaDaily.norm(r.cells[0].textContent).includes(FawjnaDaily.norm(q));r.hidden=!match;if(match)found++;});$("#noStudentResults").hidden=!q.trim()||!!found; }
function downloadCSV(name, rows){
  const csvCell=v=>{let t=String(v??"");if(typeof v==="string"&&/^[\s\u0000-\u001f]*[=+@-]|^[\t\r\n]/.test(t))t="'"+t;return '"'+t.replace(/"/g,'""')+'"';};
  const csv = "﻿" + rows.map(r => r.map(csvCell).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], {type:"text/csv;charset=utf-8"}));
  a.download = name; a.click(); URL.revokeObjectURL(a.href);
}
function guardianPhone(raw){const n=String(raw||"").normalize("NFKC").replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/[+() .-]/g,"").replace(/^00213/,"213").replace(/^0/,"213");return /^213[567]\d{8}$/.test(n)?n:"";}
function exportCSV(){
  const d=data(), m=FawjnaBooks.month(Date.now()), ledger=FawjnaBooks.ledger(d,m);
  const amounts=new Map(ledger.students.map(s=>[s.id,s]));
  downloadCSV("fawjna-students.csv", [["التلميذ","الفوج","هاتف الولي","المستحق","المدفوع"],
    ...d.students.map(st => { const g=d.groups.find(g=>g.id===st.groupId);
      return [st.name, g?.name||"", st.parentPhone||"", amounts.get(st.id)?.charge||0, amounts.get(st.id)?.paid||0]; })]);
}

document.addEventListener("input",e=>{if(e.target.id==="q")filterStudents(e.target.value);});
document.addEventListener("click",e=>{
 const button=e.target.closest("button[data-action]");if(!button||button.disabled)return;
 const action=button.dataset.action;
 if(action.startsWith("tab-")){const name=action.slice(4);if(["today","groups","students","payments","absences","finance","account","owner"].includes(name))viewDashboard(name);return;}
 const leave=(mode,fn)=>CFG.serverMode&&location.pathname==="/"?location.assign("/app?mode="+mode):fn();
 const practice=()=>{
  if(!demo)return;
  const d=data(),period=FawjnaBooks.month(Date.now()),student=d.students.find(s=>s.id==="d2");if(!student||d.payments.some(p=>p.id==="demo-practice-payment"))return;
  const balance=FawjnaBooks.ledger(d,period).students.find(s=>s.id===student.id)?.balance||0;
  if(balance<1000){notice("المتبقي في هذا التسجيل أقل من مبلغ الدفعة التجريبية.");return;}
  d.payments.push({id:"demo-practice-payment",studentId:student.id,amount:1000,at:Date.now(),period});
  viewDashboard("today");
 };
 const routes={"demo-pay":practice,login:()=>leave("login",viewLogin),register:()=>leave("register",viewRegister),demo:()=>leave("demo",startDemo),logout,start:FawjnaRelease.start,forgot:()=>FawjnaRelease.password(),export:FawjnaRelease.exportData,"students-csv":exportCSV};
 routes[action]?.();
});
initApp();
