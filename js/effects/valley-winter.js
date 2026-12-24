/**
 * The Valley's Snowy Wonderland: the moving sky, December 1 through January 7.
 *
 * css/valley-winter.css owns the landscape as vector art, so its edges stay
 * sharp on every screen and it is already there at first paint. This canvas
 * adds only what moves: stars, the moon and falling snow, all hard-edged and
 * drawn at the screen's own resolution. Never add glows, blurs or scenery
 * here; the dashboard is read directly in front of it.
 *
 * The network still drives the weather. Activity thickens the snowfall, staking
 * lights more stars, cycle progress carries the moon, and every new block sends
 * a gust through the flakes.
 */

import { TAU, ValleyEffect, clamp, lerp, seededRandom } from './valley-effects.js';

/** Sharp on a 3x phone; the pixel budget keeps large retina desktops cheap. */
const MAX_DPR = 3;
const PIXEL_BUDGET = 6_000_000;
const SNOW_LAYERS = [
    { count: 70, compactCount: 26, size: [0.7, 1.2], fall: 14, drift: 0.5, alpha: 0.6 },
    { count: 34, compactCount: 12, size: [1.3, 2.1], fall: 26, drift: 0.9, alpha: 0.85 }
];

function wrap(value, span) {
    return ((value % span) + span) % span;
}

class WinterValleyEffect extends ValleyEffect {
    constructor() {
        super();
        this.transparent = true;
        this.snow = [];
        this.stars = [];
        this.fallTravel = 0;
        this.windTravel = 0;
    }

    stop() {
        super.stop();
        this.snow = [];
        this.stars = [];
    }

    resize() {
        const pixels = Math.max(1, window.innerWidth * window.innerHeight);
        this.dprCap = Math.min(MAX_DPR, Math.sqrt(PIXEL_BUDGET / pixels));
        super.resize();
    }

    updateDebugState() {
        super.updateDebugState();
        if (!this.canvas) return;
        Object.assign(this.canvas.dataset, {
            valleySeason: 'winter',
            valleyDestination: 'open-snowfield',
            valleyBench: 'none',
            valleyFrontMountain: 'vector',
            valleyGrassProfile: 'snowfield',
            valleyFlakes: String(this.snow.reduce((sum, layer) => sum + layer.flakes.length, 0)),
            valleyStars: String(this.stars.length),
            valleyMoon: JSON.stringify(this.moonAt())
        });
    }

    buildScene() {
        const seed = ((Math.round(this.width) * 83492791) ^ (Math.round(this.height) * 29986577)) >>> 0;
        const random = seededRandom(seed);
        const compact = this.width < 640;
        this.snow = SNOW_LAYERS.map((layer) => ({
            ...layer,
            flakes: Array.from({ length: compact ? layer.compactCount : layer.count }, () => ({
                x: random(),
                y: random(),
                size: lerp(layer.size[0], layer.size[1], random()),
                speed: lerp(0.72, 1.28, random()),
                phase: random() * TAU,
                flutter: lerp(3, 12, random())
            }))
        }));
        this.stars = Array.from({ length: compact ? 46 : 120 }, () => ({
            x: random() * this.width,
            y: Math.pow(random(), 1.4) * this.height * 0.26,
            size: lerp(0.45, 1.1, random()),
            phase: random() * TAU,
            speed: lerp(0.4, 1.4, random()),
            rank: random()
        }));
    }

    drawScene(deltaMs, staticFrame) {
        const ctx = this.ctx;
        if (!ctx || !this.width || !this.height) return;
        this.settleTargets(deltaMs, staticFrame);
        const seconds = staticFrame ? 0 : deltaMs / 1000;
        // Integrate travel, so a change in wind bends the snow instead of jumping it.
        this.fallTravel += seconds;
        this.windTravel += seconds * (4 + (this.current.wind * 20) + (this.blockImpulse * 80));

        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        ctx.clearRect(0, 0, this.width, this.height);
        this.drawStars(ctx, this.sceneTime);
        this.drawMoon(ctx);
        this.drawSnowfall(ctx, this.sceneTime);
    }

    drawStars(ctx, time) {
        const lit = 0.45 + (this.current.stake * 0.55);
        ctx.fillStyle = '#E9F2FF';
        for (const star of this.stars) {
            if (star.rank > lit) continue;
            ctx.globalAlpha = 0.5 + (Math.sin((time * star.speed) + star.phase) * 0.3);
            ctx.beginPath();
            ctx.arc(star.x, star.y, star.size, 0, TAU);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
    }

    /** Open sky at every width: beside the header's controls, never behind them. */
    moonAt() {
        const { cycle } = this.current;
        // On the narrowest phones an open vote fills the row beside the protocol chip,
        // so the moon rides beside the title, below the price bar.
        if (this.width < 360) return { x: this.width - lerp(33, 20, cycle), y: 58, radius: 15 };
        if (this.width <= 800) return { x: this.width - lerp(48, 32, cycle), y: 162, radius: 15 };
        if (this.width < 1200) return { x: this.width * lerp(0.31, 0.35, cycle), y: 142, radius: 15 };
        return { x: this.width * lerp(0.31, 0.43, cycle), y: 144, radius: 20 };
    }

    drawMoon(ctx) {
        const { x, y, radius } = this.moonAt();
        ctx.fillStyle = '#F4F1E6';
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#D3D9E6';
        for (const [offsetX, offsetY, size] of [[-0.34, -0.22, 0.24], [0.26, 0.08, 0.19], [-0.1, 0.46, 0.15], [0.36, -0.46, 0.11]]) {
            ctx.beginPath();
            ctx.arc(x + (offsetX * radius), y + (offsetY * radius), size * radius, 0, TAU);
            ctx.fill();
        }
    }

    drawSnowfall(ctx, time) {
        const intensity = clamp(0.5 + (this.current.energy * 0.5));
        const spanX = this.width + 20;
        const spanY = this.height + 20;
        for (const layer of this.snow) {
            const visible = Math.ceil(layer.flakes.length * intensity);
            ctx.fillStyle = `rgba(244, 249, 255, ${layer.alpha})`;
            ctx.beginPath();
            for (const flake of layer.flakes.slice(0, visible)) {
                const x = wrap((flake.x * spanX) + (this.windTravel * layer.drift * flake.speed)
                    + (Math.sin((time * 0.7 * flake.speed) + flake.phase) * flake.flutter), spanX) - 10;
                const y = wrap((flake.y * spanY) + (this.fallTravel * layer.fall * flake.speed), spanY) - 10;
                ctx.moveTo(x + flake.size, y);
                ctx.arc(x, y, flake.size, 0, TAU);
            }
            ctx.fill();
        }
    }
}

export function createValleyEffect() {
    return new WinterValleyEffect();
}

export default createValleyEffect;
