import { execFile } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const root = fileURLToPath(new URL("../", import.meta.url));
const pending = new Map();

// Images like the original cover and QR code are shared by hundreds of issues.
// Cache the in-flight conversion too, since Markdown is rendered concurrently.
export function webpVariant(outDir, source, target, width) {
    const output = path.join(outDir, target);
    if (!pending.has(output)) {
        pending.set(output, (async () => {
            await mkdir(path.dirname(output), { recursive: true });
            try {
                await run("cwebp", ["-quiet", "-q", "85", "-m", "3", "-resize", String(width), "0",
                    path.join(root, source), "-o", output]);
            } catch (error) {
                if (error.code === "ENOENT") throw new Error("Install the webp package to build site images.");
                throw error;
            }
            return target;
        })());
    }
    return pending.get(output);
}

export function avatarSources(src, displayWidth) {
    if (!/^https:\/\/avatars\.githubusercontent\.com\//i.test(src)) return { src };
    const avatar = new URL(src);
    const urls = [1, 2, 3].map((scale) => {
        avatar.searchParams.set("s", String(displayWidth * scale));
        return avatar.href;
    });
    return { src: urls[0], srcset: urls.map((url, index) => url + " " + (index + 1) + "x").join(", ") };
}
