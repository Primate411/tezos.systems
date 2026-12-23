/**
 * The Valley's Snowy Wonderland, painted from December 1 through January 7.
 *
 * It is the meadow's own valley at blue hour: the same ridges, path, bench and
 * trees, now under snow. Snow stays in blue shadow rather than daylight white,
 * because the dashboard's light text is read directly over it.
 *
 * The network still drives the weather. Activity thickens the snowfall and the
 * aurora, staking lights more bulbs on the great fir, cycle progress carries the
 * moon, and every new block sends a gust across the drifts and a wave of light
 * up the tree. Still scenery is painted once per resize; only light, trees and
 * falling snow are drawn each frame.
 */

import { TAU, ValleyEffect, clamp, lerp, seededRandom } from './valley-effects.js';

/** Overscan on every cached layer, so the drifting camera never finds an edge. */
const BLEED = 40;
const SNOW_LAYERS = [
    { name: 'far', count: 170, compactCount: 80, size: [0.7, 1.5], fall: 15, drift: 0.5, alpha: 0.58 },
    { name: 'middle', count: 105, compactCount: 44, size: [1.3, 2.7], fall: 29, drift: 0.85, alpha: 0.66 },
    { name: 'near', count: 30, compactCount: 11, size: [3.2, 7], fall: 52, drift: 1.35, alpha: 0.42 }
];
const BULB_COLORS = ['#FFD68A', '#FF8B8B', '#A8D8FF', '#8FE3B8', '#FFD68A', '#5B9BFF'];

function createLayer(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(width));
    canvas.height = Math.max(1, Math.ceil(height));
    return { canvas, ctx: canvas.getContext('2d') };
}

/** A soft radial light, tinted once and then stamped at any size. */
function createGlow(rgb, core = 0.9) {
    const { canvas, ctx } = createLayer(64, 64);
    const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    glow.addColorStop(0, `rgba(${rgb}, ${core})`);
    glow.addColorStop(0.18, `rgba(${rgb}, ${core * 0.55})`);
    glow.addColorStop(0.5, `rgba(${rgb}, ${core * 0.14})`);
    glow.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 64, 64);
    return canvas;
}

function hexToRgb(hex) {
    return [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16)).join(', ');
}

function wrap(value, span) {
    return ((value % span) + span) % span;
}

function cubic(a, b, c, d, t) {
    const inverse = 1 - t;
    return (inverse ** 3 * a) + (3 * inverse * inverse * t * b) + (3 * inverse * t * t * c) + (t ** 3 * d);
}

class WinterValleyEffect extends ValleyEffect {
    constructor() {
        super();
        this.snow = [];
        this.bulbs = [];
        this.lanterns = [];
        this.glints = [];
        this.tufts = [];
        this.stars = [];
        this.cabins = [];
        this.frameFirs = [];
        this.sprites = null;
        this.skyLayer = null;
        this.landLayer = null;
        this.propLayer = null;
        this.auroraLayer = null;
        this.fallTravel = 0;
        this.windTravel = 0;
        this.blockGlow = 0;
    }

    stop() {
        super.stop();
        this.snow = [];
        this.bulbs = [];
        this.lanterns = [];
        this.glints = [];
        this.tufts = [];
        this.stars = [];
        this.cabins = [];
        this.frameFirs = [];
        this.sprites = null;
        this.skyLayer = null;
        this.landLayer = null;
        this.propLayer = null;
        this.auroraLayer = null;
    }

    handleBlockPulse() {
        this.blockGlow = 1;
        super.handleBlockPulse();
    }

    updateDebugState() {
        super.updateDebugState();
        if (!this.canvas) return;
        this.canvas.dataset.valleySeason = 'winter';
        this.canvas.dataset.valleyGrassProfile = 'snowfield';
        this.canvas.dataset.valleyFlakes = String(this.snow.reduce((sum, layer) => sum + layer.flakes.length, 0));
        this.canvas.dataset.valleyBulbs = String(this.bulbs.length);
        this.canvas.dataset.valleyTrees = String(this.trees.length);
    }

    // --- Scene ----------------------------------------------------------------

    buildScene() {
        // The meadow lays out the land first, so every tree keeps its place.
        super.buildScene();
        const seed = ((Math.round(this.width) * 83492791) ^ (Math.round(this.height) * 29986577)) >>> 0;
        const random = seededRandom(seed);
        const compact = this.width < 640;

        this.sprites ??= {
            firs: Array.from({ length: 4 }, (_value, index) => this.paintFir(seededRandom(7919 * (index + 3)))),
            duskFirs: [],
            warm: createGlow('255, 190, 104', 1),
            cool: createGlow('206, 228, 255'),
            smoke: createGlow('196, 208, 232', 0.5),
            flake: createGlow('240, 247, 255', 0.95),
            bulbs: BULB_COLORS.map((color) => createGlow(hexToRgb(color), 1))
        };
        if (!this.sprites.duskFirs.length) this.sprites.duskFirs = this.sprites.firs.map((fir) => this.paintInDusk(fir));
        this.sprites.greatFir ??= this.paintFir(seededRandom(20181201), { great: true });

        // A snowbound meadow shows only its tallest stalks.
        this.tufts = this.grass
            .filter((blade, index) => blade.depth > 0.42 && index % (compact ? 41 : 53) === 0)
            .map((blade) => ({
                ...blade,
                stalks: Array.from({ length: 6 }, () => ({
                    offset: (random() - 0.5) * blade.length * 0.42,
                    length: blade.length * lerp(0.4, 0.86, random()),
                    lean: (random() - 0.5) * 0.5
                }))
            }));
        this.grass = [];
        this.seeds = [];
        for (const cloud of this.clouds) cloud.alpha *= 1.7;

        this.snow = SNOW_LAYERS.map((layer) => ({
            ...layer,
            flakes: Array.from({ length: compact ? layer.compactCount : layer.count }, () => ({
                x: random(),
                y: random(),
                size: lerp(layer.size[0], layer.size[1], random()),
                speed: lerp(0.72, 1.28, random()),
                phase: random() * TAU,
                flutter: lerp(3, 13, random())
            }))
        }));

        this.stars = Array.from({ length: compact ? 16 : 34 }, () => ({
            x: random() * this.width,
            y: Math.pow(random(), 1.5) * this.height * 0.32,
            size: lerp(0.7, 1.5, random()),
            phase: random() * TAU,
            speed: lerp(0.5, 1.7, random())
        }));
        this.glints = Array.from({ length: compact ? 14 : 34 }, () => ({
            x: random() * this.width,
            y: lerp(this.height * 0.6, this.height * 0.97, random()),
            size: lerp(1.6, 4.2, random()),
            phase: random() * TAU,
            speed: lerp(0.35, 0.95, random())
        }));

        this.placeCabins();
        const hamletLeft = this.cabins[0].x - (this.cabins[0].size * 1.1);
        const hamletRight = this.cabins.at(-1).x + this.cabins.at(-1).size;
        this.trees = this.trees.filter((tree) => tree.x < hamletLeft || tree.x > hamletRight || tree.y < this.height * 0.5);
        this.frameFirs = [
            { x: -0.004, y: 0.765, height: 0.3, tone: 0, phase: 0.4 },
            { x: 0.032, y: 0.84, height: 0.2, tone: 2, phase: 1.7 },
            { x: 0.985, y: 0.735, height: 0.25, tone: 1, phase: 2.9 },
            { x: 1.008, y: 0.86, height: 0.33, tone: 3, phase: 4.1 }
        ].map((fir) => ({ ...fir, x: fir.x * this.width, y: fir.y * this.height, size: fir.height * Math.min(this.height, this.width * 1.5) }));
        this.placeLanterns();
        this.placeGreatFir(random);
        this.skyLayer = this.paintSkyLayer(random);
        this.landLayer = this.paintLandLayer(random);
        this.auroraLayer = this.paintAuroraLayer();
        this.propLayer = this.paintProps();
    }

