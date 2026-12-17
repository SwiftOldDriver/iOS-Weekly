// Shared by the renderer and the search index reader. Slugs with collisions
// or a different label always carry their exact rendered anchor in JSON.
export function headingSlug(text) {
    return text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}_]+/gu, "-").replace(/^-|-$/g, "");
}

export function headingId(title) {
    return "section-" + (headingSlug(title) || "section");
}

export function entryAnchor(entry) {
    return entry.anchor || headingId(entry.title);
}
