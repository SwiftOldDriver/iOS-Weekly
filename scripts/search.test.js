import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import MiniSearch from "minisearch";
import { buildFullSearch, buildPreviewSearch, highlightPattern } from "../docs/search-core.mjs";
import { tokenizeCJK } from "../docs/vendor/tokenize.mjs";

test("mixed-language queries keep technical words intact", async () => {
    assert.deepEqual(tokenizeCJK("SwiftUI性能"), tokenizeCJK("SwiftUI 性能"));
    const items = [
        { id: "c", title: "C 指针", headings: "指针性能", body: "C 的指针", href: "posts/c/" },
        { id: "cpp", title: "C++17", headings: "移动语义", body: "C++ 的用法", href: "posts/cpp/" },
    ];
    const full = await buildFullSearch(items, MiniSearch);
    const preview = buildPreviewSearch(items);
    assert.deepEqual(full("C++").results.map(({ id }) => id), ["cpp"]);
    assert.deepEqual(preview("C++").results.map(({ id }) => id), ["cpp"]);
    assert.equal("<script>C++</script>".match(highlightPattern("C++"))[0], "C++");
});

test("the generated corpus returns all results and matches inline code", async () => {
    const url = new URL("../_site/data/search-corpus.json", import.meta.url);
    const items = JSON.parse(await readFile(url, "utf8"));
    const full = await buildFullSearch(items, MiniSearch);
    const swiftUI = full("SwiftUI");
    assert.ok(swiftUI.total > 30, "the corpus should exercise the old silent limit");
    assert.equal(swiftUI.results.length, swiftUI.total);
    assert.equal(full("SwiftUI", 8).results.length, 8);

    const mixed = full("SwiftUI性能");
    assert.ok(mixed.total > 0);
    assert.deepEqual(mixed, full("SwiftUI 性能"));
    assert.ok(mixed.results[0].date >= "2019-06-01", "ranking should not start before SwiftUI existed");

    const identifier = "ExpressibleByStringInterpolation";
    const result = full(identifier).results.find(({ type }) => type === "post");
    assert.ok(result?.snippet.includes(identifier), "show the inline-code match in its real context");
});

test("each recommendation is searchable separately and precedes body matches", async () => {
    const load = async (kind) => JSON.parse(await readFile(new URL(`../_site/data/search-${kind}.json`, import.meta.url)));
    const preview = buildPreviewSearch(await load("preview"));
    const full = buildFullSearch(await load("corpus"), MiniSearch);
    const titles = preview("SwiftUI").results;
    const current = titles.filter((result) => result.issue === 385);
    assert.equal(current.length, 2);
    assert.notEqual(current[0].href, current[1].href);
    assert.ok(current.every((result) => result.title.includes("SwiftUI")));
    assert.deepEqual(full("SwiftUI").results.slice(0, titles.length).map((r) => r.id), titles.map((r) => r.id));
    assert.ok(preview("SwiftUI 性能").results.every((r) => /swiftui/i.test(r.title) && r.title.includes("性能")));
    assert.equal(full("SwiftUI OCRTool").results.some((r) => r.issue === 385), false);
    const ocr = full("OCRTool").results.find((result) => result.issue === 385);
    assert.equal(ocr.href, "reports/385/#section-on-device-text-recognition-with-ocrtool-in-ios-27");
    assert.equal(ocr.sources[0].href, "https://appcoda.com/ocrtool");
    assert.match(ocr.snippet, /照片文字/);
    assert.doesNotMatch(ocr.snippet, /Long-Running Agents|Stop paying tokens/);
    assert.ok(preview("Codability").results.some((r) => r.issue === 377 && r.title === "Codability"));
    assert.ok(preview("SwiftUI 多设备兼容").results.some((r) => r.issue === 72));
    assert.equal(preview("zhangferry").results[0].type, "contributor");
    assert.ok(preview("Swift 5 Release Notes").results.some((r) => r.type === "post"));
});

test("every published issue can be found directly, including short and padded numbers", async () => {
    const pages = JSON.parse(await readFile(new URL("../_site/data/search-preview.json", import.meta.url)));
    const preview = buildPreviewSearch(pages);
    for (const { issue, href } of pages.filter((page) => page.type === "report")) {
        for (const q of [String(issue), "#" + issue, "第" + issue + "期", "第 " + issue + " 期"]) {
            assert.equal(preview(q, 1).results[0]?.href, href, q);
        }
    }
    assert.equal(preview("#017").results[0].href, "reports/17/");
    assert.equal(preview("#9999999").total, 0);
});