    hillY(layer, x) {
        const { y, amp, phase } = [
            { y: 0.57, amp: 0.028, phase: 0.2 },
            { y: 0.64, amp: 0.035, phase: 2.1 },
            { y: 0.73, amp: 0.042, phase: 4.2 }
        ][layer];
        const wave = Math.sin((x / this.width) * 7.4 + phase) + (Math.sin((x / this.width) * 14.2 + phase) * 0.22);
        return (this.height * y) - (wave * this.height * amp);
    }

    /** The two banks of the meadow's path at t, from the hilltop down to the reader. */
    pathAt(t) {
        const hilltop = this.getHilltop();
        const bottomX = this.width * 0.42;
        const half = this.width * (this.width < 640 ? 0.24 : 0.19);
        const mouth = this.width * 0.012;
        const bottom = this.height + 20;
        // The banks run at different heights for one t, so solve each at one y.
        const y = lerp(hilltop.y, bottom, t);
        const solve = (x0, x1, y1, x2, y2, x3) => {
            let low = 0;
            let high = 1;
            for (let step = 0; step < 14; step += 1) {
                const middle = (low + high) / 2;
                if (cubic(hilltop.y, y1, y2, bottom, middle) < y) low = middle;
                else high = middle;
            }
            return cubic(x0, x1, x2, x3, low);
        };
        const left = solve(hilltop.x - mouth, this.width * 0.57, this.height * 0.68, bottomX + (this.width * 0.12), this.height * 0.79, bottomX - half);
        const right = solve(hilltop.x + mouth, this.width * 0.63, this.height * 0.67, bottomX + (this.width * 0.03), this.height * 0.82, bottomX + half);
        return { y, left, right };
    }

    placeCabins() {
        const size = clamp(Math.min(this.width, this.height) * 0.044, 17, 40);
        this.cabins = [
            { x: 0.345, scale: 0.82, flip: 1 },
            { x: 0.405, scale: 1.08, flip: -1 },
            { x: 0.468, scale: 0.7, flip: 1 }
        ].map((cabin, index) => ({
            ...cabin,
            size: size * cabin.scale,
            x: this.width * cabin.x,
            y: this.hillY(0, this.width * cabin.x) + (size * [0.1, 0.42, 0.05][index]),
            phase: index * 2.1
        }));
    }

    placeLanterns() {
        this.lanterns = [
            { t: 0.13, side: 'right' },
            { t: 0.36, side: 'left' },
            { t: 0.66, side: 'right' }
        ].map(({ t, side }, index) => {
            const path = this.pathAt(t);
            const size = lerp(0.034, 0.135, Math.pow(t, 0.8)) * Math.min(this.height, this.width * 1.5);
            return {
                x: side === 'left' ? path.left - (size * 0.16) : path.right + (size * 0.16),
                y: path.y,
                size,
                side,
                phase: index * 1.9
            };
        });
    }

    placeGreatFir(random) {
        const height = clamp(this.height * 0.27, 120, Math.min(330, this.width * 0.46));
        this.greatFir = {
            x: this.width * (this.width < 640 ? 0.8 : 0.71),
            y: this.height * 0.605,
            size: height,
            phase: 0.6
        };
        // Garlands wind down the cone: each strand is a shallow, sagging arc.
        this.bulbs = [];
        const strands = 7;
        for (let strand = 0; strand < strands; strand += 1) {
            const level = lerp(0.13, 0.86, strand / (strands - 1));
            const half = 0.285 * level;
            const count = Math.round(lerp(3, 10, level));
            for (let index = 0; index < count; index += 1) {
                const across = count === 1 ? 0.5 : index / (count - 1);
                const sag = Math.sin(across * Math.PI) * 0.032;
                this.bulbs.push({
                    x: lerp(-half, half, across) * 0.92 + ((random() - 0.5) * 0.012),
                    y: -1 + level + sag + (across * 0.03 * (strand % 2 ? -1 : 1)),
                    color: (strand * 2 + index) % BULB_COLORS.length,
                    phase: random() * TAU,
                    speed: lerp(0.6, 1.5, random()),
                    rank: random()
                });
            }
        }
    }

    // --- Painted once per resize ------------------------------------------------

    layer() {
        const layer = createLayer(this.width + (BLEED * 2), this.height + (BLEED * 2));
        layer.ctx.translate(BLEED, BLEED);
        return layer;
    }

    paintSkyLayer(random) {
        const { canvas, ctx } = this.layer();
        const horizon = this.height * 0.56;
        const sky = ctx.createLinearGradient(0, 0, 0, horizon);
        sky.addColorStop(0, '#0B1630');
        sky.addColorStop(0.3, '#1A2F58');
        sky.addColorStop(0.58, '#3D5488');
        sky.addColorStop(0.78, '#7F76A2');
        sky.addColorStop(0.92, '#BE8E9C');
        sky.addColorStop(1, '#D3A08F');
        ctx.fillStyle = sky;
        ctx.fillRect(-BLEED, -BLEED, this.width + (BLEED * 2), this.height + (BLEED * 2));

        // Last light pools in the gap between the ridges.
        const ember = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        ember.addColorStop(0, 'rgba(255, 196, 142, 0.5)');
        ember.addColorStop(0.5, 'rgba(240, 160, 140, 0.18)');
        ember.addColorStop(1, 'rgba(240, 160, 140, 0)');
        ctx.save();
        ctx.translate(this.width * 0.47, horizon * 0.98);
        ctx.scale(this.width * 0.42, this.height * 0.2);
        ctx.fillStyle = ember;
        ctx.fillRect(-1, -1, 2, 2);
        ctx.restore();

        const stars = this.width < 640 ? 70 : 190;
        for (let index = 0; index < stars; index += 1) {
            const depth = Math.pow(random(), 1.7);
            ctx.fillStyle = `rgba(226, 238, 255, ${lerp(0.62, 0.1, depth) * lerp(0.5, 1, random())})`;
            const size = lerp(0.6, 1.35, random());
            ctx.beginPath();
            ctx.arc(random() * this.width, depth * this.height * 0.38, size * 0.62, 0, TAU);
            ctx.fill();
        }
        this.paintVignette(ctx);
        return canvas;
    }

    paintLandLayer(random) {
        const { canvas, ctx } = this.layer();
        this.paintPeaks(ctx, random);
        this.paintForestRidge(ctx, random);
        this.paintValleyMist(ctx);
        this.paintSnowfields(ctx, random);
        for (const cabin of this.cabins) this.paintCabin(ctx, cabin);
        this.paintSnowPath(ctx, random);
        for (const lantern of this.lanterns) this.paintLantern(ctx, lantern);
        // Bake the vignette in: a full-screen blend every frame costs more than the snow.
        ctx.globalCompositeOperation = 'source-atop';
        this.paintVignette(ctx);
        return canvas;
    }

