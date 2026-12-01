/**
 * Pure SiteContent -> HTML. Used for the prerendered read-as-page view (/page/) and, for blocks,
 * by the briefing dialog. Everything is escaped; the only markup a text string can produce is
 * <strong> from **bold** and <a> from [label](https://...) or [label](mailto:...).
 */
import { planeRects } from './planeArt';
import type { Block, Link, Media, Page, SiteContent, Stop } from './types';

export function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Only https: and mailto: ever become an href. */
export function safeHref(href: string): string | null {
  return /^(https:\/\/|mailto:)/i.test(href) ? href : null;
}

export interface RenderOptions {
  /** Open external links in a new tab (used inside the 3D app so the flight is not lost). */
  newTab?: boolean;
}

function linkAttrs(href: string, opts: RenderOptions): string {
  const external = href.startsWith('https:');
  return `href="${esc(href)}"${external && opts.newTab ? ' target="_blank"' : ''}${external ? ' rel="noopener noreferrer"' : ''}`;
}

/** Escape, then render **bold** and [label](url). */
export function inlineHtml(text: string, opts: RenderOptions = {}): string {
  let out = esc(text);
  out = out.replace(/\[([^\]]+)\]\(((?:https:\/\/|mailto:)[^)\s]+)\)/g, (_m, label: string, href: string) => {
    // href was escaped with the rest; undo only for the safety check.
    const raw = href.replace(/&amp;/g, '&');
    return safeHref(raw) ? `<a ${linkAttrs(raw, opts)}>${label}</a>` : label;
  });
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  return out;
}

export function linksHtml(links: Link[], opts: RenderOptions = {}): string {
  const items = links
    .map((l) => ({ l, href: safeHref(l.href) }))
    .filter((x): x is { l: Link; href: string } => x.href !== null)
    .map(({ l, href }) => `<li><a class="${l.primary ? 'btn primary' : 'btn'}" ${linkAttrs(href, opts)}>${esc(l.label)}</a></li>`)
    .join('');
  return items ? `<ul class="links">${items}</ul>` : '';
}

