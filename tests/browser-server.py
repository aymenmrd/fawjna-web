import os
from playwright.sync_api import sync_playwright,expect
url=os.environ.get("QA_ORIGIN","http://127.0.0.1:8763")
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.getenv("CHROMIUM_EXEC"),args=["--no-sandbox"])
 errors=[]
 def page_for(width):
  c=browser.new_context(viewport={"width":width,"height":900})
  page=c.new_page();page.on("pageerror",lambda e:errors.append(str(e)));page.goto(url);return page
 a=page_for(360)
 a.locator("#landing-start").click()
 for field,val in {"firstName":"أستاذ","lastName":"تجريبي","phone":"0550123400","email":"qa-a@example.invalid","password":"synthetic-qa-a-safe"}.items():
  a.locator(f"[name={field}]").fill(val)
 a.locator("[name=consent]").check()
 a.get_by_role("button",name="ابدأ التجربة المجانية").click()
 expect(a.get_by_role("heading",name="اليوم",exact=True)).to_be_visible()
 a.get_by_role("button",name="الأفواج",exact=True).click()
 a.locator("#gf [name=name]").fill("رياضيات تجريبية")
 a.locator("#gf [name=fee]").fill("2000")
 a.locator("#groupCapacity").fill("1")
 with a.expect_response(lambda r:r.url.endswith("/api/workspace") and r.request.method=="PUT") as w:
  a.get_by_role("button",name="إضافة الفوج").click()
 assert w.value.ok
 a.get_by_role("button",name="التلاميذ",exact=True).click()
 for name in ["أمين وهمي","ليلى وهمية"]:
  a.locator("#sf [name=name]").fill(name)
  with a.expect_response(lambda r:r.url.endswith("/api/workspace") and r.request.method=="PUT") as w:
   a.get_by_role("button",name="إضافة التلميذ").click()
  assert w.value.ok
 expect(a.locator(".srow").nth(1)).to_contain_text("في الانتظار")
 a.get_by_role("button",name="الغياب",exact=True).click()
 expect(a.locator("#attRows select")).to_have_count(1)
 a.locator("#attRows select").select_option("present")
 with a.expect_response(lambda r:r.url.endswith("/api/workspace") and r.request.method=="PUT") as w:
  a.get_by_role("button",name="حفظ نداء الحصة").click()
 assert w.value.ok
 a.get_by_role("button",name="دفتر الشهر",exact=True).click()
 expect(a.get_by_role("heading",name="دفتر التحصيل",exact=False)).to_be_visible()
 a.locator("#expenseName").fill("كراء تجريبي")
 a.locator("#expenseAmount").fill("250")
 with a.expect_response(lambda r:r.url.endswith("/api/workspace") and r.request.method=="PUT") as w:
  a.get_by_role("button",name="حفظ المصروف").click()
 assert w.value.ok
 b=page_for(1280)
 b.get_by_role("button",name="دخول",exact=True).click()
 b.locator("[name=email]").fill("qa-a@example.invalid")
 b.locator("[name=password]").fill("synthetic-qa-a-safe")
 b.locator("#f button[type=submit]").click()
 b.get_by_role("button",name="الأفواج",exact=True).click()
 expect(b.get_by_role("heading",name="رياضيات تجريبية")).to_be_visible()
 b.get_by_role("button",name="الغياب",exact=True).click()
 expect(b.locator("#attRows select")).to_have_value("present")
 b.get_by_role("button",name="دفتر الشهر",exact=True).click()
 expect(b.locator(".stat").filter(has_text="مصاريف هذا الشهر")).to_contain_text("250")
 assert not errors,errors
 print("PASS browser server: Android-size signup, group, waitlist, attendance, expense, cross-device login and sync")
 browser.close()
