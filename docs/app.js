import { buildPreviewSearch, highlightPattern } from "./search-core.mjs";

const SITE_ROOT = new URL("./", import.meta.url);
const QUICK_LIMIT = 8;
const PAGE_SIZE = 30;
const LABELS = { report: "周报", article: "周报", post: "精品文章", contributor: "贡献者" };
const input = document.querySelector("#app-search-input");
const form = input?.form;
const panel = document.querySelector("#app-search-panel");
const status = document.querySelector("#app-search-status");
const more = document.querySelector("#app-search-more");

let previewPromise;

function loadPreview() {
    previewPromise ??= fetch(new URL("data/search-preview.json", SITE_ROOT))
        .then((response) => {
            if (!response.ok) throw new Error(`Search preview: ${response.status}`);
            return response.json();
        })
        .then(buildPreviewSearch)
        .catch((error) => {
            previewPromise = undefined;
            throw error;
        });
    return previewPromise;
}

function requestFullSearch(query) {
    return new Promise((resolve) => {
        let worker;
        function finish(result) {
            worker?.terminate();
            resolve(result);
        }
        try {
            worker = new Worker(new URL("search-worker.js", SITE_ROOT), { type: "module" });
            worker.onmessage = ({ data }) => finish(data);
            worker.onerror = worker.onmessageerror = () => finish(null);
            worker.postMessage(query);
        } catch {
            finish(null);
        }
    });
}

function resultLink(result, query) {
    const link = makeElement("a", "app-search__result");
    link.href = new URL(result.href, SITE_ROOT);
    const title = makeElement("span", "app-search__result-title");
    const issue = result.issue && `第 ${result.issue} 期`;
    appendHighlight(title, result.type === "report" ? issue : result.title, query, result.matchedTerms);
    const meta = makeElement("span", "app-search__result-meta");
    meta.append(makeElement("span", "app-search__kind", result.type === "article" ? issue : LABELS[result.type]));
    if (result.date) {
        const date = makeElement("time", "", result.date);
        date.dateTime = result.date;
        meta.append(date);
    }
    if (result.section) meta.append(makeElement("span", "", result.section));
    link.append(title, meta);
    return link;
}

function addDetails(row, result, query) {
    if (result.snippet) {
        const snippet = makeElement("span", "app-search__result-snippet");
        appendHighlight(snippet, result.snippet, query, result.matchedTerms);
        row.firstElementChild.append(snippet);
    }
    if (result.sources?.length) {
        const links = makeElement("div", "app-search__sources");
        for (const source of result.sources) {
            if (!/^https?:\/\//i.test(source.href)) continue;
            const name = result.sources.length === 1 ? "阅读原文" : source.title;
            const link = makeElement("a", "", name + " ↗");
            link.href = source.href;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.setAttribute("aria-label", name + " · " + result.title + "（新窗口）");
            links.append(link);
        }
        row.append(links);
    }
}

function makeElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    return element;
}

function appendHighlight(element, text, query, terms) {
    const pattern = highlightPattern(query, terms, "giu");
    let offset = 0;
    if (pattern) {
        for (const match of text.matchAll(pattern)) {
            element.append(text.slice(offset, match.index), makeElement("mark", "", match[0]));
            offset = match.index + match[0].length;
        }
    }
    element.append(text.slice(offset));
}

function cleanQuery(value) {
    return Array.from((value ?? "").trim()).slice(0, 120).join("");
}

