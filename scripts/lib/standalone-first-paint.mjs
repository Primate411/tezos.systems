import fs from 'node:fs/promises';
import { CHAMBER_PLANS } from '../../js/ui/chamber-plans/index.mjs';

// The browser's own renderer, so a page and its room draw identical frames.
const read = file => fs.readFile(new URL(`../../${file}`, import.meta.url), 'utf8');
const escapeSource = (await read('js/core/utils.js')).match(/export (function escapeHtml\(str\) \{[\s\S]*?\n\})/)[1];
const frameSource = (await read('js/ui/chamber-frame.js')).replace(/^import \{ escapeHtml \}[^\n]+$/m, () => escapeSource);
const { chamberFrame } = await import(`data:text/javascript;base64,${Buffer.from(frameSource).toString('base64')}`);

// The first paint of a direct room link: the room's own window, already holding
// its measured shape, instead of an opening message and a footer. It uses the
// classes the room itself opens with, so its stylesheet gives both one geometry.
// Each entry: [overlay classes, dialog classes, body classes, plan when it is not the route's].
const LB = 'lb-overlay', MARKET = 'market-room-shell';
export const FIRST_PAINT_ROOMS = Object.freeze({
  capital: ['capital-overlay', `capital-content ${MARKET}`, 'capital-body market-room-body'],
  minerals: ['minerals-overlay', `minerals-content ${MARKET}`, 'minerals-body market-room-body'],
  metals: ['metals-overlay', `metals-content ${MARKET}`, 'metals-body market-room-body'],
  uranium: ['uranium-overlay', `uranium-content ${MARKET}`, 'uranium-body market-room-body'],
  ecosystem: ['ecosystem-overlay', 'ecosystem-content', 'ecosystem-body'],
  // The stage of the vote decides what this room holds and how it is titled.
  chamber: ['', '', 'chamber-body', { plan: 'chamber-proposals', headerOnly: true, title: { pending: 18 }, styles: { 'l1-proposals-css': 'governance-proposals' } }],
  l2chamber: [`${LB} etherlink-gov-overlay`, 'lb-content etherlink-gov-content', 'chamber-body lb-body etherlink-gov-body'],
  lb: [LB, 'lb-content', 'chamber-body lb-body'],
  maxis: ['maxis-overlay', 'maxis-content', 'chamber-body maxis-body'],
  tezosx: [`${LB} tezlink-overlay`, 'lb-content tezlink-content', 'chamber-body lb-body tezlink-body'],
  domains: [`${LB} tezos-domains-overlay`, 'lb-content tezos-domains-content', 'chamber-body lb-body tezos-domains-body'],
  tezoscrp: ['tezoscrp-overlay', 'tezoscrp-content', 'chamber-body tezoscrp-body'],
  tz4: [`${LB} tz4-overlay`, 'lb-content tz4-content', 'chamber-body lb-body tz4-body'],
  health: [`${LB} health-overlay`, 'lb-content health-content', 'chamber-body lb-body health-body'],
  pulse: [`${LB} network-pulse-overlay`, 'lb-content network-pulse-content', 'chamber-body lb-body network-pulse-body'],
  leaderboard: [`${LB} baker-directory-overlay`, 'lb-content baker-directory-content', 'chamber-body lb-body baker-directory-body chamber-room-scroll'],
  funding: ['funding-overlay', 'funding-content', 'chamber-body funding-body', { plan: 'funding-room' }],
  whales: ['whale-watch-overlay', 'whale-watch-content', 'whale-watch-body', { plan: 'whales-room' }],
  stake: ['staking-chamber-overlay', 'staking-chamber-content', 'chamber-body staking-chamber-body', { plan: 'stake-room' }],
  'ledger-flow': [`${LB} ledger-flow-overlay`, 'lb-content ledger-flow-content', 'chamber-body lb-body ledger-flow-body', { plan: 'ledger-room' }],
  anthology: ['protocol-history-overlay', 'protocol-history-content', 'chamber-body protocol-history-body', { plan: 'anthology-room', styles: { 'protocol-anthology-css': 'protocol-anthology' } }],
  history: ['history-overlay cycle-history-chamber', 'cycle-history-content', '', { plan: 'history-room' }]
});

// Tall enough for a large phone or desktop window; the rest is below the fold.
const FOLD = 1300;
const plans = new Map();
await Promise.all(Object.entries(FIRST_PAINT_ROOMS).map(async ([route, [, , , options]]) => {
  const key = options?.plan || route;
  if (!CHAMBER_PLANS[key]) throw new Error(`No measured plan for ${route}: ${key}`);
  plans.set(route, (await import(`../../js/ui/chamber-plans/${key}.mjs`)).default);
}));

// A long summary wraps by theme font on a phone, over the lines measured below it.
const PHONE_SUMMARY = 30;

/** Stylesheets a room needs before its first paint is final. */
// My Tezos has no frame here: its page already holds the real drawer.
export const firstPaintStyles = route => (route === 'my' ? { 'my-tezos-css': 'my-tezos' } : FIRST_PAINT_ROOMS[route]?.[3]?.styles || {});

function trimmed(plan, headerOnly) {
  const at = Object.fromEntries(Object.entries(plan.at).map(([width, layout]) => [width, {
    ...layout,
    boxes: headerOnly ? '' : layout.boxes.split(';').filter(token => Number(token.slice(1).split(',')[1]) < FOLD).join(';')
  }]));
  // Three copies of one heading: none may own the room's id or be announced.
  return { ...plan, wayfinder: false, head: plan.head && { ...plan.head, titleId: '', tag: 'div' }, at };
}

/** Markup for one room, or '' where the page already holds its real content. */
export function renderFirstPaint(route, { child = false } = {}) {
  const room = FIRST_PAINT_ROOMS[route], plan = plans.get(route);
  if (!room || !plan) return '';
  const [overlay, dialog, body, { headerOnly = false, title = '' } = {}] = room;
  const shape = trimmed(plan, headerOnly || child);
  const scroll = body.includes('chamber-room-scroll') ? '' : ' chamber-room-scroll';
  const narrow = shape.head?.summary?.length > PHONE_SUMMARY ? { ...shape, head: { ...shape.head, summary: '' } } : shape;
  const frames = [390, 820, 1440].map(width => `<div class="chamber-first-paint-${width}">${chamberFrame(width === 390 ? narrow : shape, { width, title, label: '' }).replace(/>\s+</g, '><')}</div>`).join('\n                    ');
  return `<div class="modal-overlay chamber-overlay ${overlay} active chamber-shell-normalized chamber-first-paint" data-chamber-first-paint>
            <div class="modal-content modal-large chamber-content ${dialog} chamber-room-shell${scroll}" data-room-size="standard">
                <a class="modal-close chamber-close" href="/" aria-label="Return to Tezos Systems">&times;</a>
                <div class="${body}" aria-hidden="true" data-chamber-framed>
                    ${frames}
                </div>
            </div>
        </div>`;
}
