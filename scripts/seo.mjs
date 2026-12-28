import {cpSync, existsSync, readdirSync, readFileSync, writeFileSync} from "node:fs";
import {join, relative} from "node:path";

const origin = "https://javadoc.despical.dev/";

// Some legacy Javadoc branches publish the CSS import but omit the font bundle.
// Reuse a complete set already shipped by the checked-in JDK documentation.
function restoreFonts(siteDir, dir) {
    const css = join(dir, "stylesheet.css");
    const fonts = join(dir, "resources", "fonts");
    if (!existsSync(css) || existsSync(join(fonts, "dejavu.css"))) return;
    if (!readFileSync(css, "utf8").includes("resources/fonts/dejavu.css")) return;

    const reference = join(siteDir, "kotl");
    cpSync(join(reference, "resource-files", "fonts"), fonts, {recursive: true});
    cpSync(join(reference, "legal", "dejavufonts.md"), join(dir, "legal", "dejavufonts.md"));
}

export function writeSeo(siteDir, projects) {
    const urls = new Set([origin]);
    const redirects = new Map();
    for (const project of projects) {
        const dir = join(siteDir, project.slug);
        restoreFonts(siteDir, dir);
        collect(dir);
    }
    // Some single-module and single-package Javadocs start on a redirect stub.
    // Keep that stub for existing bookmarks, but link directly to the final page.
    const landingPages = new Map();
    for (const {slug} of projects) {
        const base = new URL(slug + "/", origin).href;
        const target = redirects.get(base) ?? base;
        if (!target.startsWith(base) || !urls.has(target)) {
            throw new Error("Missing local API landing page for " + slug + ": " + target);
        }
        landingPages.set(slug, target.slice(origin.length));
    }
    const entries = [...urls].sort().map((url) => `  <url><loc>${url.replaceAll("&", "&amp;")}</loc></url>`);
    writeFileSync(join(siteDir, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join("\n")}\n</urlset>\n`);
    writeFileSync(join(siteDir, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${origin}sitemap.xml\n`);
    return {count: urls.size, landingPages};

    function collect(directory) {
        for (const entry of readdirSync(directory, {withFileTypes: true})) {
            const file = join(directory, entry.name);
            if (entry.isDirectory()) {
                if (!["class-use", "index-files", "legal", "resources", "script-dir", "script-files"].includes(entry.name)) collect(file);
                continue;
            }
            // Include documentation, not duplicate use indexes or navigation pages.
            if (!/^(?:[A-Z].*|index|overview-summary|package-summary|module-summary)\.html$/.test(entry.name)) continue;
            const page = readFileSync(file, "utf8");
            const path = relative(siteDir, file).replaceAll("\\", "/").replace(/\/index\.html$/, "/");
            const url = new URL(path, origin).href;
            const tags = page.match(/<link\b[^>]*\brel=["']canonical["'][^>]*>/gi) ?? [];
            const href = tags[0]?.match(/\bhref=["']([^"']+)["']/i)?.[1];
            if (tags.length > 1) throw new Error("Multiple canonicals: " + path);
            if (/index-redirect-page|IndexRedirectWriter/.test(page)) {
                if (!href) throw new Error("Missing redirect target: " + path);
                redirects.set(url, new URL(href, url).href);
                continue;
            }

            // GitHub Pages serves both Foo and Foo.html, and both / and /index.html.
            // Match the sitemap URL, even when loaded through an alias.
            if (tags.length) {
                if (!href || new URL(href, url).href !== url) {
                    throw new Error("Unexpected canonical on " + path);
                }
            } else {
                const link = '<link rel="canonical" href="' + url.replaceAll("&", "&amp;") + '">';
                const updated = page.replace(/<\/head>/i, () => link + (page.includes("\r\n") ? "\r\n" : "\n") + "</head>");
                if (updated === page) throw new Error("Missing head: " + path);
                writeFileSync(file, updated);
            }
            urls.add(url);
        }
    }
}
