'use strict';
(() => {
    const svgNS = 'http://www.w3.org/2000/svg';
    const surfaces = '.ag-drop-demo, .ag-hero, .ag-panel.ag-glass, .ag-main > .ag-heading, .ag-sidebar, .ag-login, .ag-round, #ag-tabs, .ag-segmented, input[type=search], #modal_overlay > .modal';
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
        const ctx = canvas.getContext('2d');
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

    const svg = svgNode('svg', { 'aria-hidden': 'true', focusable: 'false', width: 0, height: 0 });
    svg.style.cssText = 'position:absolute;pointer-events:none;overflow:hidden';
    const defs = svgNode('defs', {});
    svg.append(defs);
    if (refracts) {
        // Tone-map the backdrop itself. Bright sky in light mode and deep shadows in
        // dark mode stay close to their original values. No wallpaper sampling on scroll.
        for (const mode of ['light', 'dark', 'custom']) {
            const id = 'ag-glass-reading-' + mode;
            const filter = svgNode('filter', { id, x: 0, y: 0, width: '100%', height: '100%', 'color-interpolation-filters': 'linearRGB' });
            // Alpha is the relative luminance underneath this pixel. Mix a neutral
            // veil only where that luminance competes with the foreground.
            const luminance = svgNode('feColorMatrix', { type: 'luminanceToAlpha' });
            const transfer = svgNode('feComponentTransfer', { result: 'opacity' });
            const curve = svgNode('feFuncA', { type: 'table' }), flood = svgNode('feFlood', {});
            let previous;
            function tune() {
                const root = document.documentElement, custom = mode === 'custom';
                const light = custom ? root.dataset.textBackdrop === 'light' : mode === 'light';
                const limit = custom ? root.style.getPropertyValue('--apioai-reading-limit') : '';
                if (custom && !limit) return;
                const weight = Number(root.style.getPropertyValue('--water-finish-weight') || 1);
                const key = [light, limit, weight].join(',');
                if (key === previous) return;
                previous = key;
                const alpha = Array.from({length:65}, (_, i) => {
                    const l = i / 64;
                    const target = custom ? Number(limit) : light ? .34 + .30 * l : .065 + .066 * l;
                    const opacity = light ? (target - l) / Math.max(.001, 1 - l) : 1 - target / Math.max(.001, l);
                    return (weight * Math.max(0, opacity)).toFixed(4);
                });
                curve.setAttribute('tableValues', alpha.join(' '));
                flood.setAttribute('flood-color', light ? 'white' : 'black');
            }
            tune();
            window.addEventListener('apioai-appearance', tune);
            transfer.append(curve);
            filter.append(luminance, transfer, flood,
                svgNode('feComposite', { in2: 'opacity', operator: 'in', result: 'veil' }),
                svgNode('feComposite', { in: 'veil', in2: 'SourceGraphic', operator: 'atop' }));
            defs.append(filter);
            document.documentElement.style.setProperty('--reading-' + mode, 'url("#' + id + '")');
        }
        document.body.append(svg);
        document.documentElement.setAttribute('data-reading-filter', '');
    }
    const active = new Map();
    let count = 0;

    function updateFilter(element) {
        const state = active.get(element);
        if (!state) return;
        const width = element.offsetWidth, height = element.offsetHeight;
        const prefs = window.apioaiLiquidMaterial?.get();
        const strength = (prefs?.refraction ?? 85) / 100;
        if (!width || !height || !prefs || !strength || (state.group && !prefs.components.includes(state.group)) ||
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
        const profile = window.apioaiLiquidMaterial.refractionProfile(width / 2, height / 2, bevel);
        const image = (amount, result) => svgNode('feImage', {
            href: normalMap(width, height, radius, profile, amount), x: 0, y: 0, width, height, preserveAspectRatio: 'none', result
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
    function observe(element) {
        if (element.matches('.ag-periods') && !element.hasAttribute('data-liquid-periods')) bindPeriods(element);
        if (!refracts || active.has(element)) return;
        let group = 'buttons';
        if (element.matches('.ag-drop-demo')) group = null;
        else if (element.matches('.ag-sidebar, #ag-tabs, .ag-heading')) group = 'navigation';
        else if (element.matches('.ag-hero, .ag-panel, .ag-login, .modal')) group = 'cards';
        active.set(element, { id: 'ag-liquid-' + ++count, size: '', group });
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
            state.filter?.remove();
            active.delete(node);
        }
    }).observe(document.body, { subtree: true, childList: true });
    const repaint = () => { if (refracts) active.forEach((_, el) => updateFilter(el)); };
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
