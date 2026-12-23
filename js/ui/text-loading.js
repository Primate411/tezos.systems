import { escapeHtml } from '../core/utils.js';

// Explicit request state only: never infer loading from a dash, zero, or error
// message. Callers retain last-good facts while background requests are pending.
export function setTextPending(element, pending) {
    if (!element) return;
    if (pending) {
        element.setAttribute('data-text-pending', 'true');
        element.setAttribute('aria-busy', 'true');
    } else {
        element.removeAttribute('data-text-pending');
        element.removeAttribute('aria-busy');
    }
}

export function setPendingFields(root, selector, pending) {
    root?.querySelectorAll(selector).forEach(element => setTextPending(element, pending));
}

export function loadingText(label = 'Loading data', text = 'Loading…') {
    return `<span class="text-loading-inline" data-text-pending="true" role="status" aria-label="${escapeHtml(label)}"><span aria-hidden="true">${escapeHtml(text)}</span></span>`;
}

export function loadingRows(label = 'Loading receipts', count = 3) {
    return `<div class="text-loading-rows" role="status" aria-label="${escapeHtml(label)}">${Array.from({ length: count }, () => '<div aria-hidden="true"><span data-text-pending="true">Pending receipt</span><span data-text-pending="true">Pending detail</span></div>').join('')}</div>`;
}

// A waiting card draws its finished layout with these in place of its facts.
export function pendingText(text) {
    return `<span data-text-pending="true" aria-hidden="true">${escapeHtml(text)}</span>`;
}

/** A failed first read leaves no slot looking as if it were still on its way. */
export function settlePendingText(root, text = '—') {
    root?.querySelectorAll('[data-text-pending]').forEach(element => {
        setTextPending(element, false);
        element.textContent = text;
    });
}
