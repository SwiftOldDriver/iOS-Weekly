import { searchWords, tokenizeCJK } from "./vendor/tokenize.mjs";
import { entryAnchor } from "./headings.mjs";

const normalize = (value) => value.normalize("NFKC").toLowerCase();

function* documents(pages) {
    for (const { entries, ...page } of pages) {
        yield page;
        for (const entry of entries || []) {
            const anchor = entryAnchor(entry);
            const { title, section, body, bodyOnly, original, sources } = entry;
            yield {
                title, section, body, bodyOnly,
                sources: original ? [{ title, href: original }] : sources,
                type: "article",
                issue: page.issue,
                date: page.date,
                id: page.id + "#" + anchor,
                href: page.href + "#" + encodeURIComponent(anchor),
            };
        }
    }
}

export function buildPreviewSearch(pages) {
    return buildSearch(pages);
}

export function buildFullSearch(pages, MiniSearch) {
    return buildSearch(pages, { full: true, MiniSearch });
}

// Both stages rank the same titles. A linear scan of a few thousand short
// recommendations avoids rebuilding a large CJK inverted index per navigation.
function buildSearch(pages, { full = false, MiniSearch } = {}) {
    const docs = Array.from(documents(pages), (item) => ({
        item, title: normalize(item.title), body: full ? normalize(item.body || "") : "",
    }));

    return (query, limit) => {
        const normalized = normalize(query.trim());
        const words = [...new Set(searchWords(normalized))];
        if (!words.length) return { total: 0, results: [] };
        const issue = normalized.match(/^(?:第\s*(\d+)\s*期|#\s*(\d+)|(\d+))$/);
        const number = issue && Number(issue[1] || issue[2] || issue[3]);
        const matches = [];
        for (const { item, title, body } of docs) {
            if (item.type === "report" && item.issue === number) {
                matches.push({ item, score: 5 });
                continue;
            }
            if (issue && !issue[3]) continue;
            if (item.type === "report" && item.issue && !body) continue;
            if (!item.bodyOnly && words.every((word) => title.includes(word))) {
                const score = title === normalized ? 4 : title.includes(normalized) ? 3 : 2;
                matches.push({ item, score });
            } else if (body && words.every((word) => title.includes(word) || body.includes(word))) {
                matches.push({ item, score: 1 });
            }
        }
        // Only suggest similar spellings when no literal matches exist.
        if (!matches.length && MiniSearch && words.some((word) => /^[a-z_]{5,}$/.test(word))) {
            const index = new MiniSearch({ fields: ["title"], tokenize: tokenizeCJK });
            const titles = docs.map(({ item }) => item).filter((item) => item.type !== "report" && !item.bodyOnly);
            index.addAll(titles);
            const byId = new Map(titles.map((item) => [item.id, item]));
            for (const match of index.search(query, { fuzzy: 0.15, combineWith: "AND" })) {
                matches.push({ item: byId.get(match.id), score: match.score, terms: match.terms });
            }
        }
        matches.sort((a, b) => b.score - a.score || (b.item.date || "").localeCompare(a.item.date || ""));
        const pattern = highlightPattern(query);
        return {
            total: matches.length,
            results: matches.slice(0, limit).map(({ item, terms, score }) => {
                const titleHit = score > 1;
                const { body, ...result } = item;
                if (terms) result.matchedTerms = terms;
                if (full && body) result.snippet = snippet(body, titleHit ? null : pattern);
                return result;
            }),
        };
    };
}

function snippet(body, pattern) {
    const hit = pattern && body.match(pattern);
    const start = hit ? Math.max(0, hit.index - 28) : 0;
    const end = hit ? hit.index + hit[0].length + 92 : 120;
    return (start ? "…" : "") + body.slice(start, end).trim() + (end < body.length ? "…" : "");
}

export function highlightPattern(query, matchedTerms = [], flags = "iu") {
    const words = new Set(searchWords(query));
    for (const term of matchedTerms) {
        // Prefer a whole query word to the individual CJK bigrams used by the
        // index. Keep other matched terms to show prefixes and spelling variants.
        if (![...words].some((word) => word.includes(term))) words.add(term);
    }
    if (!words.size) return null;
    const alternatives = [...words].sort((a, b) => b.length - a.length)
        .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    return new RegExp(alternatives.join("|"), flags);
}
