/**
 * Shared accessibility wiring for Chamber launch cards and modal dialogs.
 */

import { activateOverlayDialog, deactivateOverlayDialog } from './overlay-stack.js';
import { startChamberReading, stopChamberReading } from './chamber-reading.js';

const launcherOpens = new WeakMap();
// A card can repaint its preview while its room is open, which replaces the
// Open button that held focus. Remember the card, never the exact button.
const roomLaunchCards = new WeakMap();
let pendingLaunchCardId = '';
// The Open button a keyboard reader is on, so arriving data can hand it on.
let focusedOpenButton = null;
const roomVisibility = new Map();
const roomControls = new WeakSet();

// Only direct tab actions restore a previous view. Polling and reconciliation
// never run this path, and every restore completes before the next paint.
function bindRoomControls(dialog) {
    if (roomControls.has(dialog)) return;
    roomControls.add(dialog);
    const positions = new Map();
    // A visible edge cue distinguishes a clipped rail from its final choice.
    // It follows actual overflow, including replacement tablists and resizes.
    let railFrame = 0;
    // A direct link can open on a tab past the edge. Reveal it once per rail;
    // after that the rail belongs to the reader.
    const revealedRails = new WeakSet();
    const refreshRailCues = () => {
        if (railFrame) return;
        railFrame = requestAnimationFrame(() => {
            railFrame = 0;
            if (!dialog.closest('.active') || document.visibilityState !== 'visible') return;
            for (const rail of dialog.querySelectorAll('.chamber-tabs, .market-room-tabs, .whale-watch-tabs, .ecosystem-tabs, .network-pulse-nav, .tezoscrp-tabs, .minerals-filter-rail')) {
                rail.dataset.quietOverflowEnd = String(rail.scrollWidth - rail.clientWidth - rail.scrollLeft > 2);
                const selected = rail.querySelector('[role="tab"][aria-selected="true"]');
                if (selected && rail.clientWidth && !revealedRails.has(rail)) {
                    revealedRails.add(rail);
                    // A tab that is only trimmed already reads as selected; moving would hide its neighbours.
                    const tab = selected.getBoundingClientRect(), view = rail.getBoundingClientRect(), middle = (tab.left + tab.right) / 2;
                    if (middle < view.left || middle > view.right) {
                        revealChamberTab(selected);
                        rail.dataset.quietOverflowEnd = String(rail.scrollWidth - rail.clientWidth - rail.scrollLeft > 2);
                    }
                }
            }
            syncChamberExit(dialog);
        });
    };
    new ResizeObserver(refreshRailCues).observe(dialog);
    new MutationObserver(refreshRailCues).observe(dialog, { childList: true, subtree: true });
    dialog.addEventListener('scroll', refreshRailCues, true);
    dialog.addEventListener('focusin', refreshRailCues);
    document.addEventListener('visibilitychange', refreshRailCues);
    refreshRailCues();
    const rememberView = (event) => {
        const tab = event.target.closest?.('[role="tab"]');
        const rail = tab?.closest('[role="tablist"]');
        if (!rail || !dialog.contains(rail)) return;
        if (event.type === 'keydown' && !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
        const selected = rail.querySelector('[aria-selected="true"]');
        if (!selected?.id) return;
        const railIndex = [...dialog.querySelectorAll('[role="tablist"]')].indexOf(rail);
        const scroll = getChamberScrollContainer(dialog);
        positions.set(selected.id, scroll.scrollTop);
        queueMicrotask(() => {
            const currentRail = dialog.querySelectorAll('[role="tablist"]')[railIndex];
            const next = currentRail?.querySelector('[aria-selected="true"]');
            if (!next?.id || next.id === selected.id) return;
            if (positions.has(next.id)) scroll.scrollTop = positions.get(next.id);
            focusChamberTab(next);
        });
    };
    dialog.addEventListener('click', rememberView, true);
    dialog.addEventListener('keydown', rememberView, true);
    dialog.addEventListener('click', event => {
        const button = event.target.closest?.('[data-chamber-scroll-to]');
        if (!button || !dialog.contains(button)) return;
        const target = dialog.querySelector(`#${CSS.escape(button.dataset.chamberScrollTo)}`);
        if (!target) return;
        const scroll = getChamberScrollContainer(dialog);
        scroll.scrollTop += target.getBoundingClientRect().top - scroll.getBoundingClientRect().top - 62;
        target.tabIndex = -1;
        target.focus({ preventScroll: true });
    });
}

/** One room's page-scroll lock. Each room restores exactly what it found. */
export function createPageScrollLock() {
    let saved = null;
    return {
        lock() {
            if (saved) return;
            const elements = [document.body, document.documentElement];
            saved = elements.map(element => element.style.overflow);
            elements.forEach(element => { element.style.overflow = 'hidden'; });
        },
        unlock() {
            if (!saved) return;
            document.body.style.overflow = saved[0];
            document.documentElement.style.overflow = saved[1];
            saved = null;
        }
    };
}

/** An open room owns its catch-up even when its dashboard tile never existed. */
export function bindChamberVisibility(overlayId, refresh) {
    if (roomVisibility.has(overlayId)) return;
    roomVisibility.set(overlayId, refresh);
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible' || !document.getElementById(overlayId)?.classList.contains('active')) return;
        Promise.resolve().then(refresh).catch(error => console.warn('Chamber catch-up unavailable:', error));
    });
}
const CHAMBER_SHELL_EXCLUSIONS = new Set(['release-radar-overlay', 'ctez-overlay']);
// Every room shares the Network Health frame: one width, one exit position.
const CHAMBER_ROOM_SIZE = 'standard';
const CHAMBER_INTERACTIVE_SELECTOR = [
    'a[href]',
    'button',
    'input',
    'select',
    'textarea',
    'summary',
    '[role="button"]',
    '[contenteditable="true"]',
    '.card-tooltip'
].join(',');

