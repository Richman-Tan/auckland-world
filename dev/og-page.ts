/**
 * Dev-only: the read-as-page view's own link preview (public/og-page.jpg). It is that page's
 * header and nothing else, filling whatever size this is opened at, with its buttons left out (a
 * picture cannot be pressed) and the page's address in their place. Open it in a frame of the
 * card's size and capture:
 *
 *   dev/frame.html?bare&sizes=1200x630&src=/dev/og-page.html
 *
 * The header moves (stars, windows, clouds), so no two captures are quite the same.
 */
import '../src/ui/styles/page.css';
import { content } from '../src/content/index';
import { SITE_URL } from '../src/content/links';
import { renderPageHtml } from '../src/content/renderHtml';

document.body.className = 'page';
document.body.innerHTML = renderPageHtml(content);

const style = document.createElement('style');
style.textContent = `
  html, body { height: 100%; overflow: hidden; }
  .skip, .route, .descent { display: none; }
  .hero { height: 100vh; }
  .hero .links, .hero .fly { display: none; }
  .hero__in { padding-top: 3.4rem; }
  .card__url { margin-top: 1.5rem; font-family: var(--display); font-size: 2.9rem; line-height: 1; letter-spacing: 0.05em; color: var(--cream); text-shadow: 3px 3px 0 var(--ink); }
  .card__url::before { content: '> '; color: var(--kowhai); }
`;
document.head.append(style);

const address = document.createElement('p');
address.className = 'card__url';
address.textContent = `${SITE_URL.replace(/^https:\/\//, '')}/page`.toUpperCase();
document.querySelector('.hero__in')?.append(address);
document.body.dataset.ready = '1';
