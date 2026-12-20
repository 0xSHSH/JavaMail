"""Run against a local server connected to a disposable database."""
import os
import secrets
from playwright.sync_api import sync_playwright, expect

tag = secrets.token_hex(4)


def register(browser, name, width):
    page = browser.new_page(viewport={"width": width, "height": 850})
    page.set_default_timeout(8000)
    page.goto("http://127.0.0.1:3000/")
    page.click("[data-do=swap]")
    page.fill("#access [name=name]", name)
    page.fill("#access [name=email]", f"{name}{tag}@example.org")
    page.fill("#access [name=password]", secrets.token_hex(12))
    page.click("#access button")
    page.wait_for_selector(".shell")
    return page


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME"))
    alice = register(browser, "alice", 1280)
    bob = register(browser, "bob", 390)
    alice.locator("[data-do=compose]").first.click()
    alice.fill("#write [name=to]", f"bob{tag}@example.org")
    alice.fill("#write [name=subject]", "Meeting")
    alice.fill("#write textarea", "Tomorrow at noon?")
    alice.click("#write [value=send]")
    expect(alice).to_have_title("Sent · JavaMail")
    bob.click("[data-do=refresh]")
    bob.locator(".preview").filter(has_text="Meeting").click()
    expect(bob.locator("dialog")).to_contain_text("Tomorrow at noon?")
    bob.click("[data-do=reply]")
    expect(bob.locator("#write [name=to]")).to_have_value(f"alice{tag}@example.org")
    bob.fill("#write textarea", "See you then")
    bob.click("#write [value=send]")
    expect(bob).to_have_title("Sent · JavaMail")
    alice.click("[data-do=go-inbox]")
    expect(alice.locator(".preview")).to_contain_text("See you then")
    browser.close()
