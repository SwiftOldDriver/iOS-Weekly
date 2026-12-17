// Read the sanitized fragment, so search, the TOC and the published HTML use
// exactly the same anchors (including duplicate heading suffixes) and links.
function attr(node, name) {
    return node.attrs?.find((a) => a.name === name)?.value;
}

function text(node) {
    if (node.nodeName === "#text") return node.value;
    const value = (node.childNodes || []).map(text).join("");
    return /^(p|br|li|tr|td|th|pre)$/.test(node.tagName) ? " " + value + " " : value;
}

function label(node) {
    return text(node).replace(/\s+/g, " ").trim();
}

function title(node) {
    const raw = label(node);
    return raw.replace(/^[\p{Extended_Pictographic}\uFE0F\s]+/u, "").trim() || raw;
}

function sources(node) {
    if (node.tagName === "a") {
        const href = attr(node, "href");
        const name = label(node);
        if (/^https?:\/\//i.test(href) && name && !/^[@＠]/.test(name)) {
            return [{ node, title: name, href }];
        }
        return [];
    }
    return (node.childNodes || []).flatMap(sources);
}

// A series may have links on a separate line or in a list. A normal
// recommendation paragraph (even one starting with an editor link) is prose.
function linkLine(node) {
    const links = sources(node);
    let rest = label(node);
    for (const link of links) rest = rest.replace(link.title, "");
    rest = rest.replace(/^[@＠][^：:]+[：:]/, "");
    return /^[\s|｜·&、,，:：/—\-+]*$/.test(rest) ? links : [];
}

export function reportSections(fragment) {
    const sections = [];
    const extras = [];
    let section = "";
    let current;
    let linkNumber = 0;

    function addLinks(links, anchor) {
        for (const { node, title, href } of links) {
            if (/^(?:https?:\/\/|原文$|链接$)/i.test(title)) continue;
            const id = anchor || "entry-" + (++linkNumber);
            if (!anchor) node.attrs.push({ name: "id", value: id });
            current.children.push({ id, heading: title, sources: [{ title, href }] });
        }
    }

    for (const node of fragment.childNodes) {
        if (node.tagName === "h2") {
            section = title(node);
            current = { id: attr(node, "id"), heading: section, body: "" };
            extras.push(current);
            continue;
        }
        if (node.tagName === "h3") {
            current = {
                id: attr(node, "id"), heading: title(node), section, body: "",
                sources: sources(node).map(({ title, href }) => ({ title, href })),
                children: [],
            };
            sections.push(current);
            continue;
        }
        if (!current) continue;
        const content = label(node);
        if (!content) continue;
        if (current.children) {
            if (node.tagName === "h4" && sources(node).length === 1) {
                addLinks(sources(node), attr(node, "id"));
                continue;
            }
            if (node.tagName === "p" && !current.body && !current.sources.length) {
                const links = linkLine(node);
                if (links.length) {
                    current.sources = links.map(({ title, href }) => ({ title, href }));
                    addLinks(links);
                    continue;
                }
            }
            if (node.tagName === "ul" || node.tagName === "ol") {
                const rows = node.childNodes.filter((child) => child.tagName === "li").map(linkLine);
                if (rows.length && rows.every((links) => links.length) &&
                    rows.flat().every(({ title }) => !/^https?:\/\//i.test(title))) {
                    addLinks(rows.flat());
                    continue;
                }
            }
        }
        current.body = (current.body + " " + content).trim();
    }
    // Preserve commentary in columns without h3 headings, but do not repeat
    // the fixed subscription and legend text in hundreds of search results.
    return { sections, extras: extras.filter(({ heading, body }) => body && !["关注我们", "说明"].includes(heading)) };
}
