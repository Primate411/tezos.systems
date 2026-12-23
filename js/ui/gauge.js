/**
 * Staking Target Gauge - Semi-circular gauge showing staking progress toward 50% target
 * ES Module - Add <script type="module" src="gauge.js"></script> to index.html
 */

import { getPaletteTheme } from './theme.js';

const TARGET = 50; // 50% staking target

function getThemeColors() {
    const theme = getPaletteTheme(document.body.getAttribute('data-theme') || 'default');
    switch (theme) {
        case 'clean':
            return {
                textColor: '#1e2022',
                subColor: 'rgba(0,0,0,0.45)',
                bgArc: 'rgba(0,0,0,0.08)',
                tickColor: 'rgba(0,0,0,0.15)',
                lowColor: { r: 220, g: 50, b: 50 },
                highColor: { r: 5, g: 132, b: 195 }, // #0784c3
                glowEnabled: false,
                font: "-apple-system, BlinkMacSystemFont, 'Inter', sans-serif",
            };
        case 'dark':
            return {
                textColor: '#E8E8E8',
                subColor: 'rgba(255,255,255,0.35)',
                bgArc: 'rgba(255,255,255,0.06)',
                tickColor: 'rgba(255,255,255,0.1)',
                lowColor: { r: 180, g: 180, b: 180 },
                highColor: { r: 232, g: 232, b: 232 },
                glowEnabled: false,
                font: "-apple-system, BlinkMacSystemFont, 'Inter', sans-serif",
            };
        case 'matrix':
            return {
                textColor: '#00ff00',
                subColor: 'rgba(255,255,255,0.45)',
                bgArc: 'rgba(255,255,255,0.06)',
                tickColor: 'rgba(255,255,255,0.15)',
                lowColor: { r: 220, g: 30, b: 30 },
                highColor: { r: 0, g: 220, b: 80 },
                glowEnabled: true,
                font: "'Orbitron', monospace",
            };
        case 'void':
            return {
                textColor: '#a78bfa',
                subColor: 'rgba(255,255,255,0.45)',
                bgArc: 'rgba(255,255,255,0.06)',
                tickColor: 'rgba(255,255,255,0.15)',
                lowColor: { r: 220, g: 30, b: 30 },
                highColor: { r: 139, g: 92, b: 246 },
                glowEnabled: true,
                font: "'Orbitron', monospace",
            };
        case 'ember':
            return {
                textColor: '#ff9f43',
                subColor: 'rgba(255,255,255,0.45)',
                bgArc: 'rgba(255,255,255,0.06)',
                tickColor: 'rgba(255,255,255,0.15)',
                lowColor: { r: 220, g: 30, b: 30 },
                highColor: { r: 255, g: 159, b: 67 },
                glowEnabled: true,
                font: "'Orbitron', monospace",
            };
        case 'signal':
            return {
                textColor: '#00ffc8',
                subColor: 'rgba(255,255,255,0.45)',
                bgArc: 'rgba(255,255,255,0.06)',
                tickColor: 'rgba(255,255,255,0.15)',
                lowColor: { r: 220, g: 30, b: 30 },
                highColor: { r: 0, g: 255, b: 200 },
                glowEnabled: true,
                font: "'Orbitron', monospace",
            };
        case 'bubblegum':
            return {
                textColor: '#FF85C8',
                subColor: 'rgba(160,125,181,0.6)',
                bgArc: 'rgba(255,105,180,0.08)',
                tickColor: 'rgba(255,105,180,0.15)',
                lowColor: { r: 255, g: 94, b: 138 },
                highColor: { r: 255, g: 105, b: 180 },
                glowEnabled: true,
                font: "'Orbitron', monospace",
            };
        case 'valley':
            return {
                textColor: '#F3C47A',
                subColor: 'rgba(225,204,163,0.68)',
                bgArc: 'rgba(255,244,214,0.09)',
                tickColor: 'rgba(231,182,108,0.2)',
                lowColor: { r: 240, g: 140, b: 114 },
                highColor: { r: 231, g: 182, b: 108 },
                glowEnabled: true,
                font: "'Nunito', sans-serif",
            };
        case 'valley-winter':
            return {
                textColor: '#CFE8FF',
                subColor: 'rgba(198,216,240,0.72)',
                bgArc: 'rgba(214,232,255,0.1)',
                tickColor: 'rgba(168,216,255,0.22)',
                lowColor: { r: 255, g: 139, b: 139 },
                highColor: { r: 168, g: 216, b: 255 },
                glowEnabled: true,
                font: "'Nunito', sans-serif",
            };
        case 'aurora':
            return {
                textColor: '#8FE9DC',
                subColor: 'rgba(170,184,236,0.5)',
                bgArc: 'rgba(124,140,255,0.08)',
                tickColor: 'rgba(124,140,255,0.15)',
                lowColor: { r: 244, g: 114, b: 182 },
                highColor: { r: 64, g: 224, b: 200 },
                glowEnabled: true,
                font: "'Orbitron', monospace",
            };
        default:
            return {
                textColor: '#00d4ff',
                subColor: 'rgba(255,255,255,0.45)',
                bgArc: 'rgba(255,255,255,0.06)',
                tickColor: 'rgba(255,255,255,0.15)',
                lowColor: { r: 220, g: 30, b: 30 },
                highColor: { r: 0, g: 212, b: 255 },
                glowEnabled: true,
                font: "'Orbitron', monospace",
            };
    }
}

