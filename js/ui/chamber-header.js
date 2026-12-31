/**
 * The shared Chamber header: one quiet line with the room's glyph and name, a
 * status only when it changes how the room reads, and the reading's clock. The
 * large answer under it comes from renderChamberVerdict, so the header never
 * repeats it with a trail or a subtitle. Text fields are escaped; `chips`,
 * `meta` and `actions` are trusted renderer markup so rooms can keep live ids.
 */
import { escapeHtml } from '../core/utils.js';

const CHIP_TONES = new Set(['live', 'current', 'historical']);

/**
 * A status chip in the title row; tone follows the existing badge palette.
 * `widest` names the longest label this chip switches to: the chip always holds
 * that width, so the centred title beside it never moves when the state changes.
 */
export function renderChamberChip(label, { tone = 'current', id = '', className = '', widest = '' } = {}) {
    const toneClass = CHIP_TONES.has(tone) ? tone : 'current';
    return `<span class="chamber-badge ${toneClass}${className ? ` ${escapeHtml(className)}` : ''}"${id ? ` id="${escapeHtml(id)}"` : ''}${widest ? ` data-widest="${escapeHtml(widest)}"` : ''}>${escapeHtml(label)}</span>`;
}

export function renderChamberHeader({
    room,
    glyph = '',
    title,
    titleId = '',
    titleTag = 'h2',
    chips = '',
    meta = '',
    metaId = '',
    actions = '',
    className = ''
}) {
    const tag = titleTag === 'h1' ? 'h1' : 'h2';
    return `<header class="chamber-header lb-header chamber-house-header${className ? ` ${escapeHtml(className)}` : ''}" data-chamber-header="${escapeHtml(room)}" data-quiet-key="${escapeHtml(room)}-header">
        <div class="chamber-title-row"><${tag} class="chamber-title"${titleId ? ` id="${escapeHtml(titleId)}"` : ''}${glyph ? ` data-glyph="${escapeHtml(glyph)}"` : ''}>${escapeHtml(title)}</${tag}>${chips}${meta ? `<div class="proposal-hash chamber-header-meta"${metaId ? ` id="${escapeHtml(metaId)}"` : ''}>${meta}</div>` : ''}</div>
        ${actions ? `<div class="chamber-header-actions">${actions}</div>` : ''}
    </header>`;
}
