import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { content } from '../src/content/index';
import { EMAIL, SITE_URL } from '../src/content/links';
import { BANK_DEGREES, LOOP, STUNT, bankEasing, weave, weaveEasing, weavePath } from '../src/content/flightPath';
import { PLANE_ART, PLANE_PAINT, PLANE_TOP_ART, planeRects } from '../src/content/planeArt';
import { SKYLINE, STARS, STAR_GROUPS, WINDOW_GROUPS, skylineLayers, starField } from '../src/content/skylineArt';
import { blockHtml, homeFallbackHtml, inlineHtml, jsonLdScript, renderPageHtml, structuredData } from '../src/content/renderHtml';
import type { SiteContent } from '../src/content/types';

const file = (path: string) => readFileSync(resolve(import.meta.dirname, '..', path), 'utf8');

describe('renderPageHtml', () => {
  const html = renderPageHtml(content);
  it('has a skip link, one h1, an h2 per stop and an article per page', () => {
    expect(html).toContain('class="skip"');
    expect(html.match(/<h1>/g)).toHaveLength(1);
    for (const s of content.stops) {
      expect(html).toContain(`<section id="${s.id}"`);
      expect(html).toContain(`>${s.label}</h2>`);
    }
    const pages = content.stops.reduce((n, s) => n + s.briefing.length, 0);
    expect(html.match(/<article /g)).toHaveLength(pages);
    expect(html).toContain('href="/"');
    expect(html).toContain('id="credits"');
  });
  it('has no script tag', () => {
    expect(html).not.toMatch(/<script/i);
  });

  it('gives the route as a numbered strip: one link a stop, in order, with its place', () => {
    const route = html.slice(html.indexOf('<nav class="route"'), html.indexOf('</nav>'));
    const links = [...route.matchAll(/<a href="#([a-z]+)"><span class="route__no" aria-hidden="true">(\d\d)<\/span><span class="route__label">([^<]+)<\/span><span class="route__place">([^<]+)<\/span><\/a>/g)];
    expect(links.map((m) => m[1])).toEqual(content.stops.map((s) => s.id));
    expect(links.map((m) => m[2])).toEqual(content.stops.map((_, i) => String(i + 1).padStart(2, '0')));
    expect(links.map((m) => m[3])).toEqual(content.stops.map((s) => s.label));
    // The numbers are decoration: a screen reader hears the names.
    expect(route).toContain('<ol>');
    // And each leg carries the same number beside its heading.
    content.stops.forEach((s, i) => {
      const from = html.indexOf(`<section id="${s.id}"`);
      const head = html.slice(from, html.indexOf('<div class="leg__body">', from));
      expect(head).toContain(`<p class="leg__no" aria-hidden="true">${String(i + 1).padStart(2, '0')}</p>`);
      expect(head).toContain(`<p class="leg__place">${s.place}</p>`);
    });
  });

  it('opens each entry with its picture, and shows any more pictures side by side', () => {
    for (const s of content.stops) {
      for (const p of s.briefing) {
        const start = html.indexOf(`<article id="${s.id}-${p.id}"`);
        const entry = html.slice(start, html.indexOf('</article>', start));
        const media = p.blocks.filter((b) => b.type === 'media');
        expect(entry.match(/<img /g) ?? []).toHaveLength(media.length);
        if (media.length === 0) {
          expect(entry).not.toContain('<figure');
          continue;
        }
        // The first picture comes before the title; the rest come after the writing, in one gallery.
        expect(entry.indexOf('<figure class="shot">')).toBeLessThan(entry.indexOf('<h3 '));
        expect(entry.match(/class="gallery__item"/g) ?? []).toHaveLength(media.length - 1);
        if (media.length > 1) expect(entry.indexOf('class="gallery"')).toBeGreaterThan(entry.indexOf('<h3 '));
        // Every picture keeps its description and its size, so nothing jumps as it loads.
        for (const img of entry.match(/<img [^>]+>/g) ?? []) {
          expect(img).toMatch(/ alt="[^"]{10,}"/);
          expect(img).toMatch(/ width="\d+" height="\d+"/);
        }
      }
    }
    // Only the very first picture on the page is fetched at once; the rest wait until they are near.
    expect(html.match(/loading="eager"/g)).toHaveLength(1);
  });

  it('pulls the headline figures out as figures, and only ones the writing also gives', () => {
    let seen = 0;
    for (const s of content.stops) {
      for (const p of s.briefing) {
        const start = html.indexOf(`<article id="${s.id}-${p.id}"`);
        const entry = html.slice(start, html.indexOf('</article>', start));
        if (!p.stats?.length) {
          expect(entry).not.toContain('class="stats"');
          continue;
        }
        const written = p.blocks.map((b) => (b.type === 'text' ? b.text : b.type === 'list' ? b.items.join(' ') : '')).join(' ');
        for (const stat of p.stats) {
          expect(entry).toContain(`<dt>${stat.label}</dt><dd>${stat.value}</dd>`);
          // The number is in the entry's own words too (the site's own figure is on its loading screen).
          if (p.id !== 'this-site') expect(written, `${p.id}: ${stat.value}`).toContain(stat.value);
          seen++;
        }
      }
    }
    expect(seen).toBeGreaterThanOrEqual(7);
    // Work that belongs to an employer's team carries no figures at all.
    expect(content.stops.find((s) => s.id === 'work')?.briefing.find((p) => p.id === 'sandfield')?.stats).toBeUndefined();
  });

  it('marks a line that is all bold as a question, and nothing else', () => {
    expect(blockHtml({ type: 'text', text: '**Who are you?**' })).toBe('<p class="q"><strong>Who are you?</strong></p>');
    expect(blockHtml({ type: 'text', text: 'I am **me**.' })).toBe('<p>I am <strong>me</strong>.</p>');
    expect(blockHtml({ type: 'text', text: '**One** and **two**' })).toBe('<p><strong>One</strong> and <strong>two</strong></p>');
  });

  it('flies the icon\'s own plane across the header, as decoration', () => {
    expect(html).toContain(`<div class="hero__sky" aria-hidden="true"><svg class="hero__plane" viewBox="0 0 16 16" shape-rendering="crispEdges" focusable="false">${planeRects()}</svg></div>`);
    // The drawing: sixteen rows of sixteen, every letter a known paint, and the icon file is the same plane.
    expect(PLANE_ART).toHaveLength(16);
    for (const row of PLANE_ART) {
      expect(row).toHaveLength(16);
      for (const ch of row) expect(ch === '.' || ch in PLANE_PAINT).toBe(true);
    }
    expect(file('public/favicon.svg')).toContain(planeRects());
    // Nothing touches the edge of the tile.
    expect(PLANE_ART[0] + PLANE_ART[15]).toBe('.'.repeat(32));
    for (const row of PLANE_ART) expect(row[0] + row[15]).toBe('..');
  });

  it('opens every leg with its place as the flight sees it, at an hour that runs on down the page', () => {
    const clocks: string[] = [];
    for (const s of content.stops) {
      const scene = s.scene!;
      expect(scene, s.id).toBeDefined();
      const from = html.indexOf(`<section id="${s.id}"`);
      // The picture comes before the leg's heading, and says what it shows.
      const head = html.slice(from, html.indexOf('<header class="leg__head">', from));
      expect(head).toContain(`<figure class="leg__scene"><img src="${scene.src}" alt="`);
      expect(head).toContain(`<span class="leg__clock">${scene.clock}</span>`);
      expect(scene.alt.length).toBeGreaterThan(40);
      expect(scene.src).toMatch(/^\/media\/scene-[a-z]+\.webp$/);
      // It is the size it says.
      const img = readFileSync(resolve(import.meta.dirname, '../public', `.${scene.src}`));
      expect(img.toString('ascii', 12, 16)).toBe('VP8 ');
      expect([img.readUInt16LE(26) & 0x3fff, img.readUInt16LE(28) & 0x3fff]).toEqual([scene.width, scene.height]);
      clocks.push(scene.clock);
    }
    // One day, in order: each leg is later than the one before.
    expect(clocks).toEqual([...clocks].sort());
    expect(new Set(clocks).size).toBe(clocks.length);
  });

  it('lays the legs on a sky and flies the plane down beside them, all of it decoration', () => {
    const descent = html.slice(html.indexOf('<div class="descent">'));
    expect(descent).toContain('<main id="main">');
    expect(descent).toContain('<footer id="credits">');
    // The sky, the lane and the header's city say nothing to a screen reader.
    for (const cls of ['sky', 'lane', 'hero__night', 'hero__city', 'hero__sky']) expect(html).toMatch(new RegExp(`<div class="${cls}" aria-hidden="true"`));
    expect(html).toContain('<span class="route__alt" aria-hidden="true"></span>');
    expect(html).toMatch(/<span class="route__plane" aria-hidden="true"><svg class="route__craft"/);
    // The line is drawn from the same curve the plane is moved by.
    expect(html).toContain(`<svg class="lane__line" viewBox="0 0 100 1000" preserveAspectRatio="none" focusable="false"><path d="${weavePath()}" vector-effect="non-scaling-stroke"/></svg>`);
    const lane = html.slice(html.indexOf('<div class="lane"'), html.indexOf('<svg class="lane__line"'));
    expect(lane).toContain(`--weave:${weaveEasing()}`);
    expect(lane).toContain(`--bank:${bankEasing()}`);
    // And the loop: one path, drawn and flown.
    expect(lane).toContain(`--stunt-path:path('${STUNT.d}')`);
    expect(html).toContain(`<svg class="lane__stunt-line" viewBox="0 0 ${STUNT.width} ${STUNT.height}" focusable="false"><path d="${STUNT.d}"`);
    // Two planes from above: the one that holds its height, and the one that flies the loop.
    const top = `<svg class="lane__craft" viewBox="0 0 16 16" shape-rendering="crispEdges" focusable="false">${planeRects(PLANE_TOP_ART)}</svg>`;
    expect(html.split(top)).toHaveLength(3);
    expect(html.match(/<b class="bird"><span><\/span><\/b>/g)).toHaveLength(7);
  });

  it('draws the plane from above as its own mirror image, on the same grid', () => {
    expect(PLANE_TOP_ART).toHaveLength(16);
    for (const row of PLANE_TOP_ART) {
      expect(row).toHaveLength(16);
      expect([...row].reverse().join('')).toBe(row);
      for (const ch of row) expect(ch === '.' || ch in PLANE_PAINT).toBe(true);
    }
  });

  it('stands the city along the foot of the header in three layers that line up', () => {
    const layers = skylineLayers();
    for (const name of ['far', 'mid', 'near'] as const) {
      expect(html).toContain(`<svg class="hero__layer hero__layer--${name}" viewBox="0 0 ${SKYLINE.width} ${SKYLINE.height}" preserveAspectRatio="xMidYMax slice" shape-rendering="crispEdges" focusable="false">${layers[name]}</svg>`);
      // Nothing is drawn outside the picture.
      for (const [, x, y, w, h] of layers[name].matchAll(/M(-?\d+) (-?\d+)h(-?\d+)v(-?\d+)/g)) {
        expect(Number(x)).toBeGreaterThanOrEqual(0);
        expect(Number(x) + Number(w)).toBeLessThanOrEqual(SKYLINE.width);
        expect(Number(y)).toBeGreaterThanOrEqual(0);
        expect(Number(y) + Number(h)).toBeLessThanOrEqual(SKYLINE.height);
      }
    }
    // The tower's light is the highest thing in it.
    expect(layers.near).toMatch(/<path class="hero__beacon" d="M\d+ [0-9]h1v1h-1z"\/>/);
    expect(layers.near).toContain('<path class="hero__pod" d="M');
    // The front row's lit windows come in groups, none of them empty, so that each can keep its own hours.
    const groups = [...layers.near.matchAll(/<path class="hero__lit" d="([^"]*)"\/>/g)].map((m) => (m[1].match(/M/g) ?? []).length);
    expect(groups).toHaveLength(WINDOW_GROUPS);
    for (const n of groups) expect(n).toBeGreaterThanOrEqual(8);
    expect([...layers.mid.matchAll(/<path class="hero__lit hero__lit--far" d="M/g)]).toHaveLength(2);
  });

  it('scatters the stars in groups, thicker towards the top of the sky', () => {
    const stars = starField();
    expect(html).toContain(`<svg class="hero__stars" viewBox="0 0 ${STARS.width} ${STARS.height}" preserveAspectRatio="xMidYMin slice" shape-rendering="crispEdges" focusable="false">${stars}</svg>`);
    const paths = [...stars.matchAll(/<path d="([^"]*)"\/>/g)].map((m) => m[1]);
    expect(paths).toHaveLength(STAR_GROUPS);
    const ys: number[] = [];
    for (const d of paths) {
      const boxes = [...d.matchAll(/M(\d+) (\d+)h(\d+)v(\d+)/g)];
      // Enough in every group that none of them twinkling is one star blinking alone.
      expect(boxes.length).toBeGreaterThanOrEqual(8);
      for (const [, x, y, w, h] of boxes) {
        expect(Number(x) + Number(w)).toBeLessThanOrEqual(STARS.width);
        expect(Number(y) + Number(h)).toBeLessThanOrEqual(STARS.height);
        ys.push(Number(y));
      }
    }
    // None down in the glow on the horizon, and more in the top half of where they are than the bottom.
    expect(Math.max(...ys)).toBeLessThan(STARS.height * 0.78);
    const mid = Math.max(...ys) / 2;
    expect(ys.filter((y) => y < mid).length).toBeGreaterThan(ys.filter((y) => y >= mid).length);
    // The stylesheet gives every group but the first its own pace.
    const css = file('src/ui/styles/page.css');
    for (let n = 2; n <= STAR_GROUPS; n++) expect(css).toMatch(new RegExp(`\\.hero__stars path:nth-child\\(${n}\\) \\{ --pace: [\\d.]+s; --from: -[\\d.]+s; \\}`));
    expect(css).toContain('.hero__stars path:nth-child(1) { animation: none; }');
    // And each group of windows after the first its own hours (the layer's first path is the buildings).
    for (let n = 3; n <= WINDOW_GROUPS + 1; n++) expect(css).toMatch(new RegExp(`\\.hero__lit:nth-of-type\\(${n}\\) \\{ animation: lights-(out|on) \\d+s step-end`));
  });

  it('keeps everything that moves inside one block that older browsers, reduced motion and print skip', () => {
    const css = file('src/ui/styles/page.css');
    const at = css.indexOf('@supports (animation-timeline: view()) and (animation-range: entry 0% cover 50%)');
    expect(at).toBeGreaterThan(0);
    const above = css.slice(0, at);
    // Above the block: no scroll timelines at all.
    expect(above).not.toMatch(/animation-timeline|animation-range|view-timeline|timeline-scope/);
    // And nothing set going by the clock either, except in the header's own block, which asks first.
    const open = '@media (prefers-reduced-motion: no-preference) {\n';
    const from = above.indexOf(open);
    expect(from).toBeGreaterThan(0);
    expect(above.indexOf(open, from + 1)).toBe(-1);
    const to = above.indexOf('\n}\n', from);
    const header = above.slice(from, to);
    const still = above.slice(0, from) + above.slice(to);
    expect(still).not.toMatch(/animation:|animation-name/);
    // In it: the plane, the stars, the lights. Every one of them goes on for ever, which is why it asks.
    for (const what of ['.hero__sky {', '.hero__stars path {', '.hero__shoot {', '.hero__cloud {', '.hero__beacon {', '.hero__pod {']) expect(header).toContain(what);
    for (const [, decl] of header.matchAll(/animation: ([^;]+);/g)) if (decl !== 'none') expect(decl, decl).toContain('infinite');
    const moving = css.slice(at);
    expect(moving).toMatch(/^@supports [^{]+\{\s*@media screen and \(prefers-reduced-motion: no-preference\) \{/);
    // The block closes before the keyframes, which do nothing by themselves.
    const end = moving.indexOf('\n}\n');
    expect(moving.slice(end)).not.toMatch(/animation-timeline|animation:/);
    expect(moving.slice(end)).toContain('@keyframes lane-across');
    // The numbers the stylesheet shares with the curve.
    expect(css).toContain(`@keyframes lane-bank { from { rotate: -${BANK_DEGREES}deg; } to { rotate: ${BANK_DEGREES}deg; } }`);
    expect(css).toContain(`--stunt-h: calc(${STUNT.height}px * var(--k))`);
    expect(css).toContain(`width: calc(${STUNT.width}px * var(--k))`);
    expect(css).toContain(`- ${STUNT.lineX}px * var(--k))`);
    expect(css).toContain(`.lane__stunt-space { position: absolute; left: 0; top: 0; width: ${STUNT.width}px; height: ${STUNT.height}px;`);
    // Print has no sky, no lane and no pictures of places.
    expect(css).toMatch(/@media print \{[\s\S]*\.sky, \.lane, \.leg__scene \{ display: none; \}/);
    // The legs the sky and the route watch are real ones.
    for (const [, id] of css.matchAll(/^\s+#([a-z]+) \{ view-timeline-name:/gm)) expect(content.stops.map((s) => s.id)).toContain(id);
    expect([...css.matchAll(/^\s+#([a-z]+) \{ view-timeline-name:/gm)]).toHaveLength(content.stops.length);
    void LOOP;
    void weave;
  });

  it('is styled with no script and no outside address, and has rules for print and for reduced motion', () => {
    const css = file('src/ui/styles/page.css');
    expect(css).not.toMatch(/url\(\s*['"]?https?:/);
    expect(css).toContain('@media print');
    expect(css).toContain('prefers-reduced-motion');
    // The strip of legs stays on screen, and each leg's name stays beside its entries.
    expect(css).toMatch(/\.route \{[^}]*position: sticky/);
    expect(css).toMatch(/\.leg__head \{[^}]*position: sticky/);
    // Every stop the page can mark as the one jumped to is a real stop.
    for (const [, id] of css.matchAll(/:has\(#([a-z]+):target\)/g)) expect(content.stops.map((s) => s.id)).toContain(id);
    expect([...css.matchAll(/:has\(#([a-z]+):target\)/g)]).toHaveLength(content.stops.length);
  });
  it('escapes everything and allows only bold and safe links', () => {
    expect(inlineHtml('<img src=x onerror=1> & "q"')).toBe('&lt;img src=x onerror=1&gt; &amp; &quot;q&quot;');
    expect(inlineHtml('**b** [a](https://x.nz/?a=1&b=2)')).toBe('<strong>b</strong> <a href="https://x.nz/?a=1&amp;b=2" rel="noopener noreferrer">a</a>');
    expect(inlineHtml('[bad](javascript:alert(1))')).not.toContain('<a');
    expect(inlineHtml('[bad](http://insecure.example)')).not.toContain('<a');
    const evil: SiteContent = { ...content, profile: { ...content.profile, name: '<script>alert(1)</script>' } };
    expect(renderPageHtml(evil)).not.toMatch(/<script/i);
  });
  it('renders the GPA and the honours as on the final transcript', () => {
    expect(html).toContain('8.125 / 9');
    expect(html).toContain('First Class Honours');
    expect(html).not.toContain('8.25');
  });
});

describe('what crawlers and script-less visitors get', () => {
  it('the home page fallback names the author and links every stop on the plain page', () => {
    const html = homeFallbackHtml(content);
    expect(html.match(/<h1>/g)).toHaveLength(1);
    expect(html).toContain(`<h1>${content.profile.name}</h1>`);
    expect(html).toContain('href="/page/"');
    for (const s of content.stops) expect(html).toContain(`href="/page/#${s.id}"`);
    expect(html).not.toMatch(/<script/i);
    const evil: SiteContent = { ...content, profile: { ...content.profile, intro: '<img src=x onerror=1>' } };
    expect(homeFallbackHtml(evil)).not.toContain('<img');
  });

  it('the structured data describes the person with facts from the site, and no contact address', () => {
    const data = structuredData(content, SITE_URL) as { '@graph': Record<string, unknown>[] };
    const person = data['@graph'].find((n) => n['@type'] === 'Person')!;
    expect(person.name).toBe(content.profile.name);
    expect(person.jobTitle).toBe('Software Developer');
    expect(person.worksFor).toEqual({ '@type': 'Organization', name: 'Sandfield' });
    expect(person.address).toEqual({ '@type': 'PostalAddress', addressLocality: 'Auckland', addressCountry: 'New Zealand' });
    expect(person.url).toBe(`${SITE_URL}/`);
    const sameAs = person.sameAs as string[];
    expect(sameAs.length).toBeGreaterThanOrEqual(2);
    for (const url of sameAs) expect(url).toMatch(/^https:\/\//);
    const script = jsonLdScript(content, SITE_URL);
    expect(script).not.toContain(EMAIL);
    expect(script).not.toContain('mailto:');
    // It is valid JSON inside one script element, and content cannot close that element early.
    const body = script.replace(/^<script type="application\/ld\+json">/, '').replace(/<\/script>$/, '');
    expect(() => JSON.parse(body)).not.toThrow();
    const evil: SiteContent = { ...content, profile: { ...content.profile, tagline: '</script><script>alert(1)</script>' } };
    expect(jsonLdScript(evil, SITE_URL).match(/<\/script>/g)).toHaveLength(1);
  });

  it('canonical links, the sitemap and robots.txt all use the one site address', () => {
    expect(SITE_URL).toMatch(/^https:\/\/[^/]+$/);
    const home = file('index.html');
    const page = file('page/index.html');
    expect(home).toContain(`<link rel="canonical" href="${SITE_URL}/" />`);
    expect(page).toContain(`<link rel="canonical" href="${SITE_URL}/page/" />`);
    // Each has its own picture for a link preview, both at the size the tags give.
    for (const [html, card] of [
      [home, 'og.jpg'],
      [page, 'og-page.jpg'],
    ] as const) {
      expect(html).toContain(`<meta property="og:image" content="${SITE_URL}/${card}" />`);
      expect(html).toContain(`<meta name="twitter:image" content="${SITE_URL}/${card}" />`);
      expect(html).toContain('<meta property="og:image:width" content="1200" />');
      expect(html).toContain('<meta property="og:image:height" content="630" />');
      expect(html).toMatch(/<meta property="og:image:alt" content="[^"]{40,}" \/>/);
      expect(html).toContain('<!--JSONLD-->');
      // A JPEG says its size in the frame header (marker FFC0 or FFC2): height, then width.
      const jpeg = readFileSync(resolve(import.meta.dirname, '../public', card));
      let at = 2;
      while (at < jpeg.length && !(jpeg[at] === 0xff && (jpeg[at + 1] === 0xc0 || jpeg[at + 1] === 0xc2))) at += 2 + jpeg.readUInt16BE(at + 2);
      expect([jpeg.readUInt16BE(at + 7), jpeg.readUInt16BE(at + 5)], card).toEqual([1200, 630]);
      // Small enough that a preview does not time out fetching it.
      expect(jpeg.length).toBeLessThan(300_000);
    }
    expect(page).not.toContain(`${SITE_URL}/og.jpg`);
    expect(home).toContain('<!--HOME-->');
    const locs = [...file('public/sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(locs).toEqual([`${SITE_URL}/`, `${SITE_URL}/page/`]);
    const robots = file('public/robots.txt');
    expect(robots).toContain(`Sitemap: ${SITE_URL}/sitemap.xml`);
    expect(robots).toContain('Disallow: /api/');
    expect(robots).not.toMatch(/^Disallow: \/$/m);
  });
});