function lerpColor(from, to, t) {
    return {
        r: Math.round(from.r + (to.r - from.r) * t),
        g: Math.round(from.g + (to.g - from.g) * t),
        b: Math.round(from.b + (to.b - from.b) * t),
    };
}

function drawGauge(canvas, ratio, animated = true) {
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.scale(dpr, dpr);

    const cx = w / 2;
    const isSmall = w < 150;
    const cy = isSmall ? h * 0.82 : h * 0.65;
    const radius = isSmall ? Math.min(w, h) * 0.65 : Math.min(w, h) * 0.48;
    const lineWidth = radius * 0.18;
    const progress = Math.min(ratio / TARGET, 1); // 0..1 toward target
    const startAngle = Math.PI;
    const endAngle = 2 * Math.PI;

    const tc = getThemeColors();

    function render(t) {
        ctx.clearRect(0, 0, w, h);

        // Background arc
        ctx.beginPath();
        ctx.arc(cx, cy, radius, startAngle, endAngle);
        ctx.strokeStyle = tc.bgArc;
        ctx.lineWidth = lineWidth;
        ctx.lineCap = 'round';
        ctx.stroke();

        // Tick marks at 10% intervals (0%, 10%, 20%, 30%, 40%, 50%)
        for (let i = 0; i <= 5; i++) {
            const tickProgress = (i * 10) / TARGET;
            const angle = startAngle + (endAngle - startAngle) * Math.min(tickProgress, 1);
            const inner = radius - lineWidth / 2 - 4;
            const outer = radius - lineWidth / 2 - 10;
            ctx.beginPath();
            ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
            ctx.lineTo(cx + Math.cos(angle) * outer, cy + Math.sin(angle) * outer);
            ctx.strokeStyle = tc.tickColor;
            ctx.lineWidth = 1.5;
            ctx.lineCap = 'round';
            ctx.stroke();
        }

        // Progress arc
        if (t > 0) {
            const currentColor = lerpColor(tc.lowColor, tc.highColor, t * progress);
            const sweepAngle = startAngle + (endAngle - startAngle) * progress * t;

            ctx.save();
            if (tc.glowEnabled) {
                ctx.shadowColor = `rgba(${currentColor.r},${currentColor.g},${currentColor.b},0.5)`;
                ctx.shadowBlur = 18;
            }
            ctx.beginPath();
            ctx.arc(cx, cy, radius, startAngle, sweepAngle);
            ctx.strokeStyle = `rgb(${currentColor.r},${currentColor.g},${currentColor.b})`;
            ctx.lineWidth = lineWidth;
            ctx.lineCap = 'round';
            ctx.stroke();
            ctx.restore();
        }

        // Center text
        const displayRatio = (ratio * t).toFixed(1);

        // Large percentage
        ctx.font = `700 ${radius * 0.38}px ${tc.font}`;
        ctx.fillStyle = tc.textColor;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${displayRatio}%`, cx, cy - radius * 0.08);

        // Subtitle
        const subSize = isSmall ? radius * 0.2 : radius * 0.13;
        ctx.font = `400 ${subSize}px ${tc.font}`;
        ctx.fillStyle = tc.subColor;
        ctx.fillText(`of ${TARGET}% target`, cx, cy + radius * 0.18);

        // Label removed — now an HTML element above canvas
    }

    if (animated) {
        let start = null;
        const duration = 1200;
        function step(ts) {
            if (!start) start = ts;
            const elapsed = ts - start;
            const t = Math.min(elapsed / duration, 1);
            const eased = 1 - Math.pow(1 - t, 3); // ease-out cubic
            render(eased);
            if (t < 1) requestAnimationFrame(step);
        }
        requestAnimationFrame(step);
    } else {
        render(1);
    }
}

function getStakingRatio() {
    const el = document.getElementById('staking-ratio-front');
    if (!el) return null;
    const text = el.textContent.trim();
    const match = text.match(/([\d.]+)/);
    return match ? parseFloat(match[1]) : null;
}

function initGauge() {
    const canvas = document.getElementById('staking-gauge-canvas');
    if (!canvas) return;

    let lastRatio = null;
    let hasAnimated = false;

    function update(animate) {
        const ratio = getStakingRatio();
        if (ratio === null || ratio === lastRatio) return;
        lastRatio = ratio;
        drawGauge(canvas, ratio, animate && !hasAnimated);
        hasAnimated = true;
        // Keep hidden stat-value in sync for share system
        const valEl = document.getElementById('stake-o-meter-value');
        if (valEl) valEl.textContent = ratio.toFixed(1) + '%';
    }

    // Observe for value changes
    const target = document.getElementById('staking-ratio-front');
    if (target) {
        const observer = new MutationObserver(() => update(true));
        observer.observe(target, { childList: true, characterData: true, subtree: true });
    }

    // Also handle theme changes
    const themeObserver = new MutationObserver(() => {
        if (lastRatio !== null) drawGauge(canvas, lastRatio, false);
    });
    themeObserver.observe(document.body, { attributes: true, attributeFilter: ['data-theme'] });

    // Resize
    let resizeTimer;
    window.addEventListener('resize', () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
            if (lastRatio !== null) drawGauge(canvas, lastRatio, false);
        }, 200);
    });

    // Initial draw attempt
    update(true);

    // Retry if data not loaded yet
    if (lastRatio === null) {
        const interval = setInterval(() => {
            update(true);
            if (lastRatio !== null) clearInterval(interval);
        }, 500);
        setTimeout(() => clearInterval(interval), 30000);
    }
}

// Init on DOM ready — share handled by share.js (same as other stat-cards)
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { initGauge(); });
} else {
    initGauge();
}
