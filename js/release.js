"use strict";
const FawjnaRelease=(()=>{
 const landingPath=()=>location.pathname==="/"||location.pathname==="/index.html";
 const legal=()=>`<details><summary>شروط الاستعمال</summary><p>فوجنا أداة لتنظيم دروس الدعم. تتحمّل مسؤولية صحة البيانات التي تدخلها وحقك في إدارتها. تستمر التجربة سبعة أيام، وبعدها يمكنك الاطلاع والتصدير دون تعديل حتى تفعيل الاشتراك. الأسعار 1 000 دج شهريًا أو 10 000 دج سنويًا. الدفع ببريدي موب والمراجعة يدويان. التوقعات تقديرية، ولا تمثّل أرباحًا أو ضمان تحصيل. التطبيق يفتح رسالة واتساب للمراجعة ولا يرسلها نيابة عنك.</p></details>
 <details><summary>سياسة الخصوصية</summary><p>نستخدم بيانات الحساب لتوفير الخدمة وإدارة الاشتراك والدعم. يوثّق الحساب قرار الموافقة التسويقية الاختيارية ويمكنك إلغاؤها من «حسابي». بيانات التلاميذ والأولياء خاصة بحسابك، ولا تباع أو تستعمل في التسويق. قد تدخل في نسخ الخدمة الاحتياطية المؤمّنة. فتح رسالة واتساب بطلبك ينقل محتواها إلى واتساب. نستخدم إحصاءات مجمّعة لتحسين الخدمة. لا ترسل بيانات أطفال أو أولياء في التعليقات. لا تُحذف بياناتك بسبب انتهاء التجربة. إذا وافقت، يُستخدم Meta لقياس زيارات صفحة الهبوط والنقر على أزرار الإعلان فقط؛ لا تتبع في لوحة الحساب. يمكنك إلغاء موافقة القياس من الصفحة نفسها. لا تدخل بيانات حقيقية في نسخة الاختبار؛ تفاصيل مسؤول المعالجة، جهة الاتصال، مدة الاحتفاظ وطلبات الوصول والتصحيح والحذف تُعتمد قبل الإطلاق.</p></details>`;
 const landing=()=>`<section class="section"><h2>الأسئلة الشائعة</h2>
 <details><summary>هل أقدر نجرّب بلا حساب؟</summary><p>نعم. الفوج الوهمي لا يحفظ أي بيانات ولا يفتح واتساب.</p></details>
 <details><summary>واش يصرا كي تخلص التجربة؟</summary><p>تبقى بياناتك محفوظة وتقدر تشوفها وتصدّرها. التعديل يرجع بعد تفعيل الاشتراك.</p></details>
 <details><summary>هل الدفعات ورسائل واتساب تتم آليًا؟</summary><p>لا. المالك يتحقق من تحويل الاشتراك، وأنت ترسل رسائل الأولياء بنفسك.</p></details>
 <section class="section"><h2>تقييمات فوجنا</h2><div id="liveReviews"><p>لا توجد تقييمات منشورة.</p></div></section>
 ${/^213[567]\d{8}$/.test(CFG.supportPhone||"")?`<a id="landing-contact" href="https://wa.me/${CFG.supportPhone}" target="_blank" rel="noopener noreferrer">استفسارات واتساب</a>`:""}
 ${legal()}</section>`;
 async function loadReviews(){
   const el=$("#liveReviews");if(!el||!CFG.serverMode)return;
   try {
     const {reviews,count,average}=await api("reviews");
     if(count&&el.isConnected)el.innerHTML=`<p>المتوسط: ${esc(average)} من 5 · ${esc(count)} تقييم</p><div class="grid">${reviews.map(r=>`<article class="card"><b>${esc(r.rating)} من 5</b><p>${esc(r.comment)}</p><small>${esc(r.displayName||"مستخدم فوجنا")}</small></article>`).join("")}</div>`;
   } catch {}
 }
 function start(){if(CFG.serverMode&&landingPath()){window.FawjnaPixel?.track("Lead");location.assign("/app?mode=register");}else viewRegister();}
 function analytics(){
   if(location.pathname!=="/"||!/^\d{5,30}$/.test(CFG.pixelId||""))return;
   let preference;try{preference=localStorage.getItem("fawjna_analytics_choice");}catch{}
   let enabled=false;
   function enable(){
     if(enabled)return;enabled=true;
     const fbq=function(){fbq.callMethod?fbq.callMethod.apply(fbq,arguments):fbq.queue.push(arguments);};
     fbq.queue=[];fbq.push=fbq;fbq.loaded=true;fbq.version="2.0";window.fbq=fbq;window._fbq=fbq;
     const js=document.createElement("script");js.async=true;js.src="https://connect.facebook.net/en_US/fbevents.js";document.head.append(js);
     fbq("set","autoConfig",false,CFG.pixelId);fbq("init",CFG.pixelId);
     fbq("track","PageView");fbq("track","ViewContent");
   }
   window.FawjnaPixel={track:e=>{if(enabled&&preference==="yes"&&["Lead","Contact"].includes(e))window.fbq("track",e);}};
   $("#landing-contact")?.addEventListener("click",()=>window.FawjnaPixel.track("Contact"));
   const el=document.createElement("section");el.className="card";
   function choice(){
     el.innerHTML=preference?`<button type="button" id="analyticsChange" class="secondary">${preference==="yes"?"إلغاء موافقة قياس الزيارات":"السماح بقياس الزيارات"}</button>`:'<p>بموافقتك، نقيس زيارات صفحة فوجنا وأزرار الإعلان عبر Meta. لا نضيف أي تتبع داخل التطبيق.</p><button type="button" id="analyticsYes">أوافق</button> <button type="button" id="analyticsNo" class="secondary">أرفض</button>';
     function set(val){preference=val;try{localStorage.setItem("fawjna_analytics_choice",val);}catch{}if(val==="yes"){if(enabled){window.fbq("consent","grant");}else enable();}else if(enabled){window.fbq("consent","revoke");}choice();}
     el.querySelector("#analyticsYes")?.addEventListener("click",()=>set("yes"));
     el.querySelector("#analyticsNo")?.addEventListener("click",()=>set("no"));
     el.querySelector("#analyticsChange")?.addEventListener("click",()=>set(preference==="yes"?"no":"yes"));
   }
   if(preference==="yes")enable();choice();$("#app").append(el);
 }
 function password(token=""){
   renderNav();
   $("#app").innerHTML=`<section class="card"><h2>${token?"عيّن كلمة سر جديدة":"استرجاع كلمة السر"}</h2><form id="recoveryForm">${token?'<label>كلمة السر الجديدة<input type="password" name="password" minlength="12" maxlength="200" autocomplete="new-password" required></label>':'<label>البريد الإلكتروني<input name="email" type="email" dir="ltr" autocomplete="email" required></label>'}<button>متابعة</button><p id="recoveryStatus" role="status"></p></form><button type="button" class="secondary" data-action="login">رجوع إلى الدخول</button></section>`;
   const form=$("#recoveryForm");
   form.onsubmit=async e=>{e.preventDefault();const fd=new FormData(form),btn=form.querySelector("button");btn.disabled=true;try{
     await api(token?"password/reset":"password/request","POST",token?{token,password:fd.get("password")}:{email:fd.get("email")});
     $("#recoveryStatus").textContent=token?"تم تحديث كلمة السر. ادخل من جديد.":"إذا كان البريد مسجّلًا، يصلك رابط استرجاع صالح لمدة 30 دقيقة.";
   }catch(err){$("#recoveryStatus").textContent=err.message;}finally{btn.disabled=false;}};
 }
 function wireSlots(){
   const add=$("#addSlot");if(!add)return;
   add.onclick=()=>{ const list=$("#weeklySlots"); if(list.children.length>=14)return notice("الحد 14 موعدًا أسبوعيًا للفوج");
     const row=document.createElement("div");row.className="control-row";
     row.innerHTML=`<label>اليوم <select>${FawjnaDaily.days.map((day,i)=>`<option value="${i}">${day}</option>`).join("")}</select></label><label>من <input type="time" required></label><label>إلى <input type="time" required></label><button class="secondary" type="button">إزالة</button>`;
     row.querySelector("button").onclick=()=>row.remove();list.append(row);
   };
 }
 function readSlots(){
   const slots=[...($("#weeklySlots")?.children||[])].map(row=>{const [start,end]=row.querySelectorAll("input");return {day:Number(row.querySelector("select").value),time:start.value,end:end.value};});
   if(slots.some(s=>!/^[0-2]\d:[0-5]\d$/.test(s.time)||s.time>=s.end))throw Error("وقت انتهاء الحصة لازم يكون بعد وقت البداية.");
   if(slots.some((x,i)=>FawjnaDaily.overlap([x],slots.slice(i+1))))throw Error("كاين موعدان متداخلان داخل نفس الفوج.");
   return slots;
 }
 function csvFirstColumn(raw){
   const lines=[];let cell="",q=false,idx=0,i=0;
   raw=raw.replace(/^\uFEFF/,"");
   while(i<=raw.length&&lines.length<151){const c=raw[i++];if(c==='"'&&(q||!cell.length&&idx===0)){if(q&&raw[i]==='"'){if(idx===0)cell+='"';i++;}else q=!q;}
    else if(!q&&(c==="\n"||c===undefined)){if(cell.trim())lines.push(cell.replace(/[\r\n]+/g," ").trim());cell="";idx=0;}
    else if(!q&&(c===","||c===";"||c==="\t"))idx++;
    else if(idx===0&&c!==undefined)cell+=c;}
   if(q)throw Error("ملف CSV غير مكتمل.");
   if(/^(name|nom|الاسم|الاسم الكامل|اسم التلميذ)$/i.test(lines[0]||""))lines.shift();
   if(lines.length>150)throw Error("قسّم الملف إلى دفعات من 150 اسمًا.");
   return lines.join("\n");
 }
 function wireImport(){
   const area=$("#bulkNames")||$("#bulkForm textarea")||document.querySelector("textarea[id*='bulk'],textarea[name='names']");if(!area)return;
   const label=document.createElement("label");label.textContent="أو افتح ملف CSV من Excel";
   const file=document.createElement("input");file.type="file";file.accept=".csv,text/csv";
   label.append(file);area.before(label);
   file.onchange=async()=>{const f=file.files[0];if(!f)return;try{if(f.size>200000)throw Error("حجم CSV أكبر من 200 كيلوبايت.");area.value=csvFirstColumn(await f.text());area.dispatchEvent(new Event("input",{bubbles:true}));notice("حمّلنا عمود الأسماء. راجع المعاينة قبل الاعتماد.");}catch(e){notice(e.message);}finally{file.value="";}};
 }
 function exportData(){
   const d=data(); const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify({version:1,exportedAt:new Date().toISOString(),data:d},null,2)],{type:"application/json"}));a.download="fawjna-workspace.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),500);
 }
 function reviewSection(){return `<details><summary>قيّم فوجنا</summary><form id="reviewForm"><label>التقييم من 5<select name="rating">${[5,4,3,2,1].map(n=>`<option>${n}</option>`).join("")}</select></label><label>تعليقك<textarea name="comment" required maxlength="500"></textarea></label><label><input type="checkbox" name="publicConsent" required> أوافق على نشر التعليق بعد المراجعة، مع اسمي الأول فقط، دون نشر اسمي الكامل.</label><span id="reviewStatus" role="status"></span><button>أرسل للمراجعة</button></form></details>`;}
 async function wireAccount(t){
  const copy=$("#copyRip");if(copy)copy.onclick=async()=>{try{await navigator.clipboard.writeText(t.paymentRIP);notice("نُسخ رقم RIP.");}catch{notice("تعذّر النسخ. انسخ الرقم الظاهر يدويًا.");}};
  const f=$("#reviewForm");if(!f)return;
  const status=$("#reviewStatus"),labels={pending:"قيد المراجعة",approved:"منشور",rejected:"لم تتم الموافقة"};
  try{const {review}=await api("review");if(review&&f.isConnected){f.rating.value=review.rating;f.comment.value=review.comment;status.textContent=labels[review.state]||"";}}catch{}
  f.onsubmit=async e=>{e.preventDefault();const fd=new FormData(f);try{await api("review","POST",{rating:Number(fd.get("rating")),comment:fd.get("comment"),publicConsent:fd.has("publicConsent")});status.textContent=labels.pending;f.publicConsent.checked=false;}catch(err){status.textContent=err.message;}};
 }
 async function owner(t){
  const box=$("#ownerQueue");if(!box)return;
  if(t.ownerCodeRequired&&!t.ownerUnlocked){
   box.innerHTML='<form id="ownerUnlock"><h3>دخول المالك</h3><label>رمز المالك<input name="code" type="password" required autocomplete="off"></label><button>فتح اللوحة</button></form>';
   $("#ownerUnlock").onsubmit=async e=>{e.preventDefault();try{await api("owner/unlock","POST",{code:new FormData(e.target).get("code")});t.ownerUnlocked=true;viewDashboard("owner");}catch(err){notice(err.message);}};return;
  }
  await ownerQueue();
  if(!box.isConnected)return;
  const panels=document.createElement("section");panels.className="grid";box.after(panels);
  try{
   const [{accounts,unreadRegistrations,nextCursor,summary},{reviews}]=await Promise.all([api("owner/accounts"),api("owner/reviews")]);
   const labels={archived:"مؤرشف",pending:"قيد التحقق",active:"مفعّل",trial:"تجربة",expired:"منتهي"};
   const escField=a=>[a.firstName,a.lastName,a.name,a.phone,a.email,a.wilaya,a.subject].filter(Boolean).map(esc).join(" · ");
   panels.innerHTML=`<section class="card"><h3>الحسابات ${unreadRegistrations?`<span class="badge unpaid">${esc(unreadRegistrations)} جديد</span>`:""}</h3><label>بحث<input id="ownerSearch" type="search"></label><button type="button" id="ownerSeen" class="secondary">علم التسجيلات كمقروءة</button><p><a href="/api/owner/accounts.xlsx">تصدير الحسابات</a> · <a href="/api/owner/accounts.xlsx?marketing=1">تصدير موافقات التسويق</a></p>
   <label>الترتيب <select id="ownerSort"><option value="date">الأحدث</option><option value="name">الاسم</option></select></label>
   <p>${esc(summary.teachers)} حساب · ${esc(summary.groups)} فوج · متوسط ${esc(summary.averageStudentsPerGroup)} تسجيلًا للفوج</p>
   <div id="ownerProfiles"></div>${nextCursor?'<button type="button" id="ownerMore">تحميل المزيد</button>':""}
   <button type="button" id="ownerBackup" class="secondary">تنزيل نسخة احتياطية</button></section>
   <section class="card"><h3>أرشفة الحسابات غير المدفوعة</h3><p>الأرشفة توقف التعديل دون حذف البيانات أو منع القراءة والتصدير. الحسابات المدفوعة أو قيد التحقق محمية.</p><form id="archiveForm"><div id="archiveCandidates"></div><label>للتأكيد، اكتب «أرشفة» <input name="word" autocomplete="off"></label><button>أرشفة المحدد</button></form><div id="archiveRestores"></div></section>
   <section class="card"><h3>التقييمات</h3>${reviews.filter(r=>r.state==="pending").length?reviews.filter(r=>r.state==="pending").map(r=>`<div><p>${esc(r.rating)} من 5 · ${esc(r.comment)}</p><button class="review-action" type="button" data-review="${esc(r.id)}" data-decision="approved">موافقة</button> <button class="review-action secondary" type="button" data-review="${esc(r.id)}" data-decision="rejected">رفض</button></div>`).join(""):"<p>لا توجد تقييمات للمراجعة.</p>"}</section>`;
   let page=nextCursor;
   const renderList=()=>{
    const needle=FawjnaDaily.norm($("#ownerSearch").value), rows=[...accounts].sort((a,b)=>$("#ownerSort").value==="date"?b.created-a.created:a.name.localeCompare(b.name,"ar"));
    const filtered=rows.filter(a=>FawjnaDaily.norm([a.name,a.lastName,a.email,a.phone,a.wilaya,a.subject].filter(Boolean).join(" ")).includes(needle));
    $("#ownerProfiles").innerHTML=filtered.length?`<ul>${filtered.map(a=>`<li class="owner-row">${escField(a)} · ${esc(labels[a.state])} · ${esc(new Date(a.created).toLocaleDateString("ar-DZ"))}</li>`).join("")}</ul>`:page?"<p>لا نتائج في الحسابات المحمّلة. حمّل المزيد للبحث فيها.</p>":"<p>لا نتائج.</p>";
    $("#archiveCandidates").innerHTML=rows.filter(a=>a.archiveEligible).map(a=>`<label><input type="checkbox" name="account" value="${esc(a.id)}"> ${escField(a)} ${/^\+213[567]\d{8}$/.test(a.phone||"")?`<a href="https://wa.me/${a.phone.slice(1)}?text=${encodeURIComponent("السلام عليكم، انتهت تجربة حسابكم في فوجنا. تبقى بياناتكم محفوظة ويمكنكم الاطلاع عليها وتصديرها.")}" target="_blank" rel="noopener noreferrer">فتح مسودة تذكير واتساب</a>`:""}</label>`).join("")||"<p>لا حسابات مؤهلة للأرشفة.</p>";
    $("#archiveRestores").innerHTML=rows.filter(a=>a.archived).map(a=>`<p>${escField(a)} <button type="button" data-restore="${esc(a.id)}" class="secondary">إلغاء الأرشفة</button></p>`).join("");
    panels.querySelectorAll("button[data-restore]").forEach(b=>b.onclick=async()=>{try{await api("owner/unarchive","POST",{ids:[b.dataset.restore]});viewDashboard("owner");}catch(err){notice(err.message);}});
   };
   $("#ownerSearch").oninput=renderList;$("#ownerSort").onchange=renderList;renderList();
   if($("#ownerMore"))$("#ownerMore").onclick=async e=>{const b=e.currentTarget;b.disabled=true;try{const extra=await api("owner/accounts?cursor="+encodeURIComponent(page));accounts.push(...extra.accounts);page=extra.nextCursor;b.hidden=!page;renderList();}catch(err){notice(err.message);}finally{b.disabled=false;}};
   $("#archiveForm").onsubmit=async e=>{e.preventDefault();const d=new FormData(e.target);try{await api("owner/archive","POST",{ids:d.getAll("account"),confirm:d.get("word").trim()});viewDashboard("owner");}catch(err){notice(err.message);}};
   $("#ownerBackup").onclick=async e=>{const b=e.currentTarget;b.disabled=true;try{const res=await fetch("/api/owner/backup",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}",cache:"no-store"});if(!res.ok)throw Error((await res.json()).error);const u=URL.createObjectURL(await res.blob());const a=document.createElement("a");a.href=u;a.download="fawjna-owner-backup.json";a.click();setTimeout(()=>URL.revokeObjectURL(u),500);}catch(err){notice(err.message);}finally{b.disabled=false;}};
   $("#ownerSeen").onclick=async()=>{try{await api("owner/registrations/seen","POST",{});viewDashboard("owner");}catch(err){notice(err.message);}};
   panels.querySelectorAll(".review-action").forEach(b=>b.onclick=async()=>{b.disabled=true;try{await api("owner/reviews","POST",{id:b.dataset.review,decision:b.dataset.decision});viewDashboard("owner");}catch(err){notice(err.message);b.disabled=false;}});
  }catch(err){panels.textContent=err.message;}
 }
 return {legal,landing,loadReviews,start,wireSlots,readSlots,wireImport,exportData,reviewSection,wireAccount,owner,password,analytics};
})();