    paintPeaks(ctx, random) {
        const span = Math.max(this.width, this.height * 0.95);
        const base = this.height * 0.6;
        const ranges = [
            {
                lit: ['#9A8FB6', '#6673A2'], shade: ['#6A76A8', '#4E6092'],
                peaks: [[0.27, 0.375, 0.16], [0.4, 0.425, 0.12], [0.53, 0.435, 0.11], [0.62, 0.4, 0.13], [1.02, 0.36, 0.17]]
            },
            {
                lit: ['#BBA5BD', '#65779F'], shade: ['#5669A0', '#3A4F82'],
                peaks: [[-0.02, 0.36, 0.15], [0.1, 0.27, 0.19], [0.215, 0.385, 0.12], [0.735, 0.37, 0.13], [0.835, 0.255, 0.2], [0.955, 0.38, 0.13]]
            }
        ];
        for (const range of ranges) {
            for (const [px, py, halfWidth] of range.peaks) {
                const x = px * this.width;
                const y = py * this.height;
                const half = halfWidth * span;
                const steps = 15;
                const flank = (side) => Array.from({ length: steps + 1 }, (_value, index) => {
                    const t = index / steps;
                    const jag = index === 0 || index === steps ? 0 : (random() - 0.5) * 0.055;
                    return [x + (side * half * Math.pow(t, 0.92)) + (side * jag * half * 0.5), lerp(y, base, clamp(t + jag))];
                });
                const left = flank(-1);
                const right = flank(1);
                // The spine wanders down from the summit and divides light from shade.
                const spine = Array.from({ length: 8 }, (_value, index) => {
                    const t = index / 7;
                    return [x + ((index % 2 ? 0.07 : -0.045) * half * (0.35 + t)) - (half * 0.12 * t), lerp(y, base, t)];
                });
                const fill = (points, colors) => {
                    const gradient = ctx.createLinearGradient(0, y, 0, base);
                    gradient.addColorStop(0, colors[0]);
                    gradient.addColorStop(0.8, colors[1]);
                    ctx.fillStyle = gradient;
                    ctx.beginPath();
                    points.forEach(([pointX, pointY], index) => (index ? ctx.lineTo(pointX, pointY) : ctx.moveTo(pointX, pointY)));
                    ctx.closePath();
                    ctx.fill();
                };
                fill([...left, ...right.slice().reverse()], range.lit);
                fill([...left, ...spine.slice().reverse()], range.shade);

                // Avalanche chutes: long slivers of shade running down the lit face.
                for (let index = 0; index < 5; index += 1) {
                    const from = lerp(0.12, 0.5, random());
                    const to = from + lerp(0.16, 0.36, random());
                    const lane = lerp(0.16, 0.86, (index + random()) / 5);
                    const point = (t, share) => [x + (half * Math.pow(t, 0.92) * share), lerp(y, base, t)];
                    const width = half * lerp(0.012, 0.03, random());
                    const [topX, topY] = point(from, lane);
                    const [endX, endY] = point(to, lane * 1.02);
                    ctx.fillStyle = `rgba(86, 104, 158, ${lerp(0.16, 0.34, random())})`;
                    ctx.beginPath();
                    ctx.moveTo(topX, topY);
                    ctx.quadraticCurveTo(lerp(topX, endX, 0.6) + width, lerp(topY, endY, 0.45), endX, endY);
                    ctx.quadraticCurveTo(lerp(topX, endX, 0.4) - (width * 0.7), lerp(topY, endY, 0.6), topX, topY);
                    ctx.fill();
                }
            }
        }
    }

    /** The meadow's near mountain, now a ridge of small dark firs. */
    paintForestRidge(ctx, random) {
        const ridgeY = (x) => {
            const ridge = Math.sin((x / this.width) * 8.4 + 2.4) + (Math.sin((x / this.width) * 17.8 + 1.68) * 0.35);
            return (this.height * 0.505) - (ridge * this.height * 0.05);
        };
        const fill = ctx.createLinearGradient(0, this.height * 0.43, 0, this.height * 0.6);
        fill.addColorStop(0, '#8497C2');
        fill.addColorStop(1, '#50679A');
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.moveTo(-BLEED, this.height);
        for (let x = -BLEED; x <= this.width + BLEED; x += 8) ctx.lineTo(x, ridgeY(x));
        ctx.lineTo(this.width + BLEED, this.height);
        ctx.closePath();
        ctx.fill();

        const count = Math.round(this.width / (this.width < 640 ? 4.4 : 5.6));
        const firs = Array.from({ length: count }, () => {
            const x = lerp(-BLEED, this.width + BLEED, random());
            const depth = random();
            return { x, y: ridgeY(x) + (depth * this.height * 0.052), size: lerp(7, 16, random()) * lerp(0.75, 1.2, depth), depth };
        }).filter(({ x }) => Math.sin(x * 0.021) + Math.sin(x * 0.0087 + 1.3) > -0.75)
            .sort((left, right) => left.y - right.y);
        for (const { x, y, size, depth } of firs) {
            ctx.fillStyle = depth > 0.5 ? '#2C4470' : '#3B5484';
            ctx.beginPath();
            ctx.moveTo(x, y - size);
            ctx.lineTo(x + (size * 0.29), y);
            ctx.lineTo(x - (size * 0.29), y);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = 'rgba(200, 217, 246, 0.42)';
            ctx.beginPath();
            ctx.moveTo(x, y - size);
            ctx.lineTo(x + (size * 0.19), y - (size * 0.36));
            ctx.lineTo(x + (size * 0.03), y - (size * 0.46));
            ctx.closePath();
            ctx.fill();
        }
    }

    paintValleyMist(ctx) {
        const top = this.height * 0.45;
        const mist = ctx.createLinearGradient(0, top, 0, top + (this.height * 0.16));
        mist.addColorStop(0, 'rgba(176, 168, 206, 0)');
        mist.addColorStop(0.6, 'rgba(168, 172, 214, 0.34)');
        mist.addColorStop(1, 'rgba(168, 172, 214, 0.1)');
        ctx.fillStyle = mist;
        ctx.fillRect(-BLEED, top, this.width + (BLEED * 2), this.height * 0.16);
    }

