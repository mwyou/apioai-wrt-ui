'use strict';
(() => {
    const svgNS = 'http://www.w3.org/2000/svg';
    const nativePanes = '.ag-view :is(.cbi-section, .panel):not(#cbi-network-interface, .ag-panel, .ag-panel *, .cbi-section *, .panel *, .modal *), #cbi-network-interface .cbi-section-table-row';
    const overlays = '.ag-login, #modal_overlay > .modal, .cbi-dropdown > ul, .ag-suggestions';
    const navigationButtons = '#ag-nav a, .ag-heading :is(button,a,[data-indicator])';
    const surfaces = '.ag-frame-glass, .ag-window-rim, .ag-drop-demo, .ag-hero, .ag-panel.ag-glass, .ag-sidebar, .ag-round, .ag-segmented, input[type=search], ' + navigationButtons + ', ' + overlays + ', ' + nativePanes;
    const reduced = matchMedia('(prefers-reduced-transparency: reduce), (prefers-contrast: more)');
    // An SVG filter on the backdrop is currently enabled only on Blink.
    const blink = navigator.userAgentData?.brands?.some(b => b.brand === 'Chromium') ??
        /(?:Chrome|Chromium)\/\d+/.test(navigator.userAgent);
    if (!window.ResizeObserver) return;
    const refracts = blink && CSS.supports('backdrop-filter', 'url("#liquid")');

    function svgNode(name, attrs) {
        const node = document.createElementNS(svgNS, name);
        for (const [attribute, value] of Object.entries(attrs)) node.setAttribute(attribute, value);
        return node;
    }

    // Encode horizontal and vertical offsets in R and G. Mid-grey samples the original pixel.
    function normalMap(width, height, radius, profile, relief) {
        const factor = Math.min(1, 480 / Math.max(width, height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(width * factor));
        canvas.height = Math.max(1, Math.round(height * factor));
        const ctx = canvas.getContext('2d', {willReadFrequently: true});
        const pixels = ctx.createImageData(canvas.width, canvas.height);
        const offset = {};
        for (let y = 0; y < canvas.height; y++) {
            const cy = (y + .5) * height / canvas.height - height / 2;
            const dy = Math.abs(cy) - height / 2 + radius;
            for (let x = 0; x < canvas.width; x++) {
                const cx = (x + .5) * width / canvas.width - width / 2;
                const dx = Math.abs(cx) - width / 2 + radius;
                const corner = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
                const depth = radius - corner - Math.min(Math.max(dx, dy), 0);
                const i = 4 * (y * canvas.width + x);
                const nx = Math.sign(cx) * (corner > 0 ? Math.max(0, dx) / corner : Number(dx >= dy));
                const ny = Math.sign(cy) * (corner > 0 ? Math.max(0, dy) / corner : Number(dy > dx));
                profile.sample(cx + width / 2, cy + height / 2, depth, nx, ny, relief, offset);
                pixels.data[i] = 128 - 127 * offset.x;
                pixels.data[i + 1] = 128 - 127 * offset.y;
                pixels.data[i + 2] = 128;
                pixels.data[i + 3] = 255;
            }
        }
        ctx.putImageData(pixels, 0, 0);
        return canvas.toDataURL('image/png');
    }

    // Repeated menu shapes share both immutable height fields. Bound the cache when resizing or tuning a slider.
    const maps = new Map();
    let mapBytes = 0;
    function sharedMap(key, width, height, radius, profile, relief) {
        const hit = maps.get(key);
        if (hit) {
            maps.delete(key);
            maps.set(key, hit);
            return hit;
        }
        const uri = normalMap(width, height, radius, profile, relief);
        maps.set(key, uri);
        mapBytes += uri.length;
        while (maps.size > 64 || mapBytes > 3 * 1024 * 1024) {
            const oldest = maps.keys().next().value;
            mapBytes -= maps.get(oldest).length;
            maps.delete(oldest);
        }
        return uri;
    }

    const svg = svgNode('svg', { 'aria-hidden': 'true', focusable: 'false', width: 0, height: 0 });
    svg.style.cssText = 'position:absolute;pointer-events:none;overflow:hidden';
    const defs = svgNode('defs', {});
    svg.append(defs);
    const readingWeight = transparency => Math.min(1, (100 - transparency) / 4);
    const readingFilter = (mode, weight) => weight ? 'url("#ag-glass-reading-' + mode + '-' + weight * 100 + '")' : 'brightness(1)';
    if (refracts) {
        // An integer transparency slider has four nonzero coating strengths between 96% and 100%.
        for (const mode of ['light', 'dark']) for (const weight of [.25, .5, .75, 1]) {
            const light = mode === 'light', id = 'ag-glass-reading-' + mode + '-' + weight * 100;
            const filter = svgNode('filter', { id, x: 0, y: 0, width: '100%', height: '100%', 'color-interpolation-filters': 'linearRGB' });
            const values = Array.from({length:65}, (_, i) => {
                const l = i / 64, target = light ? .34 + .30 * l : .065 + .066 * l;
                const opacity = light ? (target - l) / Math.max(.001, 1 - l) : 1 - target / Math.max(.001, l);
                return (weight * Math.max(0, opacity)).toFixed(4);
            });
            const transfer = svgNode('feComponentTransfer', { result: 'opacity' });
            transfer.append(svgNode('feFuncA', { type: 'table', tableValues: values.join(' ') }));
            filter.append(svgNode('feColorMatrix', { type: 'luminanceToAlpha' }), transfer,
                svgNode('feFlood', { 'flood-color': light ? 'white' : 'black' }),
                svgNode('feComposite', { in2: 'opacity', operator: 'in', result: 'veil' }),
                svgNode('feComposite', { in: 'veil', in2: 'SourceGraphic', operator: 'atop' }));
            defs.append(filter);
        }
        const root = document.documentElement;
        function tone() {
            const weight = Number(root.style.getPropertyValue('--water-finish-weight') || 1);
            for (const mode of ['light', 'dark']) root.style.setProperty('--reading-' + mode, readingFilter(mode, weight));
        }
        tone();
        window.addEventListener('apioai-appearance', tone);
        document.body.append(svg);
        root.setAttribute('data-reading-filter', '');
    }
    const active = new Map();
    let count = 0;

    function updateFilter(element) {
        const state = active.get(element);
        if (!state) return;
        const width = element.offsetWidth, height = element.offsetHeight;
        const material = window.apioaiLiquidMaterial;
        if (!material) return;
        const layer = state.layer === 'preview' ? material.get().editing : state.layer;
        const prefs = material.forLayer(layer);
        const localWeight = readingWeight(prefs.transparency);
        element.toggleAttribute('data-layer-fill', state.layer !== 'preview');
        element.style.setProperty('--layer-fill', (100 - prefs.transparency) + '%');
        element.style.setProperty('--water-finish-weight', localWeight);
        element.style.setProperty('--water-saturation', 1 + .12 * localWeight);
        const blur = (prefs.finish === 'frost' ? prefs.blur : 0) + 'px';
        element.style.setProperty('--water-pane-blur', blur);
        element.style.setProperty('--water-control-blur', blur);
        if (refracts && prefs.clearText && layer !== 'frame' && document.documentElement.hasAttribute('data-reading-filter'))
            element.style.setProperty('--reading-filter', readingFilter(document.documentElement.dataset.theme, localWeight));
        else element.style.removeProperty('--reading-filter');
        const strength = (prefs?.refraction ?? 85) / 100;
        if (!refracts || state.inView === false || !width || !height || !strength || (state.group && !prefs.components.includes(state.group)) ||
            document.documentElement.dataset.solid === 'true' || reduced.matches) {
            element.style.removeProperty('--liquid-filter');
            state.filter?.remove();
            state.filter = null;
            state.map = state.mix = null;
            state.size = '';
            return;
        }
        const radius = Math.min(width / 2, height / 2, parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0);
        const relief = prefs.relief / 100;
        // Two immutable normal maps are enough for every slider value between the two surfaces.
        const size = [width, height, radius, prefs.refractionWidth, !!relief].join(',');
        if (state.size === size) {
            state.map.setAttribute('scale', state.scale * strength);
            if (state.mix) {
                state.mix.setAttribute('k2', relief);
                state.mix.setAttribute('k3', 1 - relief);
            }
            return;
        }
        const pane = state.group === 'cards' || element.matches('.ag-drop-demo');
        const bevel = Math.max(2, Math.min(pane ? 19 : 15, radius || 8, width / 4, height / 4));
        const filter = svgNode('filter', { id: state.id, x: 0, y: 0, width, height,
            filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' });
        const profile = material.refractionProfile(width / 2, height / 2, bevel, prefs.refractionWidth);
        const geometry = [width, height, radius, bevel, prefs.refractionWidth].join(',');
        const image = (amount, result) => svgNode('feImage', {
            href: sharedMap(geometry + ',' + amount, width, height, radius, profile, amount), x: 0, y: 0, width, height, preserveAspectRatio: 'none', result
        });
        filter.append(image(0, relief ? 'smooth' : 'normals'));
        state.mix = null;
        if (relief) {
            state.mix = svgNode('feComposite', { in: 'relief', in2: 'smooth', operator: 'arithmetic',
                k2: relief, k3: 1 - relief, result: 'normals' });
            filter.append(image(1, 'relief'), state.mix);
        }
        state.scale = 2 * profile.amplitude;
        state.map = svgNode('feDisplacementMap', { in: 'SourceGraphic', in2: 'normals', xChannelSelector: 'R', yChannelSelector: 'G', scale: state.scale * strength });
        filter.append(state.map);
        if (state.filter) state.filter.replaceWith(filter);
        else defs.append(filter);
        state.filter = filter;
        state.size = size;
        element.style.setProperty('--liquid-filter', 'url("#' + state.id + '")');
    }

    const resize = new ResizeObserver(entries => { for (const { target } of entries) updateFilter(target); });
    const visibility = window.IntersectionObserver && new IntersectionObserver(entries => {
        for (const {target, isIntersecting} of entries) {
            const state = active.get(target);
            if (state) { state.inView = isIntersecting; updateFilter(target); }
        }
    }, { rootMargin: '100px' });
    function observe(element) {
        if (element.matches('.ag-periods') && !element.hasAttribute('data-liquid-periods')) bindPeriods(element);
        if (active.has(element)) return;
        let group = 'buttons', layer = 'controls';
        if (element.matches('.ag-frame-glass')) { group = null; layer = 'frame'; }
        else if (element.matches('.ag-drop-demo')) { group = null; layer = 'preview'; }
        else if (element.matches('.ag-sidebar,.ag-window-rim')) { group = 'navigation'; layer = 'navigation'; }
        else if (element.matches(navigationButtons)) { group = 'navigation'; layer = 'navButtons'; }
        else if (element.matches(overlays)) { group = 'cards'; layer = 'dialogs'; }
        else if (element.matches('.ag-hero, .ag-panel') || element.matches(nativePanes)) { group = 'cards'; layer = 'cards'; }
        const native = element.matches(nativePanes);
        element.toggleAttribute('data-water-native', native);
        element.dataset.waterLayer = layer;
        active.set(element, { id: 'ag-liquid-' + ++count, size: '', group, layer, inView: !visibility });
        visibility?.observe(element);
        resize.observe(element);
    }
    document.querySelectorAll(surfaces).forEach(observe);
    // LuCI inserts forms, menus and dialogs after the page opens.
    new MutationObserver(records => {
        for (const record of records) {
            if (svg.contains(record.target)) continue;
            for (const node of record.addedNodes) {
                if (node.nodeType !== 1 || svg.contains(node)) continue;
                if (node.matches(surfaces)) observe(node);
                if (node.childElementCount) node.querySelectorAll(surfaces).forEach(observe);
            }
        }
        for (const [node, state] of active) if (!node.isConnected) {
            resize.unobserve(node);
            visibility?.unobserve(node);
            state.filter?.remove();
            active.delete(node);
        }
    }).observe(document.body, { subtree: true, childList: true });
    const repaint = () => active.forEach((_, el) => updateFilter(el));
    reduced.addEventListener('change', repaint);
    window.addEventListener('apioai-appearance', repaint);
    window.addEventListener('apioai-material', repaint);

    function bindPeriods(group) {
        const buttons = [...group.querySelectorAll('button')];
        if (!buttons.length) return;
        let drag, ignorePointerClick = false;
        const selected = () => group.querySelector('[aria-pressed=true]') || buttons[0];
        function position(left, width) {
            group.style.setProperty('--period-left', left + 'px');
            group.style.setProperty('--period-width', width + 'px');
        }
        function align() {
            if (drag?.moved) return;
            const button = selected();
            position(button.offsetLeft, button.offsetWidth);
        }
        function slide(clientX) {
            const stops = drag.stops;
            const x = Math.min(stops.at(-1).center, Math.max(stops[0].center,
                clientX - group.getBoundingClientRect().left - group.clientLeft - drag.grip));
            const right = stops.findIndex(stop => stop.center >= x);
            const a = stops[Math.max(0, right - 1)], b = stops[right];
            const t = b === a ? 0 : (x - a.center) / (b.center - a.center);
            const width = a.width + (b.width - a.width) * t;
            position(x - width / 2, width);
            return t < .5 ? a.button : b.button;
        }
        function finish(e) {
            if (!drag || (e.pointerId != null && e.pointerId !== drag.id)) return;
            const { button, id, moved } = drag;
            const target = moved && e.type === 'pointerup' && slide(e.clientX);
            drag = null;
            group.removeAttribute('data-period-drag');
            ignorePointerClick = moved || e.type !== 'pointerup';
            if (button.hasPointerCapture(id)) button.releasePointerCapture(id);
            window.removeEventListener('blur', finish);
            if (target && target !== selected()) target.click();
            align();
        }
        group.setAttribute('data-liquid-periods', '');
        align();
        const resize = new ResizeObserver(align);
        for (const button of buttons) resize.observe(button);
        group.addEventListener('click', e => {
            if (ignorePointerClick && e.detail) { e.preventDefault(); e.stopImmediatePropagation(); }
        }, true);
        group.addEventListener('click', align);
        group.addEventListener('pointerdown', e => {
            const button = e.target.closest('button');
            if (!button || !e.isPrimary || e.button !== 0 || drag) return;
            ignorePointerClick = false;
            const stops = buttons.map(button => ({ button, width: button.offsetWidth,
                center: button.offsetLeft + button.offsetWidth / 2 })).sort((a, b) => a.center - b.center);
            const rect = button.getBoundingClientRect();
            drag = { id: e.pointerId, button, stops, start: e.clientX, grip: e.clientX - rect.left - rect.width / 2, moved: false };
            button.setPointerCapture(e.pointerId);
            window.addEventListener('blur', finish);
        });
        group.addEventListener('pointermove', e => {
            if (!drag || e.pointerId !== drag.id) return;
            if (!drag.moved && Math.abs(e.clientX - drag.start) < 3) return;
            drag.moved = true;
            group.setAttribute('data-period-drag', '');
            slide(e.clientX);
        });
        for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) group.addEventListener(event, finish);
        group.addEventListener('keydown', e => { if (drag && e.key === 'Escape') finish(e); });
    }
})();
