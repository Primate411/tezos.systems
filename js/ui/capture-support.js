/**
 * Adapts the document clone html2canvas 1.4.1 reads to what it can draw. The
 * live page and its stylesheets stay untouched.
 *
 * - It throws on modern CSS colors. Browsers serialize every computed
 *   color-mix() as color(srgb ...), so one themed element is enough to lose a
 *   whole capture. Those colors become rgba().
 * - It paints box shadows as solid bands around an element's content, or drops
 *   them, depending on scale. Shadows are removed.
 * - It copies ::before and ::after with the pixel sizes they had in the live
 *   page, then lays the clone out at another width. Their stylesheet sizes are
 *   restored so they follow the element they decorate.
 */

const MODERN_COLOR_RE = /(?<![\w-])(?:color-mix|color|oklab|oklch|lab|lch)\(/i;

// The color-bearing properties html2canvas parses. SVG paint is rasterized by
// the browser itself and needs no conversion.
const CAPTURE_COLOR_PROPERTIES = [
    'color',
    'background-color',
    'background-image',
    'border-top-color',
    'border-right-color',
    'border-bottom-color',
    'border-left-color',
    'text-shadow',
    'text-decoration-color',
    '-webkit-text-stroke-color'
];

const PSEUDO_TAG = 'html2canvaspseudoelement';
const PSEUDO_BEFORE_CLASS = '___html2canvas___pseudoelement_before';
const PSEUDO_GEOMETRY_PROPERTIES = ['width', 'height', 'top', 'right', 'bottom', 'left'];

const TRANSPARENT = 'rgba(0, 0, 0, 0)';
const colorCache = new Map();
let colorContext = null;

function getColorContext() {
    if (!colorContext) {
        const canvas = document.createElement('canvas');
        canvas.width = 1;
        canvas.height = 1;
        colorContext = canvas.getContext('2d', { willReadFrequently: true });
    }
    return colorContext;
}

function convertColor(color) {
    if (colorCache.has(color)) return colorCache.get(color);

    // Paint opaque and reattach alpha: faint tints lose their hue when read back
    // from premultiplied pixels.
    let alpha = 1;
    const opaque = /^color-mix/i.test(color)
        ? color
        : color.replace(/\s*\/\s*([\d.e+-]+)(%?)\s*\)$/i, (_, amount, percent) => {
            alpha = Number(amount) / (percent ? 100 : 1);
            return ')';
        });

    const ctx = getColorContext();
    ctx.fillStyle = '#000000';
    ctx.fillStyle = opaque;
    const parsed = ctx.fillStyle;
    ctx.fillStyle = '#ffffff';
    ctx.fillStyle = opaque;

    let converted = TRANSPARENT;
    if (ctx.fillStyle === parsed) {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillRect(0, 0, 1, 1);
        const [red, green, blue, paintedAlpha] = ctx.getImageData(0, 0, 1, 1).data;
        converted = `rgba(${red}, ${green}, ${blue}, ${Number((alpha * paintedAlpha / 255).toFixed(4))})`;
    }
    colorCache.set(color, converted);
    return converted;
}

/** Replace each modern color function in a computed value, however deeply its arguments nest. */
function convertCaptureColors(value, currentColor) {
    let output = '';
    let rest = value;
    let match;
    while ((match = MODERN_COLOR_RE.exec(rest))) {
        let end = match.index + match[0].length;
        for (let depth = 1; depth > 0 && end < rest.length; end += 1) {
            if (rest[end] === '(') depth += 1;
            else if (rest[end] === ')') depth -= 1;
        }
        const color = rest.slice(match.index, end).replace(/\bcurrentcolor\b/gi, currentColor);
        output += rest.slice(0, match.index) + convertColor(color);
        rest = rest.slice(end);
    }
    return output + rest;
}

/**
 * html2canvas hides the clone's own pseudo-elements with display: none, and an
 * undisplayed box computes to its stylesheet values instead of pixels.
 */
function getStylesheetGeometry(node, view) {
    const parent = node.parentElement;
    const isBefore = parent.firstChild === node && parent.classList.contains(PSEUDO_BEFORE_CLASS);
    const authored = view.getComputedStyle(parent, isBefore ? '::before' : '::after');
    if (authored.display !== 'none') return [];
    return PSEUDO_GEOMETRY_PROPERTIES.map((property) => [node, property, authored.getPropertyValue(property)]);
}

function prepareCaptureClone(clonedDocument, clonedElement) {
    const view = clonedDocument.defaultView;
    const updates = [];

    // Read everything before writing so each write does not restyle the clone.
    [clonedDocument.documentElement, clonedDocument.body, clonedElement, ...clonedElement.querySelectorAll('*')].forEach((node) => {
        if (!node?.style) return;
        const computed = view.getComputedStyle(node);
        if (node.localName === PSEUDO_TAG) updates.push(...getStylesheetGeometry(node, view));
        if (computed.boxShadow !== 'none') updates.push([node, 'box-shadow', 'none']);
        CAPTURE_COLOR_PROPERTIES.forEach((property) => {
            const value = computed.getPropertyValue(property);
            if (MODERN_COLOR_RE.test(value)) {
                updates.push([node, property, convertCaptureColors(value, computed.color)]);
            }
        });
    });

    updates.forEach(([node, property, value]) => {
        // A transition would hold the old value past html2canvas's read.
        node.style.setProperty('transition', 'none', 'important');
        node.style.setProperty(property, value, 'important');
    });
}

/** Prepare the clone for every html2canvas caller, after any onclone of its own. */
export function installCaptureSupport() {
    const render = window.html2canvas;
    if (typeof render !== 'function' || render.isCaptureReady) return;

    const renderPreparedClone = (element, options = {}) => render(element, {
        ...options,
        onclone: async (clonedDocument, clonedElement) => {
            await options.onclone?.(clonedDocument, clonedElement);
            prepareCaptureClone(clonedDocument, clonedElement);
        }
    });
    renderPreparedClone.isCaptureReady = true;
    window.html2canvas = renderPreparedClone;
}