export function blockHtml(b: Block, opts: RenderOptions = {}): string {
  switch (b.type) {
    case 'text':
      // A line that is all bold is a question or a small heading for what follows.
      return `<p${/^\*\*[^*]+\*\*$/.test(b.text) ? ' class="q"' : ''}>${inlineHtml(b.text, opts)}</p>`;
    case 'list':
      return `<ul>${b.items.map((i) => `<li>${inlineHtml(i, opts)}</li>`).join('')}</ul>`;
    case 'facts':
      return `<dl class="facts">${b.items.map((i) => `<div><dt>${esc(i.label)}</dt><dd>${inlineHtml(i.value, opts)}</dd></div>`).join('')}</dl>`;
    case 'tags':
      return `<ul class="tags" aria-label="Technologies">${b.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;
    case 'media': {
      const m = b.media;
      return `<figure><img src="${esc(m.src)}" alt="${esc(m.alt)}" width="${Math.round(m.width)}" height="${Math.round(m.height)}" loading="lazy" decoding="async">${m.caption ? `<figcaption>${esc(m.caption)}</figcaption>` : ''}</figure>`;
    }
    case 'links':
      return linksHtml(b.links, opts);
  }
}

export function blocksHtml(blocks: Block[], opts: RenderOptions = {}): string {
  return blocks.map((b) => blockHtml(b, opts)).join('\n');
}

/**
 * How each stop is laid out on the page: projects as case studies with the picture first, work and
 * study down a timeline, the contact stop as a call to action, and the rest as plain notes.
 */
const LEG_KIND: Partial<Record<Stop['id'], 'cards' | 'timeline' | 'contact' | 'notes'>> = {
  projects: 'cards',
  work: 'timeline',
  study: 'timeline',
  talk: 'contact',
  offclock: 'notes',
};

const two = (n: number) => String(n).padStart(2, '0');

function figureHtml(m: Media, cls: string, eager = false): string {
  return `<figure class="${cls}"><img src="${esc(m.src)}" alt="${esc(m.alt)}" width="${Math.round(m.width)}" height="${Math.round(m.height)}" loading="${eager ? 'eager' : 'lazy'}" decoding="async">${m.caption ? `<figcaption>${esc(m.caption)}</figcaption>` : ''}</figure>`;
}

/**
 * One page of a stop as an entry: its first picture on top, then what it is and when, its headline
 * figures, the writing, any more pictures side by side, and last the tech and the links.
 */
function pageHtml(stop: Stop, p: Page, first: boolean): string {
  const hid = `${stop.id}-${p.id}`;
  const media = p.blocks.filter((b): b is Extract<Block, { type: 'media' }> => b.type === 'media').map((b) => b.media);
  const body = p.blocks.filter((b) => b.type === 'text' || b.type === 'list' || b.type === 'facts');
  const tail = p.blocks.filter((b) => b.type === 'tags' || b.type === 'links');
  const meta = [p.kicker ? `<span class="kicker">${esc(p.kicker)}</span>` : '', p.period ? `<span class="period">${esc(p.period)}</span>` : ''].join('');
  const stats = p.stats?.length
    ? `<dl class="stats">${p.stats.map((s) => `<div><dt>${esc(s.label)}</dt><dd>${esc(s.value)}</dd></div>`).join('')}</dl>`
    : '';
  const more = media.slice(1);
  return `<article id="${esc(hid)}" class="entry" aria-labelledby="${esc(hid)}-h">
${media[0] ? figureHtml(media[0], 'shot', first) : ''}
<div class="entry__text">
${meta ? `<p class="meta">${meta}</p>` : ''}
<h3 id="${esc(hid)}-h">${esc(p.title)}</h3>
${p.subtitle ? `<p class="subtitle">${esc(p.subtitle)}</p>` : ''}
${stats}
${blocksHtml(body, { newTab: false })}
${more.length ? `<div class="gallery">${more.map((m) => figureHtml(m, 'gallery__item')).join('')}</div>` : ''}
${blocksHtml(tail, { newTab: false })}
</div>
</article>`;
}

function stopHtml(s: Stop, index: number): string {
  const kind = LEG_KIND[s.id] ?? 'cards';
  return `<section id="${esc(s.id)}" class="leg leg--${kind}" aria-labelledby="${esc(s.id)}-title">
<header class="leg__head">
<p class="leg__no" aria-hidden="true">${two(index + 1)}</p>
<h2 id="${esc(s.id)}-title">${esc(s.label)}</h2>
<p class="leg__place">${esc(s.place)}</p>
<p class="leg__pitch">${esc(s.pitch)}</p>
</header>
<div class="leg__body">
${s.briefing.map((p, i) => pageHtml(s, p, index === 0 && i === 0)).join('\n')}
</div>
</section>`;
}

/**
 * The read-as-page view, laid out as the flight's log: who is flying, the route (one numbered
 * leg a stop, as a strip that stays on screen), then each leg in turn. No script anywhere.
 */
export function renderPageHtml(c: SiteContent): string {
  const p = c.profile;
  const route = c.stops
    .map(
      (s, i) =>
        `<li><a href="#${esc(s.id)}"><span class="route__no" aria-hidden="true">${two(i + 1)}</span><span class="route__label">${esc(s.label)}</span><span class="route__place">${esc(s.place)}</span></a></li>`,
    )
    .join('');
  const credits = c.credits
    .map((cr) => {
      const href = cr.href ? safeHref(cr.href) : null;
      return `<li><strong>${esc(cr.label)}.</strong> ${href ? `<a href="${esc(href)}" rel="noopener noreferrer">${esc(cr.text)}</a>` : esc(cr.text)}</li>`;
    })
    .join('');
  return `<a class="skip" href="#main">Skip to content</a>
<header class="hero">
<div class="hero__in">
<p class="hero__place"><span class="pin" aria-hidden="true"></span>${esc(p.location)}</p>
<h1>${esc(p.name)}</h1>
<p class="hero__role">${esc(p.title)}</p>
<p class="hero__tag">${esc(p.tagline)}</p>
${linksHtml(p.links)}
<p class="fly"><a class="btn fly-link" href="/">Fly it instead</a></p>
</div>
<div class="hero__sky" aria-hidden="true"><svg class="hero__plane" viewBox="0 0 16 16" shape-rendering="crispEdges" focusable="false">${planeRects()}</svg></div>
</header>
<nav class="route" aria-label="Sections"><ol>${route}</ol></nav>
<main id="main">
<section class="leg leg--lead" aria-label="About">
<header class="leg__head">
<p class="leg__no" aria-hidden="true">00</p>
<p class="leg__place">Hello</p>
</header>
<div class="leg__body"><p class="intro">${esc(p.intro)}</p></div>
</section>
${c.stops.map(stopHtml).join('\n')}
</main>
<footer id="credits">
<div class="footer__in">
<p class="footer__fly"><a href="/">Fly over Auckland</a></p>
<h2>Credits</h2>
<ul>${credits}</ul>
<p class="footer__top"><a href="#main">Back to top</a></p>
</div>
</footer>`;
}

/* ---------------------------------------------------------- for crawlers */

const sentenceCase = (label: string) => label.charAt(0) + label.slice(1).toLowerCase();

/**
 * What the flight's own page says with JavaScript off: who this is, what the site is, and a link
 * to every stop on the plain page. It goes inside <noscript> in index.html, so visitors and
 * crawlers that do not run scripts get real content instead of an empty canvas.
 */
export function homeFallbackHtml(c: SiteContent): string {
  const p = c.profile;
  const stops = c.stops
    .map((s) => `<li><a href="/page/#${esc(s.id)}">${esc(sentenceCase(s.label))}</a>: ${esc(s.place)}. ${esc(s.pitch)}.</li>`)
    .join('\n');
  return `<div class="aw-noscript">
<h1>${esc(p.name)}</h1>
<p>${esc(p.title)}. ${esc(p.location)}.</p>
<p>${esc(p.intro)}</p>
<p>The flight needs JavaScript. Everything it says is also on <a href="/page/">one plain page</a>:</p>
<ul>
${stops}
</ul>
${linksHtml(p.links)}
</div>`;
}

/**
 * schema.org description of the site and its author, for search engines. Only facts already on the
 * site: name, role, employer, city and the public profile links. Contact addresses are left out.
 */
/** "Software Developer · Somewhere" without the somewhere. */
export function jobTitle(title: string): string {
  return title.split(' · ')[0];
}

export function structuredData(c: SiteContent, siteUrl: string): Record<string, unknown> {
  const p = c.profile;
  const employer = p.title.split(' · ')[1];
  const [locality, country] = p.location.split(', ');
  const person: Record<string, unknown> = {
    '@type': 'Person',
    '@id': `${siteUrl}/#person`,
    name: p.name,
    url: `${siteUrl}/`,
    description: p.tagline,
    jobTitle: jobTitle(p.title),
    // Profiles elsewhere, not every link: the CV is a document, and email is left out on purpose.
    sameAs: p.links.filter((l) => l.kind === 'social').map((l) => l.href),
  };
  if (employer) person.worksFor = { '@type': 'Organization', name: employer };
  if (locality) person.address = { '@type': 'PostalAddress', addressLocality: locality, ...(country ? { addressCountry: country } : {}) };
  return {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebSite', '@id': `${siteUrl}/#website`, url: `${siteUrl}/`, name: p.name, inLanguage: 'en-NZ', author: { '@id': `${siteUrl}/#person` } },
      person,
    ],
  };
}

/** The structured data as a script element. "<" is escaped so no content can close the element early. */
export function jsonLdScript(c: SiteContent, siteUrl: string): string {
  return `<script type="application/ld+json">${JSON.stringify(structuredData(c, siteUrl)).replace(/</g, '\\u003c')}</script>`;
}
