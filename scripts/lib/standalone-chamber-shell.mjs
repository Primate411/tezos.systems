import { renderDirectorySearch } from './chamber-catalog.mjs';
import { renderRoomSummary } from './page-summary.mjs';
import { firstPaintStyles, renderFirstPaint } from './standalone-first-paint.mjs';

// Standalone rooms keep route metadata and shared styles, not the dashboard body or
// its preload graph. The canonical index remains the deferred dashboard source.
function extractElement(html, id, attribute = 'id') {
  const marker = html.indexOf(`${attribute}="${id}"`);
  const start = html.lastIndexOf('<', marker);
  const tag = html.slice(start).match(/^<([a-z][\w-]*)\b/i)?.[1];
  if (marker < 0 || !tag) throw new Error(`Missing standalone fragment: ${id}`);
  const tags = new RegExp(`</?${tag}\\b[^>]*>`, 'gi');
  tags.lastIndex = start;
  let depth = 0;
  for (let match; (match = tags.exec(html));) {
    depth += match[0].startsWith('</') ? -1 : 1;
    if (!depth) return html.slice(start, tags.lastIndex);
  }
  throw new Error(`Unclosed standalone fragment: ${id}`);
}

export function renderStandaloneChamberShell(html, route, featureId = route.slug, room = {}) {
  const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  const title = escape(route.shortTitle);
  const appSrc = html.match(/<script type="module" src="([^"]*\/app\.js\?v=[^"]+)"><\/script>/)?.[1];
  const preload = html.match(/<script src="[^"]*\/theme-preload\.js\?v=[^"]+"><\/script>/)?.[0];
  const footer = html.match(/<footer[^>]*id="site-footer"[^>]*>[\s\S]*?<\/footer>/)?.[0]
    .replace(/\s*<button[^>]*data-home-hide="credits"[^>]*>[\s\S]*?<\/button>/, '');
  if (!appSrc || !preload || !footer) throw new Error('Standalone shell requires versioned dashboard, theme, and attribution');
  const bootSrc = appSrc.replace('/app.js?', '/standalone-chamber.js?');
  let head = html.slice(0, html.indexOf('<body>'))
    .replace(/\s*<link rel="modulepreload"[^>]+>/g, '')
    .replace(/\s*<link id="hero-search-css"[^>]+>/, '')
    .replace(/\s*<script src="[^"]*\/hen-init\.js[^>]+><\/script>/, '');
  head = head.replace(`data-chamber-route="${escape(route.slug)}"`, `data-chamber-route="${escape(route.slug)}" data-chamber-boot="${escape(featureId)}" data-dashboard-boot="manual"`);
  // The room's own stylesheets are asked for with the page, so its first paint is
  // final. theme-preload.js applies them: a stalled one must not hold the page.
  const assetVersion = appSrc.split('?')[1];
  const roomStyles = Object.entries({ ...room.styles, ...firstPaintStyles(room.route) }).map(([id, name]) => `<link rel="preload" as="style" data-room-style="${id}" href="/css/${name}.min.css?${assetVersion}">\n    `).join('');
  const isDirectory = room.controller === 'chambers';
  const fragments = (room.fragments || []).map(id => {
    let fragment = extractElement(html, id);
    if (id === 'chambers-section') {
      for (const stat of room.fragmentStats || []) {
        const slot = stat === 'network-health' ? 'health' : 'tz4';
        fragment = fragment.replace(new RegExp(`<div[^>]+data-chamber-slot="${slot}"[^>]*></div>`), extractElement(html, stat, 'data-stat'));
      }
    }
    // Part of the page, not a later insertion: it sits above every room card.
    if (id === 'chambers-section') {
      const header = extractElement(fragment, 'section-header feature-section-header', 'class');
      fragment = fragment.replace(header, () => `${header}\n            ${renderDirectorySearch()}`);
    }
    return id === 'my-tezos-btn' ? `<div data-standalone-control hidden>${fragment}</div>` : fragment;
  });
  // The directory is this page's content, so it ships in its finished place.
  const [directory = ''] = isDirectory ? fragments.splice(0, 1) : [];
  const customize = isDirectory ? fragments.pop() : '';
  head = head.replace('</head>', `${roomStyles}<style>
    #standalone-chamber-shell [hidden] { display: none !important; }
    #standalone-chamber-retry, [data-dashboard-transition] button {
        display: inline-flex; width: auto; height: auto; min-height: 44px;
        padding: 8px 16px; vertical-align: middle;
    }
    #standalone-chamber-shell #customize-home-btn {
        display: inline-flex; align-items: center; gap: 8px; flex-wrap: wrap;
        width: auto; height: auto; min-height: 44px; max-width: 100%;
        padding: 8px 12px; white-space: normal;
    }
    </style>
</head>`);
  const summary = renderRoomSummary(route);
  const opening = `<p id="standalone-chamber-status" role="status">Opening ${title}…</p>
            <button type="button" id="standalone-chamber-retry" class="glass-button" hidden>Retry opening the Chamber</button>`;
  const scriptless = '<noscript><style>#standalone-chamber-status { display: none; }</style><p>JavaScript is required for this interactive Chamber.</p></noscript>';
  const homeLink = '<a href="/">Return to Tezos Systems</a>';
  const main = isDirectory
    ? `<main id="main-content" class="main-content">
            <h1 class="standalone-page-title">${title}</h1>
            <div class="standalone-opening">
            ${opening}
            </div>
            <noscript>${summary}<p>JavaScript is required for this interactive directory.</p></noscript>
            <nav class="standalone-directory-nav" aria-label="Explore controls">${homeLink}${customize.replace('data-home-layout-count', 'data-home-layout-count hidden')}</nav>
            ${directory.replace('class="stats-section', 'class="active stats-section')}
        </main>`
    : `<main id="main-content" class="chamber-loading">
            <h1>${title}</h1>
            ${summary}
            ${opening}
            ${scriptless}
            <p>${homeLink}</p>
        </main>`;
  const firstPaint = renderFirstPaint(room.route || route.slug, { child: route.slug.includes('/') });
  return `${head}<body>
    ${preload}
    <div id="standalone-chamber-shell">
        <a class="skip-link" href="#main-content">Skip to main content</a>
        ${main}
        ${footer}
        ${firstPaint}${room.route === 'my' ? '<a class="drawer-close my-tezos-first-exit" data-chamber-first-paint href="/" aria-label="Return to Tezos Systems">✕</a>' : ''}
        ${firstPaint ? '<noscript><style>[data-chamber-first-paint] { display: none !important; }</style></noscript>' : ''}
    </div>
    ${fragments.join('\n')}
    <script type="module" src="${bootSrc}" data-dashboard-src="${appSrc}"></script>
</body>
</html>
`;
}
