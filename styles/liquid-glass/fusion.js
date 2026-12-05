// Draw both drops from one signed distance field. Only its outer boundary receives a rim.
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export default class DropSurface {
    constructor(stage) {
        this.stage = stage;
        this.scene = stage.querySelector('.ag-drop-scene');
        this.layer = stage.querySelector('.ag-drop-surface');
        this.ctx = this.layer.getContext('2d');
        this.sceneCtx = this.scene.getContext('2d', { willReadFrequently: true });
    }
    background(width, height, prefs) {
        const stage = this.stage, root = document.documentElement;
        const css = getComputedStyle(stage, '::before');
        const source = css.backgroundImage.match(/url\("([^"]+)"\)/)?.[1] || '';
        const dark = root.dataset.theme === 'dark';
        const mode = [source, dark, prefs.finish, prefs.contrast, width, height].join('|');
        if (mode === this.sceneKey) return;
        this.sceneKey = mode;
        if (source !== this.source) {
            this.source = source;
            this.image = null;
            if (source) {
                const image = new Image();
                image.onload = () => {
                    if (this.source === source) {
                        this.image = image;
                        this.sceneKey = '';
                        if (stage.isConnected) this.repaint();
                    }
                };
                image.src = source;
            }
        }
        const ctx = this.sceneCtx;
        this.scene.width = this.layer.width = width;
        this.scene.height = this.layer.height = height;
        const gradient = ctx.createLinearGradient(0, 0, width, height);
        const colors = dark ? ['#36565a', '#182c31', '#374440'] : ['#9acbc3', '#e6e5d9', '#a1c9df'];
        colors.forEach((color, i) => gradient.addColorStop(i / 2, color));
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, width, height);
        if (this.image) {
            const img = this.image, zoom = Math.max(width / img.naturalWidth, height / img.naturalHeight);
            const w = img.naturalWidth * zoom, h = img.naturalHeight * zoom;
            ctx.drawImage(img, (width - w) / 2, (height - h) / 2, w, h);
        }
        this.backgroundPixels = ctx.getImageData(0, 0, width, height).data;
        if (prefs.finish === 'frost') {
            const frost = document.createElement('canvas');
            frost.width = width; frost.height = height;
            const blur = frost.getContext('2d', { willReadFrequently: true });
            blur.filter = 'blur(8px)';
            blur.drawImage(this.scene, 0, 0);
            this.glassPixels = blur.getImageData(0, 0, width, height).data;
        } else this.glassPixels = this.backgroundPixels;
    }
    render(shape, prefs, contact) {
        this.last = [shape, prefs, contact];
        this.repaint();
    }
    repaint() {
        const [shape, prefs, contact] = this.last;
        const {stage, ctx} = this;
        const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
        const width = Math.round(stage.clientWidth * ratio), height = Math.round(stage.clientHeight * ratio);
        if (!width || !height) return;
        this.background(width, height, prefs);
        const {x, y, halfW, halfH, radius, orbX, orbR} = shape;
        const radius2 = orbR * 2, blend = orbR * 1.85;
        const root = document.documentElement, dark = root.dataset.theme === 'dark';
        const solid = root.dataset.solid === 'true' || matchMedia('(prefers-reduced-transparency: reduce), (prefers-contrast: more)').matches;
        const fill = solid ? 1 : (100 - (window.apioaiAppearance?.get().transparency ?? 96)) / 100;
        const tint = dark ? [25,44,48] : [237,250,250];
        const contactX = contact ? x - halfW + contact.cx : 0, contactY = contact ? y - halfH + contact.cy : 0;
        function field(px, py) {
            let sx = px, sy = py;
            if (contact) {
                const nx = (px - contactX) / contact.radius, ny = (py - contactY) / contact.radius;
                const w = Math.max(0, 1 - nx * nx - ny * ny) ** 2;
                sx += (contact.indent * nx - contact.dx) * w;
                sy += (contact.indent * ny - contact.dy) * w;
            }
            const ax = Math.abs(sx - x) - halfW + radius, ay = Math.abs(sy - y) - halfH + radius;
            const main = Math.sqrt(Math.max(ax, 0) ** 2 + Math.max(ay, 0) ** 2) + Math.min(Math.max(ax, ay), 0) - radius;
            const orb = Math.sqrt((px - orbX) ** 2 + (py - y) ** 2) - orbR;
            const overlap = Math.max(0, 1 - Math.abs(main - orb) / blend);
            return Math.min(main, orb) - blend * .25 * overlap * overlap;
        }
        const pad = 35, x0 = Math.max(0, Math.floor((x - halfW - pad) * ratio));
        const x1 = Math.min(width, Math.ceil((Math.max(x + halfW, orbX + orbR) + pad) * ratio));
        const y0 = Math.max(0, Math.floor((y - Math.max(halfH, orbR) - pad) * ratio));
        const y1 = Math.min(height, Math.ceil((y + Math.max(halfH, orbR) + pad) * ratio));
        if (x1 <= x0 || y1 <= y0) return;
        const pixels = ctx.createImageData(x1 - x0, y1 - y0), data = pixels.data;
        const bevel = Math.min(22, radius2 * .32), strength = prefs.refraction / 100;
        const profile = window.apioaiLiquidMaterial.refractionProfile(Math.min(halfW, halfH), bevel);
        const right = Math.max(x + halfW, orbX + orbR);
        const lensHalf = (right - x + halfW) / 2, lensX = right - lensHalf;
        const glass = this.glassPixels;
        for (let row = y0, i = 0; row < y1; row++) for (let col = x0; col < x1; col++, i += 4) {
            const px = (col + .5) / ratio, py = (row + .5) / ratio;
            const d = field(px, py), coverage = clamp(.5 - d * ratio, 0, 1);
            if (!coverage) {
                if (d < 9) { data[i + 2] = 18; data[i + 3] = 23 * (1 - d / 9) ** 2; }
                continue;
            }
            let nx = 0, ny = 0, rim = 0, shift = 0;
            if (d > -bevel) {
                nx = (field(px + .5, py) - field(px - .5, py));
                ny = (field(px, py + .5) - field(px, py - .5));
                const u = clamp(1 + d / bevel, 0, 1);
                const facing = -.55 * nx - .83 * ny;
                const lit = Math.max(0, facing), shaded = Math.max(0, -facing);
                const reflection = Math.exp(-Math.max(0, -d) * 1.5) * (.12 + .67 * lit ** 2 + .24 * shaded ** 3);
                const shoulder = Math.exp(-((u - .60) ** 2) / .045) * .23 * lit ** 2;
                const lip = Math.exp(-((d + 1.7) ** 2) / 2.4) * (.08 + .19 * shaded);
                rim = (reflection + shoulder - lip) * (1 - fill * .55);
                const edge = clamp(1 + d / profile.rim, 0, 1);
                shift = profile.amplitude * strength * profile.edgeMix * (.72 * edge + .28 * edge * edge * (3 - 2 * edge));
            }
            const face = profile.amplitude * strength * profile.face(-d);
            let tx = px - nx * shift - face * (.20 + .76 * (px - lensX) / lensHalf);
            let ty = py - ny * shift - face * (-.12 + .76 * (py - y) / halfH);
            if (contact) {
                const nx = (px - contactX) / contact.radius, ny = (py - contactY) / contact.radius;
                const w = Math.max(0, 1 - nx * nx - ny * ny) ** 2;
                tx += (contact.indent * nx - contact.dx) * w * .55;
                ty += (contact.indent * ny - contact.dy) * w * .55;
            }
            const sx = clamp(tx * ratio - .5, 0, width - 1), sy = clamp(ty * ratio - .5, 0, height - 1);
            const fx = Math.floor(sx), fy = Math.floor(sy), a = sx - fx, b = sy - fy;
            const tl = 4 * (fy * width + fx), tr = fx + 1 < width ? tl + 4 : tl;
            const down = fy + 1 < height ? width * 4 : 0;
            for (let c = 0; c < 3; c++) {
                const sample = (glass[tl+c]*(1-a) + glass[tr+c]*a)*(1-b) +
                    (glass[tl+down+c]*(1-a) + glass[tr+down+c]*a)*b;
                const face = sample * (1 - fill) + tint[c] * fill;
                data[i+c] = rim >= 0 ? face + (255 - face) * rim : face * (1 + rim);
            }
            data[i+3] = Math.round(255 * coverage);
        }
        ctx.clearRect(0, 0, width, height);
        ctx.putImageData(pixels, x0, y0);
        stage.dataset.fusion = 'ready';
    }
}
