import MiniSearch from "./vendor/minisearch.esm.js";
import { buildFullSearch } from "./search-core.mjs";

// Full search runs once per submitted results page, never for the combobox.
self.onmessage = async ({ data: query }) => {
    try {
        const response = await fetch(new URL("./data/search-corpus.json", import.meta.url));
        if (!response.ok) throw new Error("Search corpus unavailable");
        const search = buildFullSearch(await response.json(), MiniSearch);
        self.postMessage(search(query));
    } catch {
        self.postMessage(null);
    }
};
