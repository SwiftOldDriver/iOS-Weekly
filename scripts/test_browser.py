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

    def test_archive_and_issue_navigation(self):
        page = self.open_page("reports/")
        page.locator('[href="#year-2020"]').click()
        issue = page.locator("#issue-118")
        issue.evaluate("el => el.scrollIntoView({block: 'center'})")
        before = page.evaluate("scrollY")
        issue.click()
        page.wait_for_url("**/reports/118/")
        page.go_back()
        page.wait_for_function("y => Math.abs(scrollY - y) < 3", arg=before)
        page.locator(".app-brand").click()
        page.goto(self.base + "reports/385/")
        page.locator(".app-detail__back").click()
        page.wait_for_url("**/reports/#issue-385")
        page.wait_for_function("document.querySelector('#issue-385').getBoundingClientRect().top < innerHeight")
        self.assertEqual(page.locator(".app-year-nav [aria-current]").inner_text(), "2026")
        number = page.locator("#app-issue-number")
        number.fill("999999")
        number.press("Enter")
        self.assertFalse(number.evaluate("el => el.validity.valid"))
        number.fill("17")
        number.press("Enter")
        page.wait_for_url("**/reports/17/")
        page.locator(".app-detail__back").click()
        page.wait_for_selector("#issue-17:target")
        self.assertTrue(page.locator("#year-2018").evaluate("el => el.open"))

    def test_static_reading_and_toc(self):
        page = self.open_page(java_script_enabled=False)
        page.locator(".app-hero__issue .app-topics a").first.click()
        page.wait_for_selector("#nice h3:target")
        page.goto(self.base + "reports/385/")
        self.assertLess(page.locator("#nice h3").first.bounding_box()["y"], 500)
        page.locator(".app-toc summary").click()
        page.locator(".app-toc a", has_text="OCRTool").click()
        self.assertIn("OCRTool", page.locator("h3:target").inner_text())
        page.locator(".app-contribution summary").click()
        self.assertTrue(page.locator(".app-contribution a").first.is_visible())

    def test_widths_and_long_query(self):
        page = self.open_page()
        for path in ["", "reports/", "reports/385/", "posts/", "contributors/", "search/?q=" + "A" * 120]:
            page.goto(self.base + path)
            if path.startswith("search/"):
                page.locator("#app-search-results-status", has_text="AAAA").wait_for()
            for theme in ["light", "dark"]:
                page.emulate_media(color_scheme=theme)
                for width in [320, 375, 390, 640, 641, 667, 700, 701, 768, 1024, 1440]:
                    page.set_viewport_size({"width": width, "height": 844})
                    self.assertEqual(page.evaluate("document.documentElement.scrollWidth - innerWidth"), 0,
                                     (path, theme, width))

    def test_search_fallback(self):
        page = self.open_page()
        page.context.route("**/data/search-corpus.json", lambda route: route.abort())
        page.goto(self.base + "search/?q=SwiftUI")
        page.locator("#app-search-results-status", has_text="暂不可用").wait_for()
        self.assertEqual(page.locator("#app-search-results li").count(), 30)
        self.assertTrue(page.locator("#app-search-next").is_visible())

    def test_responsive_images(self):
        page = self.open_page("reports/385/", device_scale_factor=3)
        self.assertTrue(page.locator(".app-brand img").evaluate("img => img.currentSrc.endsWith('logo-96.webp')"))
        self.assertTrue(page.locator(".app-detail__cover img").evaluate(
            "img => img.currentSrc.endsWith('385.png-320.webp')"))
        qr = page.locator(".article-qr img")
        qr.scroll_into_view_if_needed()
        page.wait_for_function("document.querySelector('.article-qr img').naturalWidth > 0")
        qr.evaluate("img => img.decode()")
        self.assertLessEqual(qr.bounding_box()["width"], 224)
        self.assertTrue(qr.evaluate("img => img.currentSrc.endsWith('wechat-448.webp')"))


if __name__ == "__main__":
    unittest.main()
