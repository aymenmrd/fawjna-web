import os
from playwright.sync_api import sync_playwright,expect
base=os.getenv("QA_ORIGIN","http://127.0.0.1:8911")
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv("CHROMIUM_EXEC"),args=["--no-sandbox"])
 for width in (360,390):
  ctx=b.new_context(viewport={"width":width,"height":850}); page=ctx.new_page(); writes=[]; errors=[]
  page.on("request",lambda r:writes.append(r.url) if "/api/" in r.url and r.method!="GET" else None)
  page.on("pageerror",lambda e:errors.append(str(e)))
  page.goto(base)
  expect(page.locator(".offer-note")).to_contain_text("للقراءة والتصدير")
  assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
  page.get_by_role("button",name="جرّب بفوج وهمي",exact=True).click()
  expect(page.locator(".demo-label")).to_be_visible()
  expect(page.locator(".stat").filter(has_text="المتبقي من الشهر")).to_contain_text("5")
  page.locator("#demoPracticePay").click()
  expect(page.locator(".demo-quick [role=status]")).to_contain_text("4")
  expect(page.locator("#demoPracticePay")).to_be_disabled()
  assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
  assert page.evaluate("localStorage.length")==0
  assert not writes and not errors,(writes,errors)
  page.goto(base+"/app?mode=register")
  for selector in ("input[name=email]","input[name=phone]"):
   assert page.locator(selector).evaluate("e=>getComputedStyle(e).direction")== "ltr"
   assert page.locator(selector).evaluate("e=>e.offsetHeight")>=44
  ctx.close()
 print("PASS review: 360/390px RTL, clear offer, LTR fields, complete sample payment, no writes")