export function getChamberScrollContainer(element) {
    const dialog = element.closest('.chamber-content') || element;
    if (dialog.matches('.market-room-shell, .whale-watch-content, .ecosystem-content')) return dialog;
    const candidates = [dialog, ...dialog.querySelectorAll(':scope > .chamber-body, :scope > [class$="-body"]')];
    return candidates.find((element) => ['auto', 'scroll'].includes(getComputedStyle(element).overflowY)) || dialog;
}

/**
 * Mark a scrolled room so its exit band turns opaque. The exit offset uses
 * the same responsive CSS tokens as the room padding; it never waits for a
 * JavaScript measurement to catch up after layout.
 */
function syncChamberExit(dialog) {
    if (!dialog.classList.contains('chamber-room-shell')) return;
    const scrolled = String(getChamberScrollContainer(dialog).scrollTop > 4);
    if (dialog.dataset.chamberScrolled !== scrolled) dialog.dataset.chamberScrolled = scrolled;
}

function normalizeChamberShell(overlay, dialog) {
    if (!overlay.classList.contains('chamber-overlay')
        || [...CHAMBER_SHELL_EXCLUSIONS].some((className) => overlay.classList.contains(className))) return;

    const roomSize = CHAMBER_ROOM_SIZE;
    overlay.classList.add('chamber-shell-normalized');
    dialog.classList.add('chamber-room-shell');
    dialog.dataset.roomSize = roomSize;
    syncChamberExit(dialog);

    const scrollContainer = getChamberScrollContainer(dialog);
    const basePaddingBottom = getComputedStyle(scrollContainer).paddingBottom || '0px';
    scrollContainer.classList.add('chamber-room-scroll');
    if (!scrollContainer.style.getPropertyValue('--chamber-room-base-padding-bottom')) {
        scrollContainer.style.setProperty('--chamber-room-base-padding-bottom', basePaddingBottom);
    }

    document.dispatchEvent(new CustomEvent('tezos:chamber-dialog-active', {
        detail: { overlay, dialog, scrollContainer, roomSize }
    }));
}

function ensureLauncherTitle(card, titleSelector, fallbackId) {
    const title = card.querySelector(titleSelector || 'h1, h2, h3, .stat-label');
    if (!title) return '';
    title.classList.add('chamber-entry-title');
    if (!title.id) title.id = fallbackId;
    return title.id;
}

function ensureOpenButton(card, label) {
    window.syncChamberEntryFooters?.(card.parentElement || document);
    let cue = card.querySelector('.chamber-entry-footer > .chamber-expand-cue');
    if (!cue) return null;

    if (cue.tagName !== 'BUTTON') {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = cue.className;
        button.innerHTML = cue.innerHTML;
        cue.replaceWith(button);
        cue = button;
    }
    cue.type = 'button';
    cue.removeAttribute('aria-hidden');
    cue.setAttribute('aria-label', label);
    cue.title = label;
    return cue;
}

export function findChamberLauncher(cardSelector) {
    return document.querySelector(cardSelector)?.querySelector('.chamber-expand-cue') || null;
}

/**
 * Restore focus after a user-selected Chamber tab re-renders its tablist, then
 * reveal that tab inside a horizontally scrolling rail without moving the
 * room's vertical reading position.
 */
export function focusChamberTab(tab) {
    if (!(tab instanceof HTMLElement)) return;
    tab.focus({ preventScroll: true });
    revealChamberTab(tab);
}

