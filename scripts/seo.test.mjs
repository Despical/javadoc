import test from "node:test";
import assert from "node:assert/strict";
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {writeSeo} from "./seo.mjs";

test("Javadoc builds preserve redirects and canonicalize each document exactly once", t => {
    const dir = mkdtempSync(join(tmpdir(), "javadoc-seo-"));
    t.after(() => rmSync(dir, {recursive: true, force: true}));
    const projects = [{slug: "multi"}, {slug: "single"}];
    for (const {slug} of projects) mkdirSync(join(dir, slug));
    const redirect = '<head><link rel="canonical" href="module-summary.html"></head><body class="index-redirect-page">';
    const doc = '<head><title>API</title></head><body>Example</body>';
    writeFileSync(join(dir, "single/index.html"), redirect);
    writeFileSync(join(dir, "single/module-summary.html"), doc);
    writeFileSync(join(dir, "multi/index.html"), doc);
    writeFileSync(join(dir, "multi/Example.html"), doc);
    const read = name => readFileSync(join(dir, name), "utf8");
    for (let i = 0; i < 2; i++) {
        const {count, landingPages} = writeSeo(dir, projects);
        assert.equal(count, 4);
        assert.equal(landingPages.get("multi"), "multi/");
        assert.equal(landingPages.get("single"), "single/module-summary.html");
        assert.equal(read("single/index.html"), redirect);
        assert.ok(!read("sitemap.xml").includes("/single/</loc>"));
        for (const path of ["multi/", "multi/Example.html", "single/module-summary.html"]) {
            const url = "https://javadoc.despical.dev/" + path;
            assert.ok(read("sitemap.xml").includes("<loc>" + url + "</loc>"));
            const page = read(path.endsWith("/") ? path + "index.html" : path);
            assert.equal(page, doc.replace("</head>", '<link rel="canonical" href="' + url + '">\n</head>'));
        }
    }
});

test("legacy stylesheet imports resolve with bundled fonts and their license", t => {
    const dir = mkdtempSync(join(tmpdir(), "javadoc-fonts-"));
    t.after(() => rmSync(dir, {recursive: true, force: true}));
    for (const path of ["kotl/resource-files/fonts", "kotl/legal", "legacy/resources", "modern"]) {
        mkdirSync(join(dir, path), {recursive: true});
    }
    const projects = [{slug: "legacy"}, {slug: "modern"}];
    for (const {slug} of projects) writeFileSync(join(dir, slug, "index.html"), "<head></head>");
    writeFileSync(join(dir, "legacy/stylesheet.css"), "@import url('resources/fonts/dejavu.css');");
    writeFileSync(join(dir, "kotl/resource-files/fonts/dejavu.css"), "font");
    writeFileSync(join(dir, "kotl/legal/dejavufonts.md"), "license");
    writeSeo(dir, projects);
    assert.equal(readFileSync(join(dir, "legacy/resources/fonts/dejavu.css"), "utf8"), "font");
    assert.equal(readFileSync(join(dir, "legacy/legal/dejavufonts.md"), "utf8"), "license");
    assert.throws(() => readFileSync(join(dir, "modern/resources/fonts/dejavu.css")), {code: "ENOENT"});
});
