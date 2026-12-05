'use strict';
(() => {
    const root = document.documentElement;
    const storageKey = 'apioai-liquid-glass.material';
    const groups = { navigation: '导航', buttons: '按钮', cards: '卡片', sliders: '滑块' };
    const defaults = { finish: 'clear', refraction: 62, elasticity: 70, distance: 38, rounded: true, contrast: false,
        clearText: true, shape: 'capsule', components: Object.keys(groups) };
    function normalize(raw) {
        const val = raw && typeof raw === 'object' ? raw : {};
        const percent = key => Number.isFinite(val[key]) ? Math.min(100, Math.max(0, Math.round(val[key]))) : defaults[key];
        return { finish: val.finish === 'frost' ? 'frost' : 'clear', refraction: percent('refraction'),
            elasticity: percent('elasticity'), distance: percent('distance'), rounded: val.rounded !== false, contrast: val.contrast === true,
            clearText: val.clearText !== false, shape: ['circle', 'capsule', 'panel'].includes(val.shape) ? val.shape : 'capsule',
            components: Array.isArray(val.components) ? Object.keys(groups).filter(k => val.components.includes(k)) : Object.keys(groups) };
    }
    let stored;
    try { stored = JSON.parse(localStorage.getItem(storageKey)); } catch (_) {}
    let settings = normalize(stored);
    function paint() {
        root.dataset.liquidFinish = settings.finish;
        root.dataset.liquidRound = String(settings.rounded);
        root.dataset.liquidContrast = String(settings.contrast);
        root.dataset.liquidText = String(settings.clearText);
        root.dataset.liquidComponents = settings.components.join(' ');
        root.style.setProperty('--water-refraction', String(settings.refraction / 100));
        root.style.setProperty('--water-elasticity', String(settings.elasticity / 100));
        window.dispatchEvent(new Event('apioai-material'));
    }
    function save(change) {
        settings = normalize({ ...settings, ...change });
        try { localStorage.setItem(storageKey, JSON.stringify(settings)); } catch (_) {}
        paint();
    }
    window.apioaiLiquidMaterial = { get: () => ({ ...settings, components: [...settings.components] }) };
    paint();
    const contacts = new Map();

    // Join the two silhouettes only while they are close enough for a liquid neck.
    function connectDrops(stage, distance) {
        const main = stage.querySelector('.ag-drop-demo'), satellite = stage.querySelector('.ag-drop-satellite');
        const path = stage.querySelector('.ag-drop-bridge path'), radius = satellite.offsetWidth / 2;
        const restEdge = main.offsetLeft + main.offsetWidth, restY = main.offsetTop + main.offsetHeight / 2;
        const start = restEdge - radius, end = Math.min(stage.clientWidth - radius - 5, restEdge + radius + 52);
        const cx = start + (end - start) * distance / 100, sy = restY + radius * .28;
        let edge = restEdge, cy = restY;
        const p = contacts.get(main);
        if (p) {
            // Invert the sampling displacement at the attachment on the main drop.
            for (let i = 0; i < 4; i++) {
                const nx = (edge - main.offsetLeft - p.cx) / p.radius, ny = (cy - main.offsetTop - p.cy) / p.radius;
                const w = Math.max(0, 1 - nx * nx - ny * ny) ** 2;
                edge = restEdge + (p.dx - p.indent * nx) * w;
                cy = restY + (p.dy - p.indent * ny) * w;
            }
        }
        satellite.style.left = (cx - radius) + 'px';
        satellite.style.top = (sy - radius) + 'px';
        satellite.style.opacity = Math.min(1, distance / 18);
        const gap = cx - radius - edge;
        const reach = Math.max(1, Math.min(radius * 1.65, (end - radius - edge) * .82));
        const tension = Math.max(0, Math.min(1, 1 - gap / reach));
        if (tension === 0 || distance === 0) path.removeAttribute('d');
        else {
            const x1 = edge - 5, x2 = cx - radius * .72, middle = (x1 + x2) / 2;
            const a = radius * .93 * tension, b = radius * .64 * tension, waist = radius * .36 * tension * tension;
            const y = (cy + sy) / 2;
            const left = (x1 + middle) / 2, right = (x2 + middle) / 2;
            path.setAttribute('d', [
                ['M', x1, cy-a], ['C', left, cy-a, left, y-waist, middle, y-waist],
                ['C', right, y-waist, right, sy-b, x2, sy-b], ['L', x2, sy+b],
                ['C', right, sy+b, right, y+waist, middle, y+waist], ['C', left, y+waist, left, cy+a, x1, cy+a], ['Z']
            ].map(segment => segment.join(' ')).join(' '));
        }
        return { start, end };
    }

    // LuCI may render this element before or after the immutable pack script loads.
    class MaterialSettings extends HTMLElement {
        connectedCallback() {
            if (this.firstElementChild) {
                this.dropObserver?.observe(this.querySelector('.ag-drop-stage'));
                return;
            }
            this.innerHTML = `
                <section class="ag-panel ag-glass ag-material-panel" aria-labelledby="ag-material-title">
                  <div class="ag-card-head"><h2 id="ag-material-title">水滴玻璃</h2>
                    <button class="btn" type="button" data-reset>恢复默认</button></div>
                  <div class="ag-material-layout">
                    <div class="ag-material-preview">
                      <div class="ag-drop-stage">
                        <svg class="ag-drop-bridge" aria-hidden="true"><path></path></svg>
                        <button class="ag-drop-demo" type="button" aria-label="试按水滴玻璃" aria-describedby="ag-drop-instructions">
                          <span class="ag-drop-label">试按</span>
                        </button>
                        <span class="ag-drop-satellite" aria-hidden="true"></span>
                      </div>
                      <div class="ag-material-choice" data-choice="shape" role="group" aria-label="预览形状">
                        <button type="button" value="circle">圆形</button><button type="button" value="capsule">胶囊</button><button type="button" value="panel">面板</button>
                      </div>
                      <p class="ag-note" id="ag-drop-instructions">拖动试样的边缘，松手看它回弹。把小水滴拉近，两滴会连在一起。</p>
                    </div>
                    <div class="ag-material-controls">
                      <div class="ag-setting-row"><span>材质</span><div class="ag-material-choice" data-choice="finish" role="group" aria-label="材质">
                        <button type="button" value="clear">清透</button><button type="button" value="frost">磨砂</button></div></div>
                      <div class="ag-setting-row"><label for="ag-water-refraction">折射强度</label><div class="ag-material-range">
                        <input id="ag-water-refraction" data-range="refraction" type="range" min="0" max="100"><output for="ag-water-refraction"></output></div></div>
                      <div class="ag-setting-row"><label for="ag-water-elasticity">弹性反馈</label><div class="ag-material-range">
                        <input id="ag-water-elasticity" data-range="elasticity" type="range" min="0" max="100"><output for="ag-water-elasticity"></output></div></div>
                      <div class="ag-setting-row"><label for="ag-water-distance">水滴间距</label><div class="ag-material-range">
                        <input id="ag-water-distance" data-range="distance" type="range" min="0" max="100"><output for="ag-water-distance"></output></div></div>
                      <div class="ag-material-checks">
                        <label><input type="checkbox" data-flag="rounded">圆润边缘</label>
                        <label><input type="checkbox" data-flag="clearText">增强文字清晰度</label>
                        <label><input type="checkbox" data-flag="contrast">增强背景对比</label>
                      </div>
                      <fieldset class="ag-material-checks"><legend>效果应用范围</legend></fieldset>
                    </div>
                  </div>
                </section>`;
            const fieldset = this.querySelector('fieldset');
            for (const [key, name] of Object.entries(groups)) {
                const label = document.createElement('label'), input = document.createElement('input');
                input.type = 'checkbox';
                input.dataset.component = key;
                label.append(input, name);
                fieldset.append(label);
            }
            const stage = this.querySelector('.ag-drop-stage');
            const redrawDrops = () => connectDrops(stage, settings.distance);
            this.dropObserver = new ResizeObserver(redrawDrops);
            this.dropObserver.observe(stage);
            const draw = () => {
                this.querySelector('.ag-drop-demo').dataset.shape = settings.shape;
                this.querySelectorAll('[data-choice] button').forEach(b =>
                    b.setAttribute('aria-pressed', String(settings[b.parentElement.dataset.choice] === b.value)));
                this.querySelectorAll('[data-range]').forEach(input => {
                    const value = settings[input.dataset.range];
                    input.value = value;
                    input.setAttribute('aria-valuetext', value + '%');
                    input.nextElementSibling.value = value + '%';
                });
                this.querySelectorAll('[data-flag]').forEach(c => { c.checked = settings[c.dataset.flag]; });
                this.querySelectorAll('[data-component]').forEach(c => { c.checked = settings.components.includes(c.dataset.component); });
                redrawDrops();
            };
            const droplet = stage.querySelector('.ag-drop-satellite');
            let dragging;
            droplet.addEventListener('pointerdown', e => {
                if (!e.isPrimary || e.button !== 0) return;
                droplet.setPointerCapture(e.pointerId);
                const { start, end } = redrawDrops();
                dragging = { id: e.pointerId, x: e.clientX, initial: settings.distance, span: Math.max(1, end - start) };
            });
            droplet.addEventListener('pointermove', e => {
                if (dragging?.id !== e.pointerId) return;
                const value = Math.round(Math.min(100, Math.max(0, dragging.initial + (e.clientX - dragging.x) * 100 / dragging.span)));
                const input = this.querySelector('[data-range="distance"]');
                input.value = value;
                input.nextElementSibling.value = value + '%';
                connectDrops(stage, value);
            });
            for (const event of ['pointerup','pointercancel','lostpointercapture']) droplet.addEventListener(event, e => {
                if (dragging?.id !== e.pointerId) return;
                dragging = null;
                if (event === 'pointerup') save({ distance: this.querySelector('[data-range="distance"]').valueAsNumber });
                draw();
            });
            this.addEventListener('click', event => {
                const button = event.target.closest('button');
                if (button?.hasAttribute('data-reset')) save(defaults);
                else if (button?.parentElement.dataset.choice) save({ [button.parentElement.dataset.choice]: button.value });
                else return;
                draw();
            });
            this.addEventListener('input', ({ target }) => {
                if (target.dataset.range) save({ [target.dataset.range]: target.valueAsNumber });
                else if (target.dataset.flag) save({ [target.dataset.flag]: target.checked });
                else if (target.dataset.component) save({ components: [...this.querySelectorAll('[data-component]:checked')].map(c => c.dataset.component) });
                else return;
                draw();
            });
            draw();
        }
        disconnectedCallback() { this.dropObserver?.disconnect(); }
    }
    customElements.define('apioai-liquid-settings', MaterialSettings);

    // The neutral displacement field outside the contact disc leaves distant pixels in place.
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const navigation = '#ag-nav a, #ag-tabs :is(a,button)';
    const buttons = '.ag-round, .ag-primary, .ag-secondary, .ag-segmented button, button.btn, a.btn, .ag-material-choice button';
    const cards = '.ag-panel.ag-glass, .ag-hero.ag-glass';
    const svgNS = 'http://www.w3.org/2000/svg';
    let press, sequence = 0, kernel, definitions;

    function svgNode(tag, attrs) {
        const node = document.createElementNS(svgNS, tag);
        for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
        return node;
    }
    function contactKernel() {
        if (kernel) return kernel;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 96;
        const ctx = canvas.getContext('2d'), pixels = ctx.createImageData(96, 96);
        for (let y = 0; y < 96; y++) for (let x = 0; x < 96; x++) {
            const nx = (x + .5) / 48 - 1, ny = (y + .5) / 48 - 1;
            const w = 255 * Math.max(0, 1 - nx * nx - ny * ny) ** 2;
            const i = 4 * (96 * y + x);
            pixels.data[i] = w * (.5 + nx / 2);
            pixels.data[i + 1] = w * (.5 + ny / 2);
            pixels.data[i + 2] = w;
            pixels.data[i + 3] = 255;
        }
        ctx.putImageData(pixels, 0, 0);
        kernel = canvas.toDataURL();
        return kernel;
    }
    function mount(host, box, radius) {
        if (!definitions) {
            const svg = svgNode('svg', { width: 0, height: 0, 'aria-hidden': true, focusable: false });
            svg.style.cssText = 'position:absolute;pointer-events:none';
            definitions = svgNode('defs', {});
            svg.append(definitions);
            document.body.append(svg);
        }
        const id = 'ag-contact-' + ++sequence;
        const bounds = { x: -48, y: -48, width: Math.ceil(box.width) + 96, height: Math.ceil(box.height) + 96 };
        const filter = svgNode('filter', { id, ...bounds, filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' });
        const image = svgNode('feImage', { href: contactKernel(), width: 2 * radius, height: 2 * radius, preserveAspectRatio: 'none', result: 'contact' });
        const field = svgNode('feColorMatrix', { ...bounds, type: 'matrix', result: 'field' });
        const warp = svgNode('feDisplacementMap', { ...bounds, in: 'SourceGraphic', in2: 'field', scale: radius, xChannelSelector: 'R', yChannelSelector: 'G', result: 'bent' });
        const glint = svgNode('feColorMatrix', { in: 'contact', type: 'matrix', result: 'glint' });
        filter.append(image, field, warp, glint, svgNode('feComposite', { in: 'glint', in2: 'bent', operator: 'atop', ...bounds }));
        definitions.append(filter);
        host.dataset.waterContact = id;
        host.style.setProperty('--contact-filter', 'url("#' + id + '")');
        return { filter, image, field, glint };
    }
    function draw(p) {
        const { radius, dx, dy, indent, cx, cy } = p;
        p.image.setAttribute('x', cx - radius);
        p.image.setAttribute('y', cy - radius);
        const a = 2 * indent / radius, bx = (-dx - indent) / radius, by = (-dy - indent) / radius;
        p.field.setAttribute('values', [a,0,bx,0,.5, 0,a,by,0,.5, 0,0,0,0,.5, 0,0,0,0,1].join(' '));
        const light = Math.abs(indent) / radius * .85;
        p.glint.setAttribute('values', [0,0,0,0,1, 0,0,0,0,1, 0,0,0,0,1, -light,-light,1.25*light,0,0].join(' '));
        if (p.stage) connectDrops(p.stage, settings.distance);
    }
    function clear(p) {
        cancelAnimationFrame(p.frame);
        p.host.style.removeProperty('--contact-filter');
        delete p.host.dataset.waterContact;
        p.filter.remove();
        contacts.delete(p.host);
        if (p.stage) connectDrops(p.stage, settings.distance);
    }
    function position(p, now) {
        const x = p.nextX, y = p.nextY;
        const length = Math.hypot(x - p.startX, y - p.startY);
        const amount = p.radius * .47 * p.force * Math.tanh(length / (p.radius * .54));
        p.dx = length ? (x - p.startX) / length * amount : 0;
        p.dy = length ? (y - p.startY) / length * amount : 0;
        const box = p.host.getBoundingClientRect();
        p.cx = Math.max(0, Math.min(box.width, x - box.left - p.dx)) + p.dx;
        p.cy = Math.max(0, Math.min(box.height, y - box.top - p.dy)) + p.dy;
        p.indent = -.27 * p.radius * p.force;
        const blend = Math.max(0, 1 - (now - p.began) / 85) ** 2;
        for (const key of ['cx', 'cy', 'dx', 'dy', 'indent']) p[key] += (p.from[key] - p[key]) * blend;
        draw(p);
        p.frame = blend > 0 ? requestAnimationFrame(t => position(p, t)) : 0;
    }
    function release(animate = true) {
        const p = press;
        if (!p) return;
        press = null;
        cancelAnimationFrame(p.frame);
        if (!animate || motion.matches || !p.host.isConnected) { clear(p); return; }
        const initial = { dx: p.dx, dy: p.dy, indent: p.indent };
        const start = performance.now(), duration = 400 + 140 * p.force;
        function settle(now) {
            const t = Math.max(0, (now - start) / duration);
            if (t >= 1 || !p.host.isConnected) { clear(p); return; }
            const k = (1 - t) ** 2 * Math.exp(-2.2 * t) * Math.cos(7.8 * t);
            for (const key of ['dx', 'dy', 'indent']) p[key] = initial[key] * k;
            draw(p);
            p.frame = requestAnimationFrame(settle);
        }
        p.frame = requestAnimationFrame(settle);
    }
    function begin(host, x, y, id) {
        const demo = host.matches('.ag-drop-demo'), card = host.matches(cards);
        const group = card ? 'cards' : host.matches(navigation) ? 'navigation' : 'buttons';
        if (motion.matches || !settings.elasticity || (!demo && !settings.components.includes(group))) return;
        release();
        const box = host.getBoundingClientRect();
        const radius = Math.max(11, Math.min(card ? 82 : 56, box.width * .46, box.height * .9));
        const previous = contacts.get(host);
        let from = { cx: x - box.left, cy: y - box.top, dx: 0, dy: 0, indent: 0 };
        if (previous && Math.hypot(from.cx - previous.cx, from.cy - previous.cy) < radius)
            from = { cx: previous.cx, cy: previous.cy, dx: previous.dx, dy: previous.dy, indent: previous.indent };
        if (previous) clear(previous);
        const p = { host, radius, id, startX: x, startY: y, nextX: x, nextY: y, from, began: performance.now(),
            force: settings.elasticity / 100, stage: demo ? host.closest('.ag-drop-stage') : null, ...mount(host, box, radius) };
        press = p;
        contacts.set(host, p);
        position(p, p.began);
    }
    document.addEventListener('pointerdown', e => {
        if (!e.isPrimary || e.button !== 0 || !(e.target instanceof Element)) return;
        const host = e.target.closest('.ag-drop-demo,' + navigation + ',' + buttons + ',' + cards);
        if (!host || host.matches(':disabled') || (host.matches(cards) && e.target.closest('button,a,input,select,textarea,label,fieldset,.ag-material-preview,[contenteditable]'))) return;
        begin(host, e.clientX, e.clientY, e.pointerId);
        if (press?.stage) host.setPointerCapture(e.pointerId);
    });
    document.addEventListener('pointermove', e => {
        const p = press;
        if (!p || p.id !== e.pointerId) return;
        p.nextX = e.clientX; p.nextY = e.clientY;
        if (!p.frame) p.frame = requestAnimationFrame(t => position(p, t));
    }, { passive: true });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) document.addEventListener(type, e => {
        if (press?.id === e.pointerId) release();
    });
    document.addEventListener('keydown', e => {
        if (e.repeat || !e.target.matches?.('.ag-drop-demo') || ![' ', 'Enter'].includes(e.key)) return;
        const box = e.target.getBoundingClientRect();
        begin(e.target, box.left + box.width / 2, box.top + box.height / 2, 'key');
    });
    document.addEventListener('keyup', () => { if (press?.id === 'key') release(); });
    function stop() { press = null; for (const p of contacts.values()) clear(p); }
    window.addEventListener('blur', stop);
    motion.addEventListener('change', () => { if (motion.matches) stop(); });
})();
