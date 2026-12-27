import os
from datetime import datetime
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright,expect
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv("CHROMIUM_EXEC"),args=["--no-sandbox"])
 page=b.new_page(viewport={"width":360,"height":800})
 errors=[]
 page.on("pageerror",lambda e:errors.append(str(e)))
 page.goto(os.getenv("QA_ORIGIN","http://127.0.0.1:8907"))
 page.get_by_role("button",name="جرّب بفوج وهمي").first.click()
 page.get_by_role("button",name="الأفواج",exact=True).click()
 page.locator("#gf [name=name]").fill("فوج موعدان")
 page.locator("#gf [name=fee]").fill("500")
 day=str((datetime.now(ZoneInfo("Africa/Algiers")).weekday()+1)%7)
 for i,(start,end) in enumerate([("08:00","09:00"),("13:00","14:00")]):
  page.locator("#addSlot").click()
  row=page.locator("#weeklySlots>div").nth(i)
  row.locator("select").select_option(day)
  row.locator("input").nth(0).fill(start)
  row.locator("input").nth(1).fill(end)
 page.get_by_role("button",name="إضافة الفوج",exact=True).click()
 page.get_by_role("button",name="التلاميذ",exact=True).click()
 page.locator("#sf [name=name]").fill("اسم وهمي")
 page.locator("#sf [name=groupId]").select_option(label="فوج موعدان")
 page.get_by_role("button",name="إضافة التلميذ",exact=True).click()
 page.get_by_role("button",name="الغياب",exact=True).click()
 page.locator("#attGroup").select_option(label="فوج موعدان")
 expect(page.locator("#attTime option")).to_have_count(2)
 page.locator("#attTime").select_option("08:00")
 page.locator("#attRows select").first.select_option("present")
 page.locator("#attSave").click()
 page.locator("#attTime").select_option("13:00")
 expect(page.locator("#attRows select").first).to_have_value("unset")
 page.locator("#attRows select").first.select_option("absent")
 page.locator("#attSave").click()
 page.locator("#attTime").select_option("08:00")
 expect(page.locator("#attRows select").first).to_have_value("present")
 page.locator("#attTime").select_option("13:00")
 expect(page.locator("#attRows select").first).to_have_value("absent")
 page.get_by_role("button",name="دفتر الشهر",exact=True).click()
 expect(page.get_by_text("الصافي التقريبي",exact=False)).to_be_visible()
 assert not errors,errors
 assert page.evaluate("localStorage.length")==0
 print("PASS browser 360w: two independently editable same-day slots, forecast/finance screen visible, no JS errors or localStorage demo writes.")
