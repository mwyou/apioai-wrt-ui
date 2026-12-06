'use strict';
(() => {
    const root = document.documentElement;
    const fusionURL = new URL('fusion.js', document.currentScript.src);
    const storageKey = 'apioai-liquid-glass.material';
    const opaqueMedia = matchMedia('(prefers-reduced-transparency: reduce), (prefers-contrast: more)');
    const groups = { navigation: '导航', buttons: '按钮', cards: '卡片', sliders: '滑块' };
    const layers = {
        frame: {label:'右侧基板'},
        navigation: {label:'边框、顶栏与侧栏', tint:.75, blur:4},
        navButtons: {label:'导航按钮（顶栏与侧栏）', blur:12},
        cards: {label:'右侧内容卡片', tint:2, blur:12},
        controls: {label:'内容区浮动控件', tint:3, blur:16},
        dialogs: {label:'弹窗与弹出菜单', tint:4, blur:22}
    };
    const maxRefraction = 300;
    const limits = { transparency: 100, blur: 32, refraction: maxRefraction, refractionWidth: 100, relief: 100, elasticity: 100 };
    const defaults = { finish: 'layered', refraction: 85, refractionWidth: 20, relief: 0, elasticity: 70, distance: 68, rounded: true, contrast: false,
        clearText: true, shape: 'circle', components: Object.keys(groups) };
    function normalize(raw) {
        const val = raw && typeof raw === 'object' ? raw : {};
        const percent = (key, max = 100) => Number.isFinite(val[key]) ? Math.min(max, Math.max(0, Math.round(val[key]))) : defaults[key];
        const overrides = {};
        for (const id of Object.keys(layers)) {
            const fields = val.layers?.[id];
            if (!fields || typeof fields !== 'object') continue;
            const layer = {};
            for (const [key, max] of Object.entries(limits))
                if (Number.isFinite(fields[key])) layer[key] = Math.max(0, Math.min(max, Math.round(fields[key])));
            if (['frost', 'clear'].includes(fields.finish)) layer.finish = fields.finish;
            if (Object.keys(layer).length) overrides[id] = layer;
        }
        return { finish: ['clear','frost'].includes(val.finish) ? val.finish : 'layered', refraction: percent('refraction', maxRefraction),
            refractionWidth: percent('refractionWidth'), relief: percent('relief'),
            layers: overrides, editing: Object.hasOwn(layers, val.editing) ? val.editing : 'all',
            elasticity: percent('elasticity'), distance: percent('distance'), rounded: val.rounded !== false, contrast: val.contrast === true,
            clearText: val.clearText !== false, shape: ['circle', 'capsule', 'panel'].includes(val.shape) ? val.shape : defaults.shape,
            components: Array.isArray(val.components) ? Object.keys(groups).filter(k => val.components.includes(k)) : Object.keys(groups) };
    }
    let stored;
    try { stored = JSON.parse(localStorage.getItem(storageKey)); } catch (_) {}
    let settings = normalize(stored);
    // Keep a visible tint at high transmission while the 100% endpoint still shows the full wallpaper.
    function tintedTransmission(parentTransparency, maxFill) {
        return 100 - Math.round(maxFill * Math.sqrt(1 - parentTransparency / 100));
    }
    function forLayer(id) {
        if (id === 'frame') {
            const surround = forLayer('navigation');
            return { ...settings, finish:surround.finish, blur:Math.floor(surround.blur / 2),
                transparency:tintedTransmission(surround.transparency, 60),
                refraction:0, relief:0, ...settings.layers.frame };
        }
        const depth = layers[id] || layers.cards;
        const global = window.apioaiAppearance?.get().transparency ?? 96;
        const transparency = id === 'navButtons' ? tintedTransmission(global, 100) :
            Math.max(0, Math.round(100 - (100 - global) * depth.tint));
        const finish = settings.finish === 'layered' ? 'frost' : settings.finish;
        return { ...settings, transparency, finish, blur: depth.blur, ...settings.layers[id] };
    }
    const main = document.querySelector('#maincontent.ag-main');
    const heading = main?.querySelector('.ag-heading');
    const scrollport = heading?.nextElementSibling;
    if (scrollport?.matches('.ag-content-scroll')) {
        const frame = document.createElement('div'), rim = document.createElement('div');
        frame.className = 'ag-frame-glass';
        rim.className = 'ag-window-rim';
        frame.setAttribute('aria-hidden', 'true');
        rim.setAttribute('aria-hidden', 'true');
        main.prepend(frame, rim);
        // Cut the entire opening in one path. Separate masks can leave seams at fractional zoom.
        const fit = () => {
            const outer = rim.getBoundingClientRect(), inner = frame.getBoundingClientRect();
            if (!outer.width || !outer.height || !inner.width || !inner.height) return;
            const x = inner.left - outer.left, y = inner.top - outer.top;
            const right = inner.right - outer.left, bottom = inner.bottom - outer.top;
            // The mask uses viewport coordinates. Match its radius to the rendered, possibly zoomed pane.
            const style = getComputedStyle(frame);
            const scale = inner.width / parseFloat(style.width);
            const r = Math.min(parseFloat(style.borderTopLeftRadius) * scale, inner.width / 2, inner.height / 2);
            const arc = 'a' + r + ' ' + r + ' 0 0 1 ';
            const opening = [
                'M', x+r, y, 'H', right-r, arc, r, r, 'V', bottom-r, arc, -r, r,
                'H', x+r, arc, -r, -r, 'V', y+r, arc, r, -r, 'Z'
            ].join(' ');
            const bounds = '0 0 ' + outer.width + ' ' + outer.height;
            const path = 'M0 0 H' + outer.width + ' V' + outer.height + ' H0 Z ' + opening;
            const mask = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + bounds + '" preserveAspectRatio="none">' +
                '<path fill-rule="evenodd" d="' + path + '"/></svg>';
            rim.style.maskImage = 'url("data:image/svg+xml,' + encodeURIComponent(mask) + '")';
        };
        fit();
        const resize = new ResizeObserver(fit);
        for (const el of [heading, main, frame]) resize.observe(el);
    }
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
    function edit(key, value) {
        const id = settings.editing;
        if (id === 'all' || !(key === 'finish' || Object.hasOwn(limits, key))) return save({[key]: value});
        save({layers: {...settings.layers, [id]: {...settings.layers[id], [key]: value}}});
    }
    // Coordinates are CSS pixels from the top left of the lens, independent of its position on screen.
    function refractionProfile(halfW, halfH, nominalRim, widthPercent = settings.refractionWidth) {
        const half = Math.min(halfW, halfH);
        const width = widthPercent / 100;
        const rim = Math.min(half, 2 + (nominalRim - 2) * Math.min(1, width / .2));
        const reach = Math.max(rim, 1.7 * half * width ** 1.4);
        const mix = width * width;
        const frequency = 2 * Math.PI / Math.max(38, Math.min(150, half * 1.15));
        return {
            reach,
            amplitude: Math.min(32, Math.max(.82 * rim, half * .24 * width)),
            sample(x, y, depth, nx, ny, relief, out) {
                const t = Math.min(1, Math.max(0, (reach - depth) / (.4 * reach)));
                const coverage = t * t * (3 - 2 * t);
                const face = mix * coverage;
                const edge = Math.max(0, 1 - Math.max(0, depth) / rim);
                const bend = (1 - mix) * (.72 * edge + .28 * edge * edge * (3 - 2 * edge));
                out.x = face * (.20 + .76 * (x / halfW - 1)) + nx * bend;
                out.y = face * (-.12 + .76 * (y / halfH - 1)) + ny * bend;

                // The gradient of one continuous height field supplies both components of the
                // underside normal. Fade it into the bevel so the perimeter keeps its profile.
                const amount = relief * coverage * (1 - edge);
                if (!amount) return;
                const u = frequency * x, v = frequency * y;
                const a = .48 * Math.cos(.93 * u + .36 * v + .6);
                const b = .38 * Math.cos(-.48 * u + .88 * v + 1.7);
                const c = .14 * Math.cos(1.27 * u - .94 * v + 2.2);
                out.x += amount * (.93 * a - .48 * b + 1.27 * c - out.x);
                out.y += amount * (.36 * a + .88 * b - .94 * c - out.y);
            }
        };
    }
    window.apioaiLiquidMaterial = { get: () => ({ ...settings, components: [...settings.components] }), forLayer, refractionProfile };
    paint();
    const contacts = new Map();

    function connectDrops(stage, distance) {
        const main = stage.querySelector('.ag-drop-demo'), satellite = stage.querySelector('.ag-drop-satellite');
        const halfW = main.offsetWidth / 2, halfH = main.offsetHeight / 2;
        const x = main.offsetLeft + halfW, y = main.offsetTop + halfH;
        const orbR = Math.min(halfH * .64, stage.clientWidth * .09);
        const start = x + halfW - orbR - 5;
        const end = Math.min(stage.clientWidth - orbR - 7, x + halfW + orbR * 3);
        const orbX = start + (end - start) * distance / 100;
        satellite.style.width = 2 * orbR + 'px';
        satellite.style.left = (orbX - orbR) + 'px';
        satellite.style.top = (y - orbR) + 'px';
        const radius = Math.min(halfW, halfH, parseFloat(getComputedStyle(main).borderTopLeftRadius));
        stage.dropSurface?.render({x, y, halfW, halfH, radius, orbX, orbR}, forLayer(settings.editing), contacts.get(main));
        return { start, end };
    }

    // LuCI may render this element before or after the immutable pack script loads.
    class MaterialSettings extends HTMLElement {
        connectedCallback() {
            if (this.firstElementChild) {
                this.dropObserver?.observe(this.querySelector('.ag-drop-stage'));
                window.addEventListener('apioai-appearance', this.repaint);
                opaqueMedia.addEventListener('change', this.repaint);
                this.repaint();
                return;
            }
            this.innerHTML = `
                <section class="ag-panel ag-glass ag-material-panel" aria-labelledby="ag-material-title">
                  <div class="ag-card-head"><h2 id="ag-material-title">水滴玻璃</h2>
                    <button class="btn" type="button" data-reset>恢复默认</button></div>
                  <div class="ag-material-layout">
                    <div class="ag-material-preview">
                      <div class="ag-drop-stage">
                        <canvas class="ag-drop-scene" aria-hidden="true"></canvas>
                        <canvas class="ag-drop-surface" aria-hidden="true"></canvas>
                        <button class="ag-drop-demo" type="button" aria-label="试按水滴玻璃" aria-describedby="ag-drop-instructions">
                          <span class="ag-drop-label">试按</span>
                        </button>
                        <button class="ag-drop-satellite" type="button" aria-label="移动小水滴" aria-describedby="ag-drop-instructions"></button>
                      </div>
                      <div class="ag-material-choice" data-choice="shape" role="group" aria-label="预览形状">
                        <button type="button" value="circle">圆形</button><button type="button" value="capsule">胶囊</button><button type="button" value="panel">面板</button>
                      </div>
                      <p class="ag-note" id="ag-drop-instructions">拖动试样的边缘，松手看它回弹。把小水滴拉近，两滴会连在一起。</p>
                    </div>
                    <div class="ag-material-controls">
                      <div class="ag-setting-row"><label for="ag-water-layer">调整图层</label><select id="ag-water-layer">
                        <option value="all">全局</option>${Object.entries(layers).map(([id, layer]) => '<option value="' + id + '">' + layer.label + '</option>').join('')}</select></div>
                      <div class="ag-setting-row" data-layer-only hidden><label for="ag-layer-transparency">本层透明度</label><div class="ag-material-range">
                        <input id="ag-layer-transparency" data-range="transparency" type="range" min="0" max="100"><output for="ag-layer-transparency"></output></div></div>
                      <div class="ag-setting-row"><span>材质</span><div class="ag-material-choice" data-choice="finish" role="group" aria-label="材质">
                        <button type="button" value="layered">按层级</button><button type="button" value="clear">清透</button><button type="button" value="frost">磨砂</button></div></div>
                      <div class="ag-setting-row" data-layer-only hidden><label for="ag-layer-blur">磨砂半径</label><div class="ag-material-range">
                        <input id="ag-layer-blur" data-range="blur" type="range" min="0" max="32"><output for="ag-layer-blur"></output></div></div>
                      <div class="ag-setting-row"><label for="ag-water-refraction">折射强度</label><div class="ag-material-range">
                        <input id="ag-water-refraction" data-range="refraction" type="range" min="0" max="${maxRefraction}"><output for="ag-water-refraction"></output></div></div>
                      <div class="ag-setting-row"><label for="ag-water-width">折射宽度</label><div class="ag-material-range">
                        <input id="ag-water-width" data-range="refractionWidth" type="range" min="0" max="100"><output for="ag-water-width"></output></div></div>
                      <div class="ag-setting-row"><label for="ag-water-relief">底面起伏</label><div class="ag-material-range">
                        <input id="ag-water-relief" data-range="relief" type="range" min="0" max="100" aria-describedby="ag-relief-help"><output for="ag-water-relief"></output></div></div>
                      <p class="ag-note" id="ag-relief-help">0% 为平滑底面。调高后，背景线条随底面坡度向不同方向弯折。折射宽度调到 100% 可铺满整块玻璃。</p>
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
            import(fusionURL.href).then(({ default: DropSurface }) => {
                stage.dropSurface = new DropSurface(stage);
                if (this.isConnected) redrawDrops();
            }).catch(() => {});
            this.dropObserver = new ResizeObserver(redrawDrops);
            this.dropObserver.observe(stage);
            const draw = () => {
                const material = forLayer(settings.editing);
                this.querySelector('#ag-water-layer').value = settings.editing;
                this.querySelectorAll('[data-layer-only]').forEach(row => { row.hidden = settings.editing === 'all'; });
                this.querySelector('[value=layered]').hidden = settings.editing !== 'all';
                this.querySelector('#ag-layer-blur').disabled = material.finish === 'clear';
                this.querySelector('[data-reset]').textContent = settings.editing === 'all' ? '恢复默认' : '恢复本层默认';
                this.querySelector('#ag-water-elasticity').closest('.ag-setting-row').hidden = settings.editing === 'frame';
                for (const shared of this.querySelectorAll('.ag-material-checks')) shared.hidden = settings.editing !== 'all';
                this.querySelector('.ag-drop-demo').dataset.shape = settings.shape;
                this.querySelectorAll('[data-choice] button').forEach(b => {
                    const values = settings.editing === 'all' ? settings : material;
                    b.setAttribute('aria-pressed', String(values[b.parentElement.dataset.choice] === b.value));
                });
                this.querySelectorAll('[data-range]').forEach(input => {
                    const value = material[input.dataset.range];
                    input.value = value;
                    const unit = input.dataset.range === 'blur' ? ' px' : '%';
                    input.setAttribute('aria-valuetext', value + unit);
                    input.nextElementSibling.value = value + unit;
                });
                this.querySelectorAll('[data-flag]').forEach(c => { c.checked = settings[c.dataset.flag]; });
                this.querySelectorAll('[data-component]').forEach(c => { c.checked = settings.components.includes(c.dataset.component); });
                redrawDrops();
            };
            this.repaint = draw;
            window.addEventListener('apioai-appearance', draw);
            opaqueMedia.addEventListener('change', draw);
            const droplet = stage.querySelector('.ag-drop-satellite');
            droplet.addEventListener('keydown', e => {
                const steps = { ArrowLeft: -2, ArrowRight: 2, Home: -100, End: 100 };
                if (!Object.hasOwn(steps, e.key)) return;
                e.preventDefault();
                save({ distance: settings.distance + steps[e.key] });
                draw();
            });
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
                if (button?.hasAttribute('data-reset')) {
                    if (settings.editing === 'all') save(defaults);
                    else {
                        const overrides = {...settings.layers};
                        delete overrides[settings.editing];
                        save({layers:overrides});
                    }
                }
                else if (button?.parentElement.dataset.choice) edit(button.parentElement.dataset.choice, button.value);
                else return;
                draw();
            });
            this.addEventListener('input', ({ target }) => {
                if (target.id === 'ag-water-layer') save({editing: target.value});
                else if (target.dataset.range) edit(target.dataset.range, target.valueAsNumber);
                else if (target.dataset.flag) save({ [target.dataset.flag]: target.checked });
                else if (target.dataset.component) save({ components: [...this.querySelectorAll('[data-component]:checked')].map(c => c.dataset.component) });
                else return;
                draw();
            });
            draw();
        }
        disconnectedCallback() {
            this.dropObserver?.disconnect();
            window.removeEventListener('apioai-appearance', this.repaint);
            opaqueMedia.removeEventListener('change', this.repaint);
        }
    }
    customElements.define('apioai-liquid-settings', MaterialSettings);

    // The neutral displacement field outside the contact disc leaves distant pixels in place.
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const navigation = '#ag-nav a, .ag-heading :is(a,button,[data-clickable=true])';
    const buttons = '.ag-round, .ag-primary, .ag-secondary, .ag-segmented button, button.btn, a.btn, .ag-material-choice button';
    const cards = '.ag-panel.ag-glass, .ag-hero.ag-glass, [data-water-native]';
    const svgNS = 'http://www.w3.org/2000/svg';
    let press, pending, sequence = 0, kernel, definitions;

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
    function draggedBackdrop(host, box, id) {
        const style = getComputedStyle(host);
        const native = style.backdropFilter || style.webkitBackdropFilter || '';
        const blur = Number(native.match(/blur\(([\d.]+)px\)/)?.[1] || 0);
        if (host.matches('.ag-drop-demo') || (!blur && !native.includes('#ag-glass-reading-') && !native.includes('#ag-liquid-'))) return null;
        // Blink paints a native backdrop inside the original border box even when
        // an SVG filter bends the foreground. Sample extra backdrop on all sides.
        const pad = Math.ceil(blur * 3 + 32);
        const plane = document.createElement('span');
        plane.className = 'ag-drag-backdrop';
        plane.setAttribute('aria-hidden', 'true');
        plane.style.width = (box.width + 2 * pad) + 'px';
        plane.style.height = (box.height + 2 * pad) + 'px';
        plane.style.zIndex = style.zIndex;
        host.before(plane);
        const origin = plane.getBoundingClientRect();
        plane.style.left = (box.left - origin.left - pad) + 'px';
        plane.style.top = (box.top - origin.top - pad) + 'px';
        let optics;
        const reference = host.style.getPropertyValue('--liquid-filter').match(/#([\w-]+)/)?.[1];
        const original = reference && document.getElementById(reference);
        // Keep the reading filter on the pulled-out part as well.
        let filter = native;
        if (original) {
            optics = original.cloneNode(true);
            optics.id = id + '-backdrop';
            optics.setAttribute('width', box.width + 2 * pad);
            optics.setAttribute('height', box.height + 2 * pad);
            for (const image of optics.querySelectorAll('feImage')) {
                image.setAttribute('x', pad);
                image.setAttribute('y', pad);
            }
            // Mid-grey keeps the newly exposed area outside the old normal map neutral.
            const neutral = svgNode('feFlood', { 'flood-color': '#808080', result: 'neutral' });
            const combined = svgNode('feMerge', { result: 'padded-normals' });
            combined.append(svgNode('feMergeNode', { in: 'neutral' }), svgNode('feMergeNode', { in: 'normals' }));
            const displacement = optics.querySelector('feDisplacementMap');
            displacement.before(neutral, combined);
            displacement.setAttribute('in2', 'padded-normals');
            definitions.append(optics);
            filter = native.replace(/url\([^)]*\)/g, url => url.match(/#([\w-]+)/)?.[1] === reference
                ? 'url("#' + optics.id + '")' : url);
        }
        plane.style.backdropFilter = plane.style.webkitBackdropFilter = filter;
        const w = box.width, h = box.height, r = Math.min(parseFloat(style.borderTopLeftRadius) || 0, w / 2, h / 2);
        const bounds = { x: 0, y: 0, width: w + 2 * pad, height: h + 2 * pad };
        const mask = svgNode('mask', { id: id + '-frost-mask', ...bounds, maskUnits: 'userSpaceOnUse',
            maskContentUnits: 'userSpaceOnUse', 'mask-type': 'luminance' });
        const polygon = svgNode('polygon', { fill: 'white' });
        let edge;
        if (blur) {
            // Feather only the sampled backdrop. The moving border, glyphs and hit target stay sharp.
            edge = svgNode('filter', { id: id + '-frost-edge', ...bounds, filterUnits: 'userSpaceOnUse' });
            const softness = Math.min(4, blur * .24);
            edge.append(svgNode('feMorphology', {operator: 'erode', radius: softness}),
                svgNode('feGaussianBlur', {stdDeviation: softness}));
            polygon.setAttribute('filter', 'url(#' + edge.id + ')');
            definitions.append(edge);
        }
        // The host keeps its own backdrop. Only newly exposed glass needs an extra sample.
        const originalBox = svgNode('rect', {x:pad, y:pad, width:w, height:h, rx:r, fill:'black'});
        mask.append(polygon, originalBox);
        definitions.append(mask);
        plane.style.maskImage = 'url("#' + mask.id + '")';
        const points = [];
        function line(x, y) {
            const last = points.at(-1);
            const steps = last ? Math.ceil(Math.hypot(x - last[0], y - last[1]) / 6) : 1;
            for (let i = 1; i <= steps; i++) points.push(last ? [last[0] + (x-last[0])*i/steps, last[1] + (y-last[1])*i/steps] : [x,y]);
        }
        function corner(x, y, angle) {
            const steps = Math.max(1, Math.ceil(Math.PI * r / 6));
            for (let i = 0; i <= steps; i++) {
                const a = angle + Math.PI * i / (2 * steps);
                line(x + r * Math.cos(a), y + r * Math.sin(a));
            }
        }
        corner(w-r, r, -Math.PI/2); corner(w-r, h-r, 0);
        corner(r, h-r, Math.PI/2); corner(r, r, Math.PI);
        line(points[0][0], points[0][1]);
        return {plane, optics, points, pad, mask, edge, polygon};
    }
    function bendBackdrop(p) {
        const {plane, points, pad, polygon} = p.backdrop;
        plane.style.clipPath = 'circle(' + p.radius + 'px at ' + (pad+p.cx) + 'px ' + (pad+p.cy) + 'px)';
        const outline = points.map(([x,y]) => {
            let tx = x, ty = y;
            if (Math.hypot(x - p.cx, y - p.cy) < p.radius + Math.hypot(p.dx, p.dy)) {
                for (let i = 0; i < 10; i++) {
                    const nx = (tx - p.cx) / p.radius, ny = (ty - p.cy) / p.radius;
                    const w = Math.max(0, 1 - nx*nx - ny*ny) ** 2;
                    tx = x + (p.dx - p.indent*nx) * w;
                    ty = y + (p.dy - p.indent*ny) * w;
                }
            }
            return [(pad+tx).toFixed(2), (pad+ty).toFixed(2)];
        });
        polygon.setAttribute('points', outline.map(point => point.join(',')).join(' '));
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
        const backdrop = draggedBackdrop(host, box, id);
        host.dataset.waterContact = id;
        host.style.setProperty('--contact-filter', 'url("#' + id + '")');
        return { filter, image, field, glint, backdrop };
    }
    function draw(p) {
        const { radius, dx, dy, indent, cx, cy } = p;
        p.image.setAttribute('x', cx - radius);
        p.image.setAttribute('y', cy - radius);
        const a = 2 * indent / radius, bx = (-dx - indent) / radius, by = (-dy - indent) / radius;
        p.field.setAttribute('values', [a,0,bx,0,.5, 0,a,by,0,.5, 0,0,0,0,.5, 0,0,0,0,1].join(' '));
        const light = Math.abs(indent) / radius * .85;
        p.glint.setAttribute('values', [0,0,0,0,1, 0,0,0,0,1, 0,0,0,0,1, -light,-light,1.25*light,0,0].join(' '));
        if (p.backdrop) bendBackdrop(p);
        if (p.stage) connectDrops(p.stage, settings.distance);
    }
    function clear(p) {
        cancelAnimationFrame(p.frame);
        p.host.style.removeProperty('--contact-filter');
        delete p.host.dataset.waterContact;
        p.filter.remove();
        if (p.backdrop) {
            p.backdrop.plane.remove();
            p.backdrop.optics?.remove();
            p.backdrop.edge?.remove();
            p.backdrop.mask.remove();
        }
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
            const envelope = (1 - t) ** 2 * Math.exp(-2.2 * t);
            const recoil = envelope * Math.cos(7.8 * t);
            p.dx = initial.dx * recoil;
            p.dy = initial.dy * recoil;
            p.indent = initial.indent * envelope;
            draw(p);
            p.frame = requestAnimationFrame(settle);
        }
        p.frame = requestAnimationFrame(settle);
    }
    function begin(host, x, y, id) {
        const demo = host.matches('.ag-drop-demo'), card = host.matches(cards);
        const group = card ? 'cards' : host.matches(navigation) ? 'navigation' : 'buttons';
        const layer = demo ? settings.editing : host.closest('[data-water-layer]')?.dataset.waterLayer || (card ? 'cards' : 'controls');
        const elasticity = forLayer(layer).elasticity;
        if (motion.matches || !elasticity || (!demo && !settings.components.includes(group))) return;
        release();
        const box = host.getBoundingClientRect();
        const radius = Math.max(11, Math.min(card ? 82 : 56, box.width * .46, box.height * .9));
        const previous = contacts.get(host);
        let from = { cx: x - box.left, cy: y - box.top, dx: 0, dy: 0, indent: 0 };
        if (previous && Math.hypot(from.cx - previous.cx, from.cy - previous.cy) < radius)
            from = { cx: previous.cx, cy: previous.cy, dx: previous.dx, dy: previous.dy, indent: previous.indent };
        if (previous) clear(previous);
        const p = { host, radius, id, startX: x, startY: y, nextX: x, nextY: y, from, began: performance.now(),
            force: elasticity / 100, stage: demo ? host.closest('.ag-drop-stage') : null, ...mount(host, box, radius) };
        press = p;
        contacts.set(host, p);
        position(p, p.began);
    }
    document.addEventListener('pointerdown', e => {
        if (!e.isPrimary || e.button !== 0 || !(e.target instanceof Element)) return;
        if (e.target.closest('.ag-periods')) return;
        const host = e.target.closest('.ag-drop-demo,' + navigation + ',' + buttons + ',' + cards);
        if (!host || host.matches(':disabled') || (host.matches(cards) && e.target.closest('button,a,input,select,textarea,label,fieldset,.ag-material-preview,[contenteditable]'))) return;
        if (host.matches('.ag-drop-demo')) {
            begin(host, e.clientX, e.clientY, e.pointerId);
            if (press?.stage) host.setPointerCapture(e.pointerId);
        } else {
            pending = {host, id:e.pointerId, x:e.clientX, y:e.clientY};
        }
    });
    document.addEventListener('pointermove', e => {
        if (pending?.id === e.pointerId) {
            if (Math.hypot(e.clientX - pending.x, e.clientY - pending.y) < 6) return;
            const {host, x, y, id} = pending;
            pending = null;
            if (!host.isConnected || !(e.buttons & 1)) return;
            begin(host, x, y, id);
        }
        const p = press;
        if (!p || p.id !== e.pointerId) return;
        p.nextX = e.clientX; p.nextY = e.clientY;
        if (!p.frame) p.frame = requestAnimationFrame(t => position(p, t));
    }, { passive: true });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) document.addEventListener(type, e => {
        if (pending?.id === e.pointerId) pending = null;
        if (press?.id === e.pointerId) release(e.type === 'pointerup');
    });
    document.addEventListener('keydown', e => {
        if (e.repeat || !e.target.matches?.('.ag-drop-demo') || ![' ', 'Enter'].includes(e.key)) return;
        const box = e.target.getBoundingClientRect();
        begin(e.target, box.left + box.width / 2, box.top + box.height / 2, 'key');
    });
    document.addEventListener('keyup', () => { if (press?.id === 'key') release(); });
    function stop() { pending = press = null; for (const p of contacts.values()) clear(p); }
    window.addEventListener('blur', stop);
    motion.addEventListener('change', () => { if (motion.matches) stop(); });
})();
