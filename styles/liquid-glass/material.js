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

    // Join the two silhouettes only while they are close enough for a liquid neck.
    function connectDrops(stage, distance) {
        const main = stage.querySelector('.ag-drop-demo'), satellite = stage.querySelector('.ag-drop-satellite');
        const path = stage.querySelector('.ag-drop-bridge path'), radius = satellite.offsetWidth / 2;
        const edge = main.offsetLeft + main.offsetWidth, cy = main.offsetTop + main.offsetHeight / 2;
        const start = edge - radius, end = Math.min(stage.clientWidth - radius - 5, edge + radius + 52);
        const cx = start + (end - start) * distance / 100, sy = cy + radius * .28;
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
                          <span class="ag-drop-skin" aria-hidden="true"></span><span class="ag-drop-label">试按</span>
                        </button>
                        <span class="ag-drop-satellite" aria-hidden="true"></span>
                      </div>
                      <div class="ag-material-choice" data-choice="shape" role="group" aria-label="预览形状">
                        <button type="button" value="circle">圆形</button><button type="button" value="capsule">胶囊</button><button type="button" value="panel">面板</button>
                      </div>
                      <p class="ag-note" id="ag-drop-instructions">按住试样拖动后松手。把小水滴拉近，两滴会连在一起。</p>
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

    // Deform only the material. The label, hit target and scrolling layout stay in place.
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const navigation = '#ag-nav a, #ag-tabs :is(a,button)';
    const buttons = '.ag-round, .ag-primary, .ag-segmented button, button.btn, a.btn, .ag-material-choice button';
    const cards = '.ag-panel.ag-glass, .ag-hero.ag-glass';
    let press;
    function position(p, x, y) {
        const dx = Math.tanh((x - p.x) / 44), dy = Math.tanh((y - p.y) / 44);
        const force = p.force, distance = Math.min(1, Math.hypot(dx, dy)), direction = Math.atan2(dy, dx);
        const travel = p.demo ? 25 : p.card ? 3 : 6;
        const sx = 1 + force * (.07 + .19 * distance), sy = 1 - force * (.055 + .085 * distance);
        p.skin.style.transform = 'translate(' + dx * travel * force + 'px,' + dy * travel * force + 'px) rotate(' + direction +
            'rad) scale(' + sx + ',' + sy + ') rotate(' + -direction + 'rad)';
        p.skin.style.setProperty('--shine-x', (32 + dx * 18) + '%');
        p.skin.style.setProperty('--shine-y', (15 + dy * 14) + '%');
    }
    function reset(p) {
        if (p.skin.dataset.waterContact !== p.token) return;
        p.skin.style.removeProperty('transform');
        p.skin.style.removeProperty('--shine-x');
        p.skin.style.removeProperty('--shine-y');
        p.host.classList.remove('ag-water-contact');
        delete p.skin.dataset.waterContact;
        if (!p.demo) p.skin.remove();
    }
    function release(animate = true) {
        const p = press;
        if (!p) return;
        press = null;
        cancelAnimationFrame(p.frame);
        if (!animate || motion.matches || !p.skin.animate) { reset(p); return; }
        const rebound = p.skin.animate([
            { transform: p.skin.style.transform, offset: 0 },
            { transform: 'scale(' + (1 - .07 * p.force) + ',' + (1 + .055 * p.force) + ')', offset: .46 },
            { transform: 'scale(' + (1 + .027 * p.force) + ',' + (1 - .018 * p.force) + ')', offset: .73 },
            { transform: 'none' }
        ], { duration: 260 + 270 * p.force, easing: 'ease-out', fill: 'forwards' });
        rebound.onfinish = () => { reset(p); rebound.cancel(); };
    }
    let sequence = 0;
    function begin(host, x, y, id) {
        release(false);
        const demo = host.matches('.ag-drop-demo'), card = host.matches(cards);
        const group = card ? 'cards' : host.matches(navigation) ? 'navigation' : 'buttons';
        if (motion.matches || !settings.elasticity || (!demo && !settings.components.includes(group))) return;
        let skin = demo ? host.querySelector('.ag-drop-skin') : host.querySelector(':scope > .ag-water-film');
        if (!skin) {
            skin = document.createElement('span');
            skin.className = 'ag-water-film';
            skin.setAttribute('aria-hidden', 'true');
            host.append(skin);
        }
        for (const animation of skin.getAnimations()) animation.cancel();
        const token = String(++sequence);
        skin.dataset.waterContact = token;
        host.classList.add('ag-water-contact');
        press = { host, skin, x, y, id, token, demo, card, force: settings.elasticity / 100 * (card ? .16 : 1) };
        position(press, x, y);
    }
    document.addEventListener('pointerdown', e => {
        if (!e.isPrimary || e.button !== 0 || !(e.target instanceof Element)) return;
        const host = e.target.closest('.ag-drop-demo,' + navigation + ',' + buttons + ',' + cards);
        if (!host || host.matches(':disabled') || (host.matches(cards) && e.target.closest('button,a,input,select,textarea,label,fieldset,.ag-material-preview,[contenteditable]'))) return;
        begin(host, e.clientX, e.clientY, e.pointerId);
        if (press?.demo) host.setPointerCapture(e.pointerId);
    });
    document.addEventListener('pointermove', e => {
        const p = press;
        if (!p || p.id !== e.pointerId) return;
        p.nextX = e.clientX; p.nextY = e.clientY;
        if (!p.frame) p.frame = requestAnimationFrame(() => { p.frame = 0; position(p, p.nextX, p.nextY); });
    }, { passive: true });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) document.addEventListener(type, e => {
        if (press?.id === e.pointerId) release(type === 'pointerup');
    });
    document.addEventListener('keydown', e => {
        if (!e.repeat && e.target.matches?.('.ag-drop-demo') && [' ', 'Enter'].includes(e.key)) begin(e.target, 0, 0, 'key');
    });
    document.addEventListener('keyup', () => { if (press?.id === 'key') release(); });
    window.addEventListener('blur', () => release(false));
    motion.addEventListener('change', () => release(false));
})();