/** Bring a tab into its rail's visible part without moving the page. */
function revealChamberTab(tab) {
    const tablist = tab.closest('[role="tablist"]');
    if (!(tablist instanceof HTMLElement)) return;
    const tabBounds = tab.getBoundingClientRect();
    const listBounds = tablist.getBoundingClientRect();
    const inset = tablist.dataset.quietOverflowEnd === 'true' ? 24 : 4;
    if (tabBounds.left < listBounds.left + inset) {
        tablist.scrollLeft += tabBounds.left - listBounds.left - inset;
    } else if (tabBounds.right > listBounds.right - inset) {
        tablist.scrollLeft += tabBounds.right - listBounds.right + inset;
    }
}

function launchFromCard(card) {
    pendingLaunchCardId = card.id;
    launcherOpens.get(card)?.();
}

/**
 * Make a Chamber card a labelled article whose quiet surface and explicit
 * native Open action launch the room. Nested controls retain their own action.
 */
export function wireChamberLauncher(card, {
    open,
    label,
    titleSelector = 'h1, h2, h3, .stat-label'
} = {}) {
    if (!card || typeof open !== 'function') return null;

    const titleId = ensureLauncherTitle(card, titleSelector, `${card.id || card.dataset.stat || 'chamber'}-title`);
    card.setAttribute('role', 'article');
    if (titleId) card.setAttribute('aria-labelledby', titleId);
    else card.setAttribute('aria-label', label);
    card.removeAttribute('tabindex');
    card.removeAttribute('title');
    card.style.cursor = 'pointer';
    card.classList.add('chamber-entry-launcher');
    launcherOpens.set(card, open);

    if (card.dataset.chamberSurfaceWired !== '1') {
        card.dataset.chamberSurfaceWired = '1';
        card.addEventListener('click', (event) => {
            if (event.defaultPrevented) return;
            const target = event.target instanceof Element ? event.target : null;
            if (!target || target.closest(CHAMBER_INTERACTIVE_SELECTOR)) return;
            launchFromCard(card);
        });
    }

    const button = ensureOpenButton(card, label);
    if (!button) return null;
    if (button.dataset.chamberOpenWired !== '1') {
        button.dataset.chamberOpenWired = '1';
        button.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            launchFromCard(card);
        });
        button.addEventListener('focus', () => { focusedOpenButton = { button, cardId: card.id }; });
        // Removing a focused button blurs it first, so the claim outlives the blur
        // by exactly the script that is rebuilding the card.
        button.addEventListener('blur', () => queueMicrotask(() => {
            if (focusedOpenButton?.button === button) focusedOpenButton = null;
        }));
    }
    // Rebuilding a card's front takes its focused button away. Only then, and only
    // while nothing else has taken the focus, does the new one inherit it.
    if (focusedOpenButton?.cardId === card.id && !focusedOpenButton.button.isConnected
        && (!document.activeElement || document.activeElement === document.body)) {
        button.focus({ preventScroll: true });
    }
    return button;
}

/**
 * Activate an existing Chamber overlay as a keyboard-contained modal dialog.
 */
export function activateChamberDialog(overlay, {
    close,
    dialogSelector = '[role="dialog"], .chamber-content',
    titleId = '',
    label = '',
    initialFocusSelector = '.chamber-close',
    restoreFocusSelector = '',
    lockScroll = false
} = {}) {
    if (!overlay || typeof close !== 'function') return;
    const dialog = overlay.querySelector(dialogSelector);
    if (!dialog) return;

    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('tabindex', '-1');
    if (titleId) dialog.setAttribute('aria-labelledby', titleId);
    if (label) dialog.setAttribute('aria-label', label);
    normalizeChamberShell(overlay, dialog);
    bindRoomControls(dialog);
    if (pendingLaunchCardId) roomLaunchCards.set(overlay, pendingLaunchCardId);
    pendingLaunchCardId = '';
    activateOverlayDialog(overlay, {
        close,
        dialogSelector: dialog,
        titleId,
        label,
        initialFocusSelector,
        restoreFocusTarget: () => restoreFocusSelector
            ? findChamberLauncher(restoreFocusSelector) || document.querySelector(restoreFocusSelector)
            : document.getElementById(roomLaunchCards.get(overlay) || '')?.querySelector('.chamber-expand-cue') || null,
        // Most Chambers retain their established per-feature scroll lock.
        // New or migrated rooms can opt into the shared stack's ownership.
        lockScroll
    });
    startChamberReading(dialog);
}

/**
 * Deactivate a Chamber dialog and return focus to the control that opened it.
 */
export function deactivateChamberDialog(overlay, { restoreFocus = true } = {}) {
    if (!overlay) return;
    stopChamberReading(overlay.matches('[role="dialog"]') ? overlay : overlay.querySelector('[role="dialog"]'));
    deactivateOverlayDialog(overlay, { restoreFocus });
}

/** A standalone owner may retain the room while preparing its dashboard exit. */
export function requestChamberClose(overlay) {
    return !overlay?.matches('.active, .open') || document.dispatchEvent(new CustomEvent('tezos:chamber-before-close', {
        cancelable: true, detail: { overlay }
    }));
}