    paintSnowfields(ctx, random) {
        const layers = [
            { colors: ['#8FA3D0', '#6179AE'], rim: 0.5 },
            { colors: ['#7189BC', '#425A90'], rim: 0.44 },
            { colors: ['#5670A6', '#1E3058'], rim: 0.36 }
        ];
        layers.forEach(({ colors, rim }, layer) => {
            const top = this.height * [0.54, 0.6, 0.68][layer];
            const bottom = this.height * [0.7, 0.82, 1.02][layer];
            const crest = new Path2D();
            crest.moveTo(-BLEED, this.hillY(layer, -BLEED));
            for (let x = -BLEED; x <= this.width + BLEED; x += 10) crest.lineTo(x, this.hillY(layer, x));
            const body = new Path2D(crest);
            body.lineTo(this.width + BLEED, this.height + BLEED);
            body.lineTo(-BLEED, this.height + BLEED);
            body.closePath();

            const fill = ctx.createLinearGradient(0, top, 0, bottom);
            fill.addColorStop(0, colors[0]);
            fill.addColorStop(1, colors[1]);
            ctx.save();
            ctx.fillStyle = fill;
            ctx.fill(body);
            ctx.clip(body);

            // Wind-packed drifts: a lit lip with its own soft blue shadow below.
            const drifts = Math.round(lerp(7, 12, layer / 2) * (this.width < 640 ? 0.6 : 1));
            for (let index = 0; index < drifts; index += 1) {
                const width = this.width * lerp(0.08, 0.26, random());
                const x = random() * this.width;
                const crestY = this.hillY(layer, x);
                const y = crestY + (this.height * lerp(0.012, [0.07, 0.1, 0.27][layer], random()));
                const depth = width * lerp(0.045, 0.1, random());
                const tilt = (random() - 0.5) * 0.12;
                ctx.save();
                ctx.translate(x, y);
                ctx.rotate(tilt);
                const shadow = ctx.createLinearGradient(0, -depth * 0.2, 0, depth);
                shadow.addColorStop(0, 'rgba(24, 40, 82, 0.2)');
                shadow.addColorStop(1, 'rgba(24, 40, 82, 0)');
                ctx.fillStyle = shadow;
                ctx.beginPath();
                ctx.moveTo(-width * 0.5, 0);
                ctx.quadraticCurveTo(-width * 0.08, -depth * 0.95, width * 0.5, 0);
                ctx.quadraticCurveTo(width * 0.1, depth * 1.5, -width * 0.5, 0);
                ctx.fill();
                ctx.strokeStyle = 'rgba(206, 222, 250, 0.2)';
                ctx.lineWidth = lerp(0.8, 1.8, layer / 2);
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(-width * 0.44, -depth * 0.08);
                ctx.quadraticCurveTo(-width * 0.08, -depth * 0.95, width * 0.42, -depth * 0.1);
                ctx.stroke();
                ctx.restore();
            }

            // Moonlight settles along the crest and fades down the slope.
            const steps = 16;
            ctx.strokeStyle = 'rgba(222, 234, 255, 0.034)';
            for (let step = 1; step <= steps; step += 1) {
                ctx.lineWidth = this.height * 0.13 * Math.pow(step / steps, 1.8);
                ctx.stroke(crest);
            }
            ctx.strokeStyle = `rgba(222, 234, 255, ${rim})`;
            ctx.lineWidth = 1.8;
            ctx.stroke(crest);
            ctx.restore();
        });
    }

    paintSnowPath(ctx, random) {
        const hilltop = this.getHilltop();
        ctx.save();
        const packed = ctx.createLinearGradient(0, hilltop.y, 0, this.height);
        packed.addColorStop(0, '#5B70A3');
        packed.addColorStop(0.35, '#40568A');
        packed.addColorStop(0.75, '#26396A');
        packed.addColorStop(1, '#172548');
        ctx.fillStyle = packed;
        ctx.fill(this.pathwayPath);
        ctx.clip(this.pathwayPath);

        // Two sled runners, then the footprints of whoever last took the bench.
        for (const lane of [0.3, 0.7]) {
            ctx.beginPath();
            for (let step = 0; step <= 40; step += 1) {
                const { y, left, right } = this.pathAt(step / 40);
                const x = lerp(left, right, lane);
                if (step) ctx.lineTo(x, y);
                else ctx.moveTo(x, y);
            }
            ctx.strokeStyle = 'rgba(16, 28, 62, 0.34)';
            ctx.lineWidth = Math.max(1.2, this.height * 0.0035);
            ctx.stroke();
            ctx.translate(1.4, 1.2);
            ctx.strokeStyle = 'rgba(190, 210, 246, 0.16)';
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.translate(-1.4, -1.2);
        }
        const prints = 24;
        for (let index = 0; index < prints; index += 1) {
            const t = Math.pow((index + 0.6) / prints, 1.55);
            const { y, left, right } = this.pathAt(t);
            const stride = right - left;
            const x = lerp(left, right, 0.5) + ((index % 2 ? 1 : -1) * stride * 0.055) + ((random() - 0.5) * stride * 0.02);
            const size = lerp(1.3, 9.5, t);
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(lerp(0.12, 0.62, t));
            ctx.fillStyle = 'rgba(196, 214, 248, 0.2)';
            ctx.beginPath();
            ctx.ellipse(0.8, 1.2, size * 0.5, size * 0.98, 0, 0, TAU);
            ctx.fill();
            ctx.fillStyle = 'rgba(14, 25, 56, 0.5)';
            ctx.beginPath();
            ctx.ellipse(0, -size * 0.24, size * 0.44, size * 0.62, 0, 0, TAU);
            ctx.ellipse(0, size * 0.6, size * 0.34, size * 0.32, 0, 0, TAU);
            ctx.fill();
            ctx.restore();
        }
        ctx.restore();

        // Shovelled banks: soft mounds that swell toward the reader.
        for (const [bank, outward, light] of [['left', -1, 0.1], ['right', 1, 0.066]]) {
            const steps = 60;
            const edge = Array.from({ length: steps + 1 }, (_value, step) => {
                const t = step / steps;
                const point = this.pathAt(t);
                return { t, x: point[bank], y: point.y };
            });
            const strips = 8;
            for (let strip = strips; strip > 0; strip -= 1) {
                const share = strip / strips;
                ctx.beginPath();
                edge.forEach(({ t, x, y }, index) => {
                    const inner = x - (outward * share * lerp(0.6, 5, t));
                    if (index) ctx.lineTo(inner, y);
                    else ctx.moveTo(inner, y);
                });
                for (const { t, x, y } of edge.slice().reverse()) {
                    const swell = lerp(2.4, 34, Math.pow(t, 1.25)) * (0.78 + (Math.sin((t * 23) + outward) * 0.14) + (Math.sin((t * 9) + outward) * 0.16));
                    ctx.lineTo(x + (outward * share * share * swell), y);
                }
                ctx.closePath();
                ctx.fillStyle = `rgba(220, 233, 255, ${light})`;
                ctx.fill();
            }
        }
    }

