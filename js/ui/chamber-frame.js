/**
 * First-paint frames for Chambers.
 *
 * A room that is still reading its sources paints the geometry it will finish
 * with: the real header, then every panel and text line at its measured place.
 * Data then arrives inside a page that already has its final shape, instead of
 * two boxes turning into six. Plans are measured from finished rooms by
 * `npm run refresh:chamber-plans`; never write their numbers by hand.
 */
import { escapeHtml } from '../core/utils.js';

const WIDTHS = [[600, 390], [1100, 820], [Infinity, 1440]];

function layoutFor(plan, width = window.innerWidth) {
    const wanted = WIDTHS.find(([limit]) => width <= limit)[1];
    return plan?.at?.[wanted] || plan?.at?.[1440] || null;
}

function place([x, y, width, height]) {
    return `left:${x / 10}%;top:${y}px;width:${width / 10}%;height:${height}px`;
}

function box(token) {
    const place4 = token.slice(1).split(',').map(Number);
    return token[0] === 't'
        ? `<i class="chamber-frame-text" data-text-pending="true" style="${place(place4)}"></i>`
        : `<i class="chamber-frame-${token[0] === 'm' ? 'media' : 'panel'}" style="${place(place4)}"></i>`;
}

const words = value => typeof value === 'object'
    ? `<span data-text-pending="true" aria-hidden="true">${'0'.repeat(value.pending)}</span>` : escapeHtml(value);

// A ticking age holds a fixed measure (js/ui/chamber-reading.js), so its place does too.
const AGE = '<span class="chamber-reading-clock"> <time>0h ago</time></span>';

function header(head, layout, title) {
    if (!head || !layout.head) return '';
    const tag = head.tag === 'h1' ? 'h1' : 'h2';
    const [brand = 'Tezos.Systems', ...trail] = head.strip || [];
    const strip = head.strip?.length
        ? `<div class="lb-system-strip"><span class="lb-system-brand">${escapeHtml(brand)}</span>${trail.map(item => `<span>${words(item)}</span>`).join('')}</div>` : '';
    // A chip that knows its words takes their width in the reader's own font, so
    // the title centred beside it is already where the finished chip leaves it.
    const chips = (layout.chips || []).map(([width, height, text, className]) => text
        ? `<span class="${escapeHtml(className)}" data-text-pending="true" aria-hidden="true"><span>${escapeHtml(text).replace('{age}', AGE)}</span></span>`
        : `<span class="chamber-frame-chip" data-text-pending="true" aria-hidden="true" style="width:${width}px;height:${height}px"></span>`).join('');
    // Room styles reach a header through its ancestors; they add no box here.
    const wrappers = head.wrappers || [];
    const open = wrappers.map(([id, className]) => `<div${id ? ` id="${escapeHtml(id)}"` : ''} class="${escapeHtml(className)}" style="display:contents">`).join('');
    const close = '</div>'.repeat(wrappers.length);
    return `<div class="chamber-frame-head" style="${place(layout.head)}">${open}<div class="${escapeHtml(head.className)}">${strip}
        <div class="chamber-title-row"><${tag} class="chamber-title"${head.titleId ? ` id="${escapeHtml(head.titleId)}"` : ''}${head.glyph ? ` data-glyph="${escapeHtml(head.glyph)}"` : ''}>${words(title || head.title)}</${tag}>${chips}</div>
        ${head.summary ? `<div class="chamber-proposal-info"><div class="${escapeHtml(head.summaryClass || 'proposal-name')}">${words(head.summary)}</div></div>` : ''}</div>${close}</div>`;
}

/**
 * @param {object} plan generated module from js/ui/chamber-plans/
 * @param {{ label?: string, title?: string }} options `label` is announced;
 *   `title` replaces a measured title that depends on what the source returns.
 *   `width` picks a layout ahead of time, for the frames built into room pages.
 */
export function chamberFrame(plan, { label = 'Loading', title = '', width } = {}) {
    const layout = layoutFor(plan, width);
    const boxes = layout?.boxes ? layout.boxes.split(';').map(box).join('') : '';
    return `<div class="chamber-frame" data-chamber-frame="${escapeHtml(plan?.key || '')}"${plan?.wayfinder ? ' data-site-wayfinder-native' : ''} aria-busy="true"${layout ? ` style="height:${layout.height}px"` : ''}>
        ${label ? `<p class="chamber-frame-status" role="status">${escapeHtml(label)}</p>` : ''}${layout ? header(plan.head, layout, title) : ''}<div aria-hidden="true">${boxes}</div>
    </div>`;
}

const viewPlans = new Map();

/**
 * The plan for the view a link opens. Until its file arrives the room holds the
 * shared header alone, never the shape of a different view; `ready` repaints.
 */
export function framePlanFor(plan, view, ready) {
    if (!plan?.views?.includes(view)) return plan;
    const key = `${plan.key}-${view}`;
    if (viewPlans.has(key)) return viewPlans.get(key);
    const header = { ...plan, at: Object.fromEntries(Object.entries(plan.at).map(([width, layout]) => [width, { ...layout, boxes: '' }])) };
    void import(`./chamber-plans/${key}.mjs`).then(module => viewPlans.set(key, module.default || plan), () => viewPlans.set(key, plan)).then(ready);
    return header;
}

/** Paint a frame into a room body and mark it so its header never fades twice. */
export function paintChamberFrame(body, plan, { view = '', ...options } = {}) {
    if (!body) return;
    body.innerHTML = chamberFrame(framePlanFor(plan, view, () => {
        const held = body.querySelector(':scope > .chamber-frame');
        if (held) held.outerHTML = chamberFrame(viewPlans.get(`${plan.key}-${view}`), options);
    }), options);
    body.dataset.chamberFramed = '';
}
