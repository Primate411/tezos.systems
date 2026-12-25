import { readFileSync } from 'node:fs';
import { SITE_MAP, siteMapRelated } from './chamber-catalog.mjs';

// What a room is about, in the page itself: a search engine, a reader without
// JavaScript and a room that cannot open all get these words. An open room
// covers them.
const escape = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const sentence = value => { const text = String(value || '').trim(); return !text || /[.!?]$/.test(text) ? text : `${text}.`; };
const links = entries => entries.map(({ href, title }) => `<a href="${escape(href)}">${escape(title)}</a>`).join(' · ');
const wrap = parts => `<div class="standalone-page-summary">
                ${parts.filter(Boolean).join('\n                ')}
            </div>`;

export function renderRoomSummary(route) {
  const href = `/${route.canonicalSlug || route.slug}/`;
  const entry = SITE_MAP.find(candidate => candidate.href === href);
  return wrap([
    `<p>${escape(route.description)}</p>`,
    entry?.question && `<p><strong>${escape(entry.question)}</strong> ${escape(sentence(entry.detail))}</p>`,
    route.slug === 'anthology' && renderProtocolList(),
    entry && `<p>Related: ${links(siteMapRelated(entry.id).filter(item => item.id !== 'home'))}</p>`
  ]);
}

const day = value => new Date(`${value}T00:00:00Z`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });

export const protocolSlug = name => String(name || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const pathOf = protocol => `/anthology/${protocolSlug(protocol.name)}/`;

/** Every protocol, newest first, for the Anthology's own page. */
function renderProtocolList() {
  const { protocols } = JSON.parse(readFileSync(new URL('../../data/protocol-data.json', import.meta.url), 'utf8'));
  return `<ul>${protocols.reverse().map(protocol => `<li><a href="${pathOf(protocol)}">${escape(protocol.name)}</a>: ${escape(sentence(protocol.headline))}</li>`).join('')}</ul>`;
}

export function renderProtocolSummary(protocol, protocols) {
  const index = protocols.indexOf(protocol), before = protocols[index - 1], after = protocols[index + 1];
  const block = Number.isFinite(protocol.block) ? ` at block ${protocol.block.toLocaleString('en-US')}` : '';
  return wrap([
    `<p><strong>${escape(sentence(protocol.headline))}</strong> ${escape(protocol.name)} is Tezos protocol ${protocol.number}, activated on ${day(protocol.date)}${block}.</p>`,
    protocol.changes?.length && `<h2>What changed</h2>\n                <ul>${protocol.changes.map(change => `<li>${escape(change)}</li>`).join('')}</ul>`,
    protocol.debate && `<h2>The debate</h2>\n                <p>${escape(sentence(protocol.debate))}</p>`,
    `<p>${links([
      before && { href: pathOf(before), title: `Before: ${before.name}` },
      after && { href: pathOf(after), title: `After: ${after.name}` },
      { href: '/anthology/', title: 'All protocols' }
    ].filter(Boolean))}</p>`
  ]);
}
