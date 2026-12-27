import os
import subprocess
from playwright.sync_api import sync_playwright,expect
url=os.environ["FAWJNA_ORIGIN"]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv("CHROMIUM_EXEC"),args=["--no-sandbox"])
 def sign(email):
  ctx=b.new_context()
  res=ctx.request.post(url+"/api/signup",headers={"Origin":url},data={"email":email,"name":"اختبار","lastName":"وهمي","phone":"0550123405","password":"synthetic-browser-owner","consent":True})
  assert res.ok,res.text()
  return ctx
 teacher=sign("teacher-owner-ui@example.invalid")
 owner=sign("owner-ui@example.invalid")
 ref="QA-BROWSER-10004"
 res=teacher.request.post(url+"/api/proof",headers={"Origin":url},data={"reference":ref,"plan":"month"})
 assert res.ok,res.text()
 subprocess.run(["node","server/app.cjs","billing-grant","owner-ui@example.invalid"],check=True)
 t=teacher.new_page();t.goto(url+"/app")
 expect(t.get_by_role("heading",name="اليوم",exact=True)).to_be_visible()
 expect(t.get_by_role("button",name="لوحة المالك")).to_have_count(0)
 page=owner.new_page();page.goto(url+"/app")
 page.get_by_role("button",name="لوحة المالك").click()
 panel=page.locator(".owner-proof").filter(has_text=ref)
 expect(panel).to_be_visible();panel.locator("[name=reason]").fill("تحويل اختبار مطابق")
 page.on("dialog",lambda dialog:dialog.accept())
 panel.get_by_role("button",name="قبول وتفعيل").click()
 expect(page.get_by_text("لا توجد طلبات معلّقة.")).to_be_visible()
 t.reload();t.get_by_role("button",name="حسابي").click()
 expect(t.get_by_text("تم قبول آخر تحويل")).to_be_visible()
 print("PASS browser owner: no teacher access, authorized approval, teacher sees status")
 b.close()
