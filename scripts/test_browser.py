"""Browser regression tests against the generated GitHub Pages project path."""
import os
from pathlib import Path
import subprocess
import unittest

from playwright.sync_api import sync_playwright


class WeeklyBrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        server = subprocess.Popen(
            ["node", "scripts/serve.js"], cwd=Path(__file__).resolve().parents[1],
            env={**os.environ, "SITE_PREFIX": "/iOS-Weekly/", "PORT": "0"},
            stdout=subprocess.PIPE, text=True,
        )
        cls.addClassCleanup(server.wait)
        cls.addClassCleanup(server.terminate)
        cls.base = server.stdout.readline().strip().split()[-1]
        server.stdout.close()
        playwright = sync_playwright().start()
        cls.addClassCleanup(playwright.stop)
        cls.browser = playwright.chromium.launch()
        cls.addClassCleanup(cls.browser.close)

    def open_page(self, path="", width=390, **options):
        page = self.browser.new_page(
            viewport={"width": width, "height": 844}, locale="zh-CN",
            is_mobile=width <= 640, has_touch=width <= 640, **options,
        )
        self.addCleanup(page.close)
        page.set_default_timeout(8000)
        page.context.route("**/*", lambda r: r.continue_() if r.request.url.startswith(self.base) else r.abort())
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        self.addCleanup(self.assertEqual, errors, [])
        page.goto(self.base + path)
        return page

    def test_suggestions_and_original_link(self):
        page = self.open_page()
        requests = []
        page.context.on("request", lambda r: requests.append(r.url))
        page.keyboard.press("/")
        search = page.locator("#app-search-input")
        search.fill("SwiftUI")
        options = page.locator("[role=option]")
        options.first.wait_for()
        self.assertEqual(options.count(), 8)
        page.keyboard.press("ArrowDown")
        self.assertEqual(search.get_attribute("aria-activedescendant"), "app-search-option-0")
        self.assertTrue(any("search-preview.json" in url for url in requests))
        self.assertFalse(any("search-worker" in url or "corpus" in url or "minisearch" in url for url in requests))
        page.keyboard.press("Escape")
        search.fill("OCRTool")
        options.first.wait_for()
        page.keyboard.press("Enter")
        page.wait_for_url("**/search/?q=OCRTool")
        original = page.locator(".app-search__sources a").first
        original.wait_for()
        self.assertEqual(original.get_attribute("href"), "https://appcoda.com/ocrtool")
        self.assertEqual(original.get_attribute("target"), "_blank")
        page.locator("#app-search-results .app-search__result").first.click()
        page.wait_for_url("**/reports/385/#section-on-device-text-recognition-with-ocrtool-in-ios-27")
        heading = page.locator("h3:target")
        self.assertIn("OCRTool", heading.inner_text())
        self.assertTrue(0 <= heading.bounding_box()["y"] < 90)

    def test_pagination_and_back(self):
        page = self.open_page("search/?q=SwiftUI")
        page.locator("#app-search-results-status", has_text="找到").wait_for()
        rows = page.locator("#app-search-results li")
        self.assertEqual(rows.count(), 30)
        page.get_by_role("button", name="加载更多").click()
        self.assertEqual(rows.count(), 60)
        link = rows.nth(43).locator(".app-search__result")
        link.evaluate("el => el.scrollIntoView({block: 'center'})")
        before = page.evaluate("scrollY")
        link.click()
        page.wait_for_selector("#nice")
        page.go_back()
        page.locator("#app-search-results-status", has_text="找到").wait_for()
        self.assertEqual(rows.count(), 60)
        self.assertAlmostEqual(page.evaluate("scrollY"), before, delta=2)

    def test_search_fallback(self):
        page = self.open_page()
        page.context.route("**/data/search-corpus.json", lambda route: route.abort())
        page.goto(self.base + "search/?q=SwiftUI")
        page.locator("#app-search-results-status", has_text="暂不可用").wait_for()
        self.assertEqual(page.locator("#app-search-results li").count(), 30)
        self.assertTrue(page.locator("#app-search-next").is_visible())


if __name__ == "__main__":
    unittest.main()