function installQuickSearch() {
    let revision = 0;
    let timer;
    let options = [];
    let active = -1;
    let composing = false;
    let composingEnter = false;
    const count = makeElement("span", "app-search__count");
    const all = makeElement("a", "app-search__all", "搜索全文 →");
    more.replaceChildren(count, all);

    function showMore(message, query) {
        status.textContent = message;
        count.textContent = message;
        const resultsUrl = new URL("search/", SITE_ROOT);
        resultsUrl.searchParams.set("q", query);
        all.href = resultsUrl;
        more.hidden = false;
    }

    function setActive(index, scroll = true) {
        active = index;
        for (const [position, option] of options.entries()) {
            const selected = position === index;
            option.classList.toggle("is-active", selected);
            option.setAttribute("aria-selected", String(selected));
        }
        const option = options[active];
        if (option) {
            input.setAttribute("aria-activedescendant", option.id);
            if (scroll) option.scrollIntoView({ block: "nearest" });
        } else {
            input.removeAttribute("aria-activedescendant");
        }
    }

    function renderOptions(results, query) {
        const selected = options[active]?.href;
        options = results.map((result, index) => {
            const option = resultLink(result, query);
            option.id = `app-search-option-${index}`;
            option.tabIndex = -1;
            option.setAttribute("role", "option");
            return option;
        });
        panel.replaceChildren(...options);
        panel.hidden = !options.length;
        input.setAttribute("aria-expanded", String(options.length > 0));
        setActive(options.findIndex((option) => option.href === selected), false);
    }

    function dismiss() {
        revision++;
        clearTimeout(timer);
        renderOptions([], "");
        more.hidden = true;
        status.textContent = "";
    }

    function schedule() {
        dismiss();
        const query = cleanQuery(input.value);
        if (!query || composing || document.activeElement !== input) return;
        const current = revision;
        showMore("正在搜索…", query);
        timer = setTimeout(async () => {
            const run = await loadPreview().catch(() => null);
            if (current !== revision) return;
            if (!run) {
                showMore("标题加载失败", query);
                return;
            }
            const result = run(query, QUICK_LIMIT);
            renderOptions(result.results, query);
            showMore(result.total ? `标题匹配 ${result.total} 条` : "没有匹配的标题", query);
        }, 120);
    }

    input.addEventListener("focus", schedule);
    input.addEventListener("input", (event) => {
        if (!event.isComposing && !composing) schedule();
    });
    input.addEventListener("compositionstart", () => {
        composing = true;
        dismiss();
    });
    input.addEventListener("compositionend", () => {
        composing = false;
        schedule();
    });
    input.addEventListener("keydown", (event) => {
        if (composing || event.isComposing || event.keyCode === 229) {
            if (event.key === "Enter") {
                composingEnter = true;
                setTimeout(() => { composingEnter = false; }, 0);
            }
            return;
        }
        if (event.key === "Escape" && !more.hidden) {
            event.preventDefault();
            dismiss();
        } else if (options.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            event.preventDefault();
            const next = event.key === "ArrowDown" ? active + 1 : active < 0 ? options.length - 1 : active - 1;
            setActive((next + options.length) % options.length);
        } else if (event.key === "Enter" && options[active]) {
            event.preventDefault();
            const href = options[active].href;
            dismiss();
            window.location.assign(href);
        }
    });
    form.addEventListener("submit", (event) => {
        const query = cleanQuery(input.value);
        if (composing || composingEnter || !query) {
            event.preventDefault();
            return;
        }
        input.value = query;
        dismiss();
    });
    form.addEventListener("focusout", (event) => {
        if (!form.contains(event.relatedTarget)) dismiss();
    });
    document.addEventListener("pointerdown", (event) => {
        if (!form.contains(event.target) && !more.hidden) dismiss();
    });
    for (const container of [panel, more]) {
        container.addEventListener("mousedown", (event) => {
            // Keep focus on the combobox until a pointer selection is activated.
            if (event.button === 0 && event.target.closest("a[href]")) event.preventDefault();
        });
        container.addEventListener("click", (event) => {
            const link = event.target.closest("a[href]");
            if (!link || event.defaultPrevented) return;
            if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
                setTimeout(dismiss, 0);
                return;
            }
            event.preventDefault();
            const href = link.href;
            dismiss();
            window.location.assign(href);
        });
    }
    window.addEventListener("pagehide", dismiss);
    document.addEventListener("keydown", (event) => {
        if (event.key !== "/" || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
        if (event.target.closest?.("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return;
        event.preventDefault();
        input.focus();
        input.select();
    });
}

async function showSearchPage() {
    const list = document.querySelector("#app-search-results");
    const message = document.querySelector("#app-search-results-status");
    if (!list || !message) return;
    const query = cleanQuery(new URLSearchParams(window.location.search).get("q"));
    if (!query) {
        message.textContent = "输入期号、关键词或技术标识符开始搜索。";
        return;
    }
    if (input) input.value = query;

    const moreButton = document.querySelector("#app-search-next");
    const saved = history.state?.weeklySearch;
    const restore = saved?.query === query && Number.isFinite(saved.scrollY);
    let limit = restore ? saved.limit : PAGE_SIZE;
    let matches = [];
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    window.addEventListener("pagehide", () => {
        const weeklySearch = { query, limit, scrollY: window.scrollY };
        history.replaceState({ ...history.state, weeklySearch }, "");
    });
    window.addEventListener("pageshow", (event) => {
        if (event.persisted) window.scrollTo(0, history.state?.weeklySearch?.scrollY || 0);
    });

    function renderMore() {
        for (const result of matches.slice(list.childElementCount, limit)) {
            const row = document.createElement("li");
            row.dataset.id = result.id;
            row.dataset.type = result.type;
            row.append(resultLink(result, query));
            addDetails(row, result, query);
            list.append(row);
        }
        const remaining = matches.length - list.childElementCount;
        moreButton.hidden = remaining <= 0;
        moreButton.textContent = `加载更多（剩余 ${remaining} 条）`;
    }

    moreButton.addEventListener("click", () => {
        const first = list.childElementCount;
        limit += PAGE_SIZE;
        renderMore();
        list.children[first]?.firstElementChild.focus({ preventScroll: true });
    });

    function update(data, mode) {
        list.setAttribute("aria-busy", String(mode === "loading"));
        matches = data?.results || [];
        const count = matches.length;
        let text = count ? `找到 ${count} 条结果` : "没有找到匹配结果";
        if (matches[0]?.matchedTerms) text = `找到 ${count} 个相近标题`;
        if (mode === "loading") text = `标题匹配 ${count} 条，正在搜索正文…`;
        if (mode === "partial") text = `全文搜索暂不可用，标题匹配 ${count} 条`;
        if (!data) text = "搜索加载失败，请稍后重试。";
        message.textContent = `“${query}”：${text}`;

        // Enrich title hits in place so links keep focus while the Worker
        // finishes. A deployment between requests may have changed the data.
        const rows = Array.from(list.children);
        if (rows.some((row, i) => row.dataset.id !== matches[i]?.id)) {
            list.replaceChildren();
        } else if (mode === "full") {
            rows.forEach((row, i) => addDetails(row, matches[i], query));
        }
        renderMore();
        if (mode !== "loading" && restore) window.scrollTo(0, saved.scrollY);
    }

    message.textContent = "正在搜索…";
    let finished = false;
    const preview = loadPreview().then((run) => {
        if (finished) return null;
        const result = run(query);
        update(result, "loading");
        return result;
    }).catch(() => null);
    const full = await requestFullSearch(query);
    if (full) {
        finished = true;
        update(full, "full");
    } else {
        update(await preview, "partial");
    }
}

if (form && panel && status && more) installQuickSearch();
showSearchPage();