    paintCabin(ctx, { x, y, size, flip }) {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(flip, 1);
        const half = size * 0.62;
        const wall = size * 0.52;
        // Gable end, long wall, then a heavy quilt of snow on the roof.
        ctx.fillStyle = '#33284A';
        ctx.fillRect(-half, -wall, half * 0.8, wall);
        ctx.beginPath();
        ctx.moveTo(-half, -wall);
        ctx.lineTo(-half + (half * 0.4), -wall - (size * 0.42));
        ctx.lineTo(-half + (half * 0.8), -wall);
        ctx.fill();
        ctx.fillStyle = '#241D3B';
        ctx.fillRect(-half + (half * 0.8), -wall, half * 1.2, wall);
        ctx.fillStyle = '#4A3551';
        ctx.fillRect(half * 0.38, -wall - (size * 0.62), size * 0.13, size * 0.36);
        ctx.fillStyle = '#E4EDFD';
        ctx.fillRect(half * 0.34, -wall - (size * 0.66), size * 0.18, size * 0.07);

        const roof = ctx.createLinearGradient(0, -wall - (size * 0.46), 0, -wall + (size * 0.08));
        roof.addColorStop(0, '#DDE8FB');
        roof.addColorStop(1, '#8FA6D2');
        ctx.fillStyle = roof;
        ctx.beginPath();
        ctx.moveTo(-half + (half * 0.36), -wall - (size * 0.48));
        ctx.lineTo(half * 0.72, -wall - (size * 0.46));
        ctx.quadraticCurveTo(half * 1.02, -wall - (size * 0.16), half * 1.16, -wall + (size * 0.05));
        ctx.quadraticCurveTo(half * 0.5, -wall + (size * 0.13), -half + (half * 0.78), -wall + (size * 0.04));
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#D6E3FA';
        ctx.lineWidth = size * 0.085;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(-half - (size * 0.06), -wall + (size * 0.03));
        ctx.lineTo(-half + (half * 0.38), -wall - (size * 0.45));
        ctx.lineTo(-half + (half * 0.8), -wall + (size * 0.02));
        ctx.stroke();

        ctx.fillStyle = '#FFCB79';
        for (const [windowX, windowY] of [[-half + (half * 0.26), -wall * 0.68], [half * 0.02, -wall * 0.66], [half * 0.52, -wall * 0.66]]) {
            ctx.fillRect(windowX, windowY, size * 0.17, size * 0.18);
        }
        ctx.strokeStyle = 'rgba(70, 42, 40, 0.75)';
        ctx.lineWidth = Math.max(0.6, size * 0.02);
        for (const windowX of [-half + (half * 0.26), half * 0.02, half * 0.52]) {
            ctx.beginPath();
            ctx.moveTo(windowX + (size * 0.085), -wall * 0.67);
            ctx.lineTo(windowX + (size * 0.085), -wall * 0.33);
            ctx.stroke();
        }
        // The drift has climbed the walls.
        ctx.fillStyle = '#93A8D4';
        ctx.beginPath();
        ctx.moveTo(-half - (size * 0.3), size * 0.08);
        ctx.quadraticCurveTo(-half, -size * 0.13, 0, -size * 0.04);
        ctx.quadraticCurveTo(half * 0.8, -size * 0.17, half + (size * 0.36), size * 0.08);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }

    lanternLight({ x, y, size, side }) {
        return { x: x + ((side === 'left' ? 1 : -1) * size * 0.2), y: y - (size * 0.76) };
    }

