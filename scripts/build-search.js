import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { headingId } from "../docs/headings.mjs";

export async function buildSearch({ outDir, items }) {
    const dataDir = path.join(outDir, "data");
    await mkdir(dataDir, { recursive: true });

    // Group by page so that dates, issue numbers and paths are stored only once.
    // Only the results page needs recommendation text and external URLs.
    function documents(full) {
        return items.map(({ id, title, type, date, href, issue, sections, extras, body }) => {
            const page = { id, title, type, date, href, issue };
            if (full && body) page.body = body;
            if (sections?.length) {
                page.entries = [];
                function append({ id, heading, body, sources }, section, bodyOnly) {
                    const entry = { title: heading, section };
                    if (id !== headingId(heading)) entry.anchor = id;
                    if (full) {
                        if (body) entry.body = body;
                        if (sources?.length === 1 && sources[0].title === heading) entry.original = sources[0].href;
                        else if (sources?.length) entry.sources = sources;
                        if (bodyOnly) entry.bodyOnly = true;
                    }
                    page.entries.push(entry);
                }
                for (const entry of sections) {
                    append(entry, entry.section);
                    for (const child of entry.children) append(child, entry.section);
                }
                if (full) for (const extra of extras) append(extra, undefined, true);
            }
            return page;
        });
    }

    await Promise.all([
        writeFile(path.join(dataDir, "search-preview.json"), JSON.stringify(documents(false))),
        writeFile(path.join(dataDir, "search-corpus.json"), JSON.stringify(documents(true))),
    ]);
}