    paintLantern(ctx, lantern) {
        const { x, y, size, side } = lantern;
        const light = this.lanternLight(lantern);
        const reach = side === 'left' ? 1 : -1;
        ctx.save();
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#151D3A';
        ctx.lineWidth = Math.max(1.1, size * 0.04);
        ctx.beginPath();
        ctx.moveTo(x, y + (size * 0.03));
        ctx.lineTo(x, y - size);
        ctx.moveTo(x - (reach * size * 0.02), y - (size * 0.95));
        ctx.lineTo(light.x, y - (size * 0.95));
        ctx.stroke();
        ctx.lineWidth = Math.max(0.7, size * 0.016);
        ctx.beginPath();
        ctx.moveTo(light.x, y - (size * 0.95));
        ctx.lineTo(light.x, light.y - (size * 0.08));
        ctx.stroke();
        ctx.fillStyle = '#FFDFA0';
        ctx.fillRect(light.x - (size * 0.042), light.y - (size * 0.06), size * 0.084, size * 0.12);
        ctx.fillStyle = '#151D3A';
        ctx.fillRect(light.x - (size * 0.055), light.y + (size * 0.055), size * 0.11, size * 0.02);
        ctx.beginPath();
        ctx.moveTo(light.x - (size * 0.07), light.y - (size * 0.055));
        ctx.lineTo(light.x, light.y - (size * 0.115));
        ctx.lineTo(light.x + (size * 0.07), light.y - (size * 0.055));
        ctx.fill();
        ctx.strokeStyle = '#E2ECFD';
        ctx.lineWidth = Math.max(1, size * 0.032);
        ctx.beginPath();
        ctx.moveTo(x - (reach * size * 0.01), y - (size * 0.982));
        ctx.lineTo(light.x - (reach * size * 0.01), y - (size * 0.978));
        ctx.stroke();
        ctx.fillStyle = '#A9BDE4';
        ctx.beginPath();
        ctx.ellipse(x, y + (size * 0.03), size * 0.13, size * 0.045, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
    }

    /** One snow-laden fir on a 220 x 340 sprite, rooted at (110, 320). */
    paintFir(random, { great = false } = {}) {
        const { canvas, ctx } = createLayer(220, 340);
        ctx.translate(110, 320);
        ctx.fillStyle = '#2A2340';
        ctx.fillRect(-7, -34, 14, 38);
        const tiers = great ? 7 : 6;
        for (let tier = 0; tier < tiers; tier += 1) {
            const t = tier / (tiers - 1);
            const bottom = lerp(-26, -236, Math.pow(t, 0.94));
            const height = lerp(116, 74, t);
            const half = lerp(88, 25, Math.pow(t, 0.9)) * lerp(0.95, 1.05, random());
            const top = bottom - height;
            const tips = 5 + (tiers - tier);
            const skirt = Array.from({ length: (tips * 2) + 1 }, (_value, index) => {
                const across = (index / (tips * 2) * 2) - 1;
                const droop = (1 - Math.abs(across)) * 11;
                return [across * half, bottom + droop + (index % 2 ? -8 - (random() * 5) : random() * 4)];
            });
            const trace = () => {
                ctx.beginPath();
                ctx.moveTo(0, top);
                ctx.quadraticCurveTo(half * 0.34, lerp(top, bottom, 0.62), skirt.at(-1)[0], skirt.at(-1)[1]);
                for (const [x, y] of skirt.slice().reverse()) ctx.lineTo(x, y);
                ctx.quadraticCurveTo(-half * 0.34, lerp(top, bottom, 0.62), 0, top);
                ctx.closePath();
            };
            const needles = ctx.createLinearGradient(-half, 0, half, 0);
            needles.addColorStop(0, great ? '#12303B' : '#1A3148');
            needles.addColorStop(1, great ? '#24524E' : '#2B4C62');
            trace();
            ctx.fillStyle = needles;
            ctx.fill();

            // Snow lies on the shoulders and hangs in lobes over each bough.
            ctx.save();
            trace();
            ctx.clip();
            const cover = great ? 0.66 : 0.7;
            const snow = ctx.createLinearGradient(-half, 0, half, 0);
            snow.addColorStop(0, '#7D93C4');
            snow.addColorStop(0.5, '#AEC3EA');
            snow.addColorStop(1, '#DCE8FC');
            ctx.fillStyle = snow;
            ctx.beginPath();
            ctx.moveTo(-half * 1.1, top);
            ctx.lineTo(half * 1.1, top);
            const lobes = great ? tips + 3 : tips + 1;
            for (let lobe = lobes; lobe >= 0; lobe -= 1) {
                const across = (lobe / lobes * 2) - 1;
                const edge = lerp(top, bottom, cover + (Math.abs(across) * 0.26) + ((random() - 0.5) * 0.12));
                const nextAcross = ((lobe - 0.5) / lobes * 2) - 1;
                ctx.quadraticCurveTo(across * half * 1.1, edge + 9, nextAcross * half * 1.1, edge - 8);
            }
            ctx.closePath();
            ctx.fill();
            ctx.restore();
        }
        // Snow has banked against the trunk.
        const bank = ctx.createLinearGradient(0, -8, 0, 13);
        bank.addColorStop(0, 'rgba(178, 198, 236, 0.95)');
        bank.addColorStop(1, 'rgba(140, 162, 210, 0)');
        ctx.fillStyle = bank;
        ctx.beginPath();
        ctx.ellipse(0, 3, 46, 11, 0, 0, TAU);
        ctx.fill();
        return canvas;
    }

    /** The nearest firs stand in shade, so they frame the view without glaring. */
    paintInDusk(fir) {
        const { canvas, ctx } = createLayer(fir.width, fir.height);
        ctx.drawImage(fir, 0, 0);
        ctx.globalCompositeOperation = 'source-atop';
        ctx.fillStyle = 'rgba(20, 34, 70, 0.6)';
        ctx.fillRect(0, 0, fir.width, fir.height);
        return canvas;
    }

    /** Curtains painted a quarter size, so scaling them up does the softening. */
    paintAuroraLayer() {
        const width = 360;
        const height = 120;
        const { canvas, ctx } = createLayer(width, height);
        for (const [offset, rgb, alpha] of [[0, '92, 240, 190', 0.72], [2.1, '96, 190, 240', 0.4], [4.4, '182, 132, 244', 0.34]]) {
            for (let x = 0; x < width; x += 2) {
                const t = x / width;
                const fade = Math.sin(t * Math.PI) ** 1.4;
                const bottom = 74 + (Math.sin((t * 7.2) + offset) * 17) + (Math.sin((t * 15.5) + (offset * 1.7)) * 6);
                const rise = 48 + (Math.sin((t * 21) + offset) * 13);
                const curtain = ctx.createLinearGradient(0, bottom - rise, 0, bottom + 7);
                const strength = alpha * fade * (0.62 + (Math.sin((t * 46) + (offset * 3)) * 0.2));
                curtain.addColorStop(0, `rgba(${rgb}, 0)`);
                curtain.addColorStop(0.72, `rgba(${rgb}, ${strength * 0.55})`);
                curtain.addColorStop(0.92, `rgba(${rgb}, ${strength})`);
                curtain.addColorStop(1, `rgba(${rgb}, 0)`);
                ctx.fillStyle = curtain;
                ctx.fillRect(x, bottom - rise, 2, rise + 7);
            }
        }
        return canvas;
    }

    /** The bench everyone knows, snowed in, with company. */
    paintProps() {
        const { canvas, ctx } = this.layer();
        this.drawHilltopBench(ctx);
        const hilltop = this.getHilltop();
        const compact = this.width < 640;
        const size = clamp(Math.min(this.width, this.height) * 0.048, compact ? 17 : 24, compact ? 26 : 38);
        ctx.save();
        ctx.translate(hilltop.x, hilltop.y);
        ctx.lineCap = 'round';
        const cushion = (fromX, fromY, toX, toY, depth, color) => {
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.moveTo(fromX, fromY);
            const bumps = 4;
            for (let bump = 0; bump < bumps; bump += 1) {
                const middle = (bump + 0.5) / bumps;
                const end = (bump + 1) / bumps;
                ctx.quadraticCurveTo(
                    lerp(fromX, toX, middle), lerp(fromY, toY, middle) - (depth * (bump % 2 ? 1.5 : 1.95)),
                    lerp(fromX, toX, end), lerp(fromY, toY, end) - (bump === bumps - 1 ? 0 : depth * 0.62)
                );
            }
            ctx.closePath();
            ctx.fill();
        };
        cushion(-size * 0.84, -size * 1.2, size * 0.92, -size * 1.29, size * 0.12, '#E6EFFE');
        cushion(-size * 0.96, -size * 0.28, size * 0.82, -size * 0.34, size * 0.13, '#C9DAF7');
        ctx.fillStyle = '#8FA5D2';
        ctx.beginPath();
        ctx.ellipse(-size * 0.05, size * 0.12, size * 1.25, size * 0.13, 0, 0, TAU);
        ctx.fill();

        // A snowman keeps the seat warm.
        ctx.translate(-size * 1.95, size * 0.12);
        for (const [y, radius] of [[-0.3, 0.4], [-0.87, 0.29], [-1.32, 0.21]]) {
            const ball = ctx.createRadialGradient(size * radius * 0.4, size * (y - (radius * 0.4)), 0, 0, size * y, size * radius * 1.1);
            ball.addColorStop(0, '#EEF4FF');
            ball.addColorStop(0.6, '#B9CCF0');
            ball.addColorStop(1, '#7D93C6');
            ctx.fillStyle = ball;
            ctx.beginPath();
            ctx.arc(0, size * y, size * radius, 0, TAU);
            ctx.fill();
        }
        ctx.strokeStyle = '#3B2B3E';
        ctx.lineWidth = Math.max(1, size * 0.04);
        ctx.beginPath();
        ctx.moveTo(-size * 0.24, -size * 0.92);
        ctx.lineTo(-size * 0.6, -size * 1.2);
        ctx.moveTo(size * 0.24, -size * 0.92);
        ctx.lineTo(size * 0.58, -size * 1.1);
        ctx.stroke();
        ctx.strokeStyle = '#D9485A';
        ctx.lineWidth = Math.max(2, size * 0.11);
        ctx.beginPath();
        ctx.moveTo(-size * 0.17, -size * 1.13);
        ctx.quadraticCurveTo(0, -size * 1.04, size * 0.17, -size * 1.13);
        ctx.moveTo(size * 0.1, -size * 1.08);
        ctx.lineTo(size * 0.17, -size * 0.78);
        ctx.stroke();
        ctx.fillStyle = '#1B2140';
        ctx.fillRect(-size * 0.25, -size * 1.51, size * 0.5, size * 0.06);
        ctx.fillRect(-size * 0.16, -size * 1.79, size * 0.32, size * 0.3);
        for (const [x, y] of [[-0.075, -1.36], [0.075, -1.36], [0, -0.95], [0, -0.79]]) {
            ctx.beginPath();
            ctx.arc(size * x, size * y, Math.max(0.7, size * 0.026), 0, TAU);
            ctx.fill();
        }
        ctx.fillStyle = '#FF9B54';
        ctx.beginPath();
        ctx.moveTo(0, -size * 1.33);
        ctx.lineTo(size * 0.2, -size * 1.28);
        ctx.lineTo(0, -size * 1.27);
        ctx.fill();
        ctx.restore();
        return canvas;
    }

    // --- Every frame ------------------------------------------------------------

    drawScene(deltaMs, staticFrame) {
        const ctx = this.ctx;
        if (!ctx || !this.width || !this.height || !this.landLayer) return;
        this.settleTargets(deltaMs, staticFrame);
        const seconds = staticFrame ? 0 : deltaMs / 1000;
        const { wind } = this.current;
        // Integrate travel, so a change in wind bends the snow instead of jumping it.
        this.fallTravel += seconds;
        this.windTravel += seconds * (5 + (wind * 26) + (this.blockImpulse * 95));
        this.blockGlow *= Math.exp(-seconds / 2.6);

        const time = this.sceneTime;
        const cameraX = staticFrame ? 0 : Math.sin(time * 0.09) * this.width * 0.006;
        const cameraY = staticFrame ? 0 : Math.sin((time * 0.07) + 1.4) * this.height * 0.003;

        ctx.save();
        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        // Distance moves less than the land, which gives the valley its depth.
        ctx.drawImage(this.skyLayer, -BLEED + (cameraX * 0.25), -BLEED + (cameraY * 0.25));
        this.drawStars(ctx, time);
        this.drawAurora(ctx, time);
        this.drawMoon(ctx);
        this.drawClouds(ctx, time, staticFrame);
        ctx.translate(cameraX, cameraY);
        ctx.drawImage(this.landLayer, -BLEED, -BLEED);
        this.drawCabinLight(ctx, time);
        this.drawTrees(ctx, time, staticFrame);
        this.drawGreatFir(ctx, time, staticFrame);
        ctx.drawImage(this.propLayer, -BLEED, -BLEED);
        this.drawLanternLight(ctx, time);
        this.drawTufts(ctx, time, staticFrame);
        for (const fir of this.frameFirs) {
            const sway = this.getTreeSway({ ...fir, size: fir.size * 0.3 }, time, staticFrame) * 0.6;
            this.drawFir(ctx, this.sprites.duskFirs[fir.tone], fir.x, fir.y, fir.size, sway);
        }
        this.drawSpindrift(ctx);
        this.drawGlints(ctx, time);
        this.drawSnowfall(ctx, time);
        ctx.restore();
    }

    stamp(ctx, sprite, x, y, radiusX, radiusY, alpha) {
        if (alpha <= 0.004) return;
        ctx.globalAlpha = Math.min(1, alpha);
        ctx.drawImage(sprite, x - radiusX, y - radiusY, radiusX * 2, radiusY * 2);
        ctx.globalAlpha = 1;
    }

    drawStars(ctx, time) {
        ctx.fillStyle = '#E9F2FF';
        for (const star of this.stars) {
            const twinkle = 0.5 + (Math.sin((time * star.speed) + star.phase) * 0.5);
            ctx.globalAlpha = 0.22 + (twinkle * 0.62);
            ctx.beginPath();
            ctx.arc(star.x, star.y, star.size * lerp(0.6, 1, twinkle), 0, TAU);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
    }

    drawAurora(ctx, time) {
        const strength = 0.3 + (this.current.energy * 0.42) + (this.blockGlow * 0.12);
        const width = Math.max(this.width * 0.92, this.height * 0.9);
        const height = this.height * 0.4;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (const [speed, phase, offset, share] of [[0.05, 0, -0.16, 1], [0.037, 2.2, 0.16, 0.62]]) {
            const breath = 0.78 + (Math.sin((time * 0.21) + phase) * 0.22);
            const x = (this.width * offset) + (Math.sin((time * speed) + phase) * this.width * 0.05);
            const y = (this.height * -0.03) + (Math.sin((time * speed * 1.6) + phase) * this.height * 0.014);
            ctx.globalAlpha = clamp(strength * breath * share);
            ctx.drawImage(this.auroraLayer, x, y, width, height);
        }
        ctx.restore();
    }

    drawClouds(ctx, time, staticFrame) {
        for (const cloud of this.clouds) {
            const span = this.width + (cloud.width * 3);
            const x = wrap(cloud.x + (staticFrame ? 0 : time * cloud.speed * 4) + (cloud.width * 1.5), span) - (cloud.width * 1.5);
            this.stamp(ctx, this.sprites.smoke, x, cloud.y, cloud.width * 1.05, cloud.height * 1.5, cloud.alpha * 3);
            this.stamp(ctx, this.sprites.smoke, x + (cloud.width * 0.4), cloud.y + (cloud.height * 0.3), cloud.width * 0.8, cloud.height * 1.1, cloud.alpha * 2.4);
        }
    }

    drawMoon(ctx) {
        const x = this.width * lerp(0.68, 0.82, this.current.cycle);
        const y = this.height * lerp(0.18, 0.12, this.current.cycle);
        const radius = clamp(Math.min(this.width, this.height) * 0.034, 15, 34);
        this.stamp(ctx, this.sprites.cool, x, y, radius * 8, radius * 8, 0.5);
        const face = ctx.createRadialGradient(x - (radius * 0.3), y - (radius * 0.3), 0, x, y, radius);
        face.addColorStop(0, '#FFFDF4');
        face.addColorStop(0.7, '#F1EFEA');
        face.addColorStop(1, '#CBD6EE');
        ctx.fillStyle = face;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(150, 168, 208, 0.26)';
        for (const [offsetX, offsetY, size] of [[-0.32, -0.2, 0.26], [0.24, 0.06, 0.2], [-0.1, 0.42, 0.17], [0.34, -0.42, 0.12]]) {
            ctx.beginPath();
            ctx.arc(x + (offsetX * radius), y + (offsetY * radius), size * radius, 0, TAU);
            ctx.fill();
        }
    }

    drawCabinLight(ctx, time) {
        for (const cabin of this.cabins) {
            const flicker = 0.86 + (Math.sin((time * 1.3) + cabin.phase) * 0.08) + (Math.sin((time * 3.1) + cabin.phase) * 0.05);
            this.stamp(ctx, this.sprites.warm, cabin.x, cabin.y - (cabin.size * 0.24), cabin.size * 2.1, cabin.size * 1.15, 0.66 * flicker);
            this.stamp(ctx, this.sprites.warm, cabin.x, cabin.y + (cabin.size * 0.14), cabin.size * 2.4, cabin.size * 0.5, 0.6 * flicker);
            const chimneyX = cabin.x + (cabin.flip * cabin.size * 0.3);
            for (let puff = 0; puff < 6; puff += 1) {
                const age = wrap((time * 0.075) + (puff / 6) + (cabin.phase * 0.1), 1);
                this.stamp(
                    ctx, this.sprites.smoke,
                    chimneyX + (age * cabin.size * (0.35 + (this.current.wind * 1.1))) + (Math.sin((age * 7) + cabin.phase) * cabin.size * 0.09),
                    cabin.y - (cabin.size * (1.2 + (age * 1.75))),
                    cabin.size * lerp(0.14, 0.62, age), cabin.size * lerp(0.14, 0.52, age),
                    Math.sin(age * Math.PI) * 0.85
                );
            }
        }
    }

    drawTrees(ctx, time, staticFrame) {
        for (const tree of this.trees) {
            const height = tree.size * 2.05;
            const sway = this.getTreeSway(tree, time, staticFrame) * 0.55;
            this.drawFir(ctx, this.sprites.firs[tree.tone % this.sprites.firs.length], tree.x, tree.y + (tree.size * 0.18), height, sway);
        }
    }

    /** Shear from the root, so boughs lean while the trunk stays planted. */
    drawFir(ctx, sprite, x, y, height, sway) {
        const scale = height / 316;
        ctx.save();
        ctx.translate(x, y);
        ctx.transform(1, 0, -sway / height, 1, 0, 0);
        ctx.drawImage(sprite, -110 * scale, -320 * scale, 220 * scale, 340 * scale);
        ctx.restore();
    }

    drawGreatFir(ctx, time, staticFrame) {
        const { x, y, size } = this.greatFir;
        const sway = this.getTreeSway({ ...this.greatFir, size: size * 0.3 }, time, staticFrame) * 0.5;
        const lit = 0.62 + (this.current.stake * 0.38);
        this.stamp(ctx, this.sprites.warm, x, y, size * 0.86, size * 0.19, 0.62 + (this.blockGlow * 0.38));
        this.drawFir(ctx, this.sprites.greatFir, x, y, size, sway);

        ctx.save();
        ctx.translate(x, y);
        ctx.transform(1, 0, -sway / size, 1, 0, 0);
        ctx.globalCompositeOperation = 'lighter';
        // A new block climbs the garland from the snow to the star.
        const wave = 1 - this.blockGlow;
        for (const bulb of this.bulbs) {
            if (bulb.rank > lit) continue;
            const twinkle = 0.5 + (Math.sin((time * bulb.speed) + bulb.phase) * 0.5);
            const climb = this.blockGlow * Math.exp(-(((-bulb.y) - (wave * 1.6)) ** 2) / 0.04);
            const glow = 0.55 + (twinkle * 0.45) + (climb * 0.9);
            const radius = Math.max(4, size * (0.036 + (climb * 0.026)));
            const sprite = this.sprites.bulbs[bulb.color];
            this.stamp(ctx, sprite, bulb.x * size, bulb.y * size, radius, radius, glow);
            ctx.fillStyle = BULB_COLORS[bulb.color];
            ctx.globalAlpha = Math.min(1, 0.55 + glow * 0.4);
            ctx.beginPath();
            ctx.arc(bulb.x * size, bulb.y * size, Math.max(1.1, size * 0.0072), 0, TAU);
            ctx.fill();
            ctx.globalAlpha = 1;
        }
        const starGlow = 0.72 + (Math.sin(time * 0.9) * 0.1) + (this.blockGlow * 0.5);
        this.stamp(ctx, this.sprites.warm, 0, -size * 1.005, size * 0.24 * starGlow, size * 0.24 * starGlow, starGlow);
        ctx.restore();

        ctx.save();
        ctx.translate(x + sway, y - (size * 1.005));
        ctx.fillStyle = '#FFF0C4';
        ctx.beginPath();
        for (let point = 0; point < 10; point += 1) {
            const radius = size * (point % 2 ? 0.0135 : 0.032);
            const angle = (point / 10 * TAU) - (Math.PI / 2);
            ctx.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }

    drawLanternLight(ctx, time) {
        for (const lantern of this.lanterns) {
            const light = this.lanternLight(lantern);
            const flicker = 0.88 + (Math.sin((time * 1.7) + lantern.phase) * 0.06) + (Math.sin((time * 4.3) + lantern.phase) * 0.04);
            this.stamp(ctx, this.sprites.warm, light.x, lantern.y + (lantern.size * 0.04), lantern.size * 1.5, lantern.size * 0.36, 0.82 * flicker);
            this.stamp(ctx, this.sprites.warm, light.x, light.y, lantern.size * 0.8, lantern.size * 0.8, 0.9 * flicker);
            this.stamp(ctx, this.sprites.warm, light.x, light.y, lantern.size * 0.2, lantern.size * 0.2, flicker);
        }
    }

    drawTufts(ctx, time, staticFrame) {
        const { wind } = this.current;
        ctx.save();
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(176, 158, 150, 0.5)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        for (const tuft of this.tufts) {
            const gustDistance = Math.abs((tuft.x / this.width) - this.blockOrigin);
            const gust = this.blockImpulse * Math.exp(-(gustDistance * gustDistance) / 0.02);
            const wave = staticFrame ? 0.1 : Math.sin((time * (0.8 + (wind * 0.7))) + (tuft.x * 0.012)) * (0.05 + (wind * 0.12));
            for (const stalk of tuft.stalks) {
                const lean = stalk.length * (stalk.lean + wave + (gust * 0.7));
                const root = tuft.x + stalk.offset;
                ctx.moveTo(root, tuft.y);
                ctx.quadraticCurveTo(root + (lean * 0.25), tuft.y - (stalk.length * 0.6), root + lean, tuft.y - stalk.length);
            }
        }
        ctx.stroke();
        for (const tuft of this.tufts) this.stamp(ctx, this.sprites.cool, tuft.x, tuft.y, tuft.length * 0.62, tuft.length * 0.13, 0.42);
        ctx.restore();
    }

    /** A block's gust lifts loose powder off the drifts. */
    drawSpindrift(ctx) {
        if (this.blockImpulse < 0.02) return;
        const travel = 1 - this.blockImpulse;
        for (let index = 0; index < 7; index += 1) {
            const spread = Math.sin((index * 12.9) + this.blockImpulses) * 0.5;
            const x = this.width * (this.blockOrigin - 0.16 + (spread * 0.36) + (travel * (0.16 + (index * 0.02))));
            const y = this.height * (0.6 + (index * 0.045));
            const reach = this.width * lerp(0.07, 0.15, index / 6);
            this.stamp(ctx, this.sprites.flake, x, y, reach, this.height * lerp(0.008, 0.02, index / 6), this.blockImpulse * 0.42);
        }
    }

    drawGlints(ctx, time) {
        ctx.fillStyle = '#F2F7FF';
        for (const glint of this.glints) {
            const shine = Math.max(0, Math.sin((time * glint.speed) + glint.phase)) ** 14;
            if (shine < 0.03) continue;
            const size = glint.size * shine;
            ctx.globalAlpha = shine * 0.85;
            ctx.beginPath();
            ctx.moveTo(glint.x, glint.y - size);
            ctx.quadraticCurveTo(glint.x, glint.y, glint.x + size, glint.y);
            ctx.quadraticCurveTo(glint.x, glint.y, glint.x, glint.y + size);
            ctx.quadraticCurveTo(glint.x, glint.y, glint.x - size, glint.y);
            ctx.quadraticCurveTo(glint.x, glint.y, glint.x, glint.y - size);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
    }

    drawSnowfall(ctx, time) {
        const intensity = 0.5 + (this.current.energy * 0.5);
        const spanX = this.width + 60;
        const spanY = this.height + 40;
        for (const layer of this.snow) {
            const visible = Math.ceil(layer.flakes.length * intensity);
            const near = layer.name === 'near';
            ctx.fillStyle = `rgba(236, 244, 255, ${layer.alpha})`;
            ctx.beginPath();
            for (let index = 0; index < visible; index += 1) {
                const flake = layer.flakes[index];
                const x = wrap((flake.x * spanX) + (this.windTravel * layer.drift * flake.speed)
                    + (Math.sin((time * 0.7 * flake.speed) + flake.phase) * flake.flutter), spanX) - 30;
                const y = wrap((flake.y * spanY) + (this.fallTravel * layer.fall * flake.speed), spanY) - 20;
                if (near) {
                    this.stamp(ctx, this.sprites.flake, x, y, flake.size * 1.7, flake.size * 1.7, layer.alpha);
                } else {
                    ctx.moveTo(x + flake.size, y);
                    ctx.arc(x, y, flake.size, 0, TAU);
                }
            }
            if (!near) ctx.fill();
        }
    }

    paintVignette(ctx) {
        const vignette = ctx.createRadialGradient(
            this.width * 0.5, this.height * 0.44, Math.min(this.width, this.height) * 0.24,
            this.width * 0.5, this.height * 0.5, Math.max(this.width, this.height) * 0.72
        );
        vignette.addColorStop(0, 'rgba(8, 14, 34, 0)');
        vignette.addColorStop(0.72, 'rgba(8, 14, 34, 0.06)');
        vignette.addColorStop(1, 'rgba(6, 11, 28, 0.36)');
        ctx.fillStyle = vignette;
        ctx.fillRect(-BLEED, -BLEED, this.width + (BLEED * 2), this.height + (BLEED * 2));
    }
}

export function createValleyEffect() {
    return new WinterValleyEffect();
}

export default createValleyEffect;
