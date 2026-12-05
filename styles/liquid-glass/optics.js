'use strict';
(() => {
    const svgNS = 'http://www.w3.org/2000/svg';
    const rails = '#ag-tabs, .ag-periods';
    const surfaces = '.ag-drop-skin, .ag-hero, .ag-traffic, .ag-ports, .ag-main > .ag-heading, .ag-sidebar, .ag-login, .ag-round, #ag-tabs, .ag-segmented, input[type=search], #modal_overlay > .modal';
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
    // Only the rounded perimeter has a sloped normal; the flat centre samples straight through.
    function normalMap(width, height, radius, bevel) {
        const factor = Math.min(1, 480 / Math.max(width, height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(width * factor));
        canvas.height = Math.max(1, Math.round(height * factor));
        const ctx = canvas.getContext('2d');
        const pixels = ctx.createImageData(canvas.width, canvas.height);
        for (let y = 0; y < canvas.height; y++) {
            const cy = (y + .5) * height / canvas.height - height / 2;
            const dy = Math.abs(cy) - height / 2 + radius;
            for (let x = 0; x < canvas.width; x++) {
                const cx = (x + .5) * width / canvas.width - width / 2;
                const dx = Math.abs(cx) - width / 2 + radius;
                const corner = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
                const depth = radius - corner - Math.min(Math.max(dx, dy), 0);
                const i = 4 * (y * canvas.width + x);
                let offsetX = 0, offsetY = 0;
                if (depth < bevel) {
                    const sine = 1 - Math.max(0, depth) / bevel;
                    const bend = Math.sin(Math.asin(sine) - Math.asin(sine / 1.46));
                    const nx = corner > 0 ? Math.max(0, dx) / corner : Number(dx >= dy);
                    const ny = corner > 0 ? Math.max(0, dy) / corner : Number(dy > dx);
                    offsetX = Math.sign(cx) * nx * bend;
                    offsetY = Math.sign(cy) * ny * bend;
                }
                pixels.data[i] = 128 - 127 * offsetX;
                pixels.data[i + 1] = 128 - 127 * offsetY;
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
    if (refracts) document.body.append(svg);
    const active = new Map();
    let count = 0;

    function updateFilter(element) {
        const state = active.get(element);
        if (!state) return;
        const width = element.offsetWidth, height = element.offsetHeight;
        const prefs = window.apioaiLiquidMaterial?.get();
        const strength = (prefs?.refraction ?? 62) / 62;
        if (!width || !height || !strength || (state.group && prefs && !prefs.components.includes(state.group)) ||
            document.documentElement.dataset.solid === 'true' || reduced.matches) {
            element.style.removeProperty('--liquid-filter');
            state.filter?.remove();
            state.filter = null;
            state.size = '';
            return;
        }
        const radius = Math.min(width / 2, height / 2, parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0);
        const size = [width, height, radius].join(',');
        if (state.size === size) {
            state.map.setAttribute('scale', state.scale * strength);
            return;
        }
        const pane = state.group === 'cards' || element.matches('.ag-drop-skin');
        const bevel = Math.max(2, Math.min(pane ? 23 : 18, radius || 8, width / 4, height / 4));
        const filter = svgNode('filter', { id: state.id, x: 0, y: 0, width, height,
            filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' });
        const map = normalMap(width, height, radius, bevel);
        state.scale = (pane ? 2.5 : 1.9) * bevel;
        state.map = svgNode('feDisplacementMap', { in: 'SourceGraphic', in2: 'normals', xChannelSelector: 'R', yChannelSelector: 'G', scale: state.scale * strength });
        filter.append(svgNode('feImage', { href: map, x: 0, y: 0, width, height, preserveAspectRatio: 'none', result: 'normals' }), state.map);
        if (state.filter) state.filter.replaceWith(filter);
        else defs.append(filter);
        state.filter = filter;
        state.size = size;
        element.style.setProperty('--liquid-filter', 'url("#' + state.id + '")');
    }

    // offsetLeft is in the scrollable rail's coordinates, even when a narrow
    // screen has scrolled the selected link into view. A pseudo-element keeps
    // the LuCI menu's child order and its native buttons and links intact.
    function placeLens(rail) {
        const target = rail.querySelector(':scope > [data-drag-target]') ||
            rail.querySelector(':scope > :is([aria-pressed=true], [aria-current=page]):not([hidden])');
        if (!target?.offsetWidth) {
            rail.removeAttribute('data-lens');
            return;
        }
        rail.style.setProperty('--lens-x', target.offsetLeft + 'px');
        rail.style.setProperty('--lens-width', target.offsetWidth + 'px');
        rail.setAttribute('data-lens', '');
    }

    const resize = new ResizeObserver(entries => {
        for (const { target } of entries) {
            if (refracts) updateFilter(target);
            if (target.matches(rails)) placeLens(target);
        }
    });
    function observe(element) {
        if (active.has(element)) return;
        const isRail = element.matches(rails);
        if (!refracts && !isRail) return;
        let group = 'buttons';
        if (element.matches('.ag-drop-skin')) group = null;
        else if (element.matches('.ag-sidebar, #ag-tabs, .ag-heading')) group = 'navigation';
        else if (element.matches('.ag-hero, .ag-panel, .ag-login, .modal')) group = 'cards';
        const state = { id: 'ag-liquid-' + ++count, size: '', group };
        if (isRail) {
            state.selection = new MutationObserver(() => placeLens(element));
            state.selection.observe(element, { childList: true, subtree: true, attributes: true,
                attributeFilter: ['aria-current', 'aria-pressed', 'data-drag-target', 'hidden'] });
        }
        active.set(element, state);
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
            state.selection?.disconnect();
            state.filter?.remove();
            active.delete(node);
        }
    }).observe(document.body, { subtree: true, childList: true });
    const repaint = () => { if (refracts) active.forEach((_, el) => updateFilter(el)); };
    reduced.addEventListener('change', repaint);
    window.addEventListener('apioai-appearance', repaint);
    window.addEventListener('apioai-material', repaint);

    // Slide along the existing range control. Keyboard activation remains native.
    // A cancelled or vertical gesture leaves the selected period in place.
    let drag;
    document.addEventListener('pointerdown', e => {
        const button = e.target.closest('.ag-periods button');
        if (button && e.isPrimary && e.button === 0)
            drag = { id: e.pointerId, group: button.parentElement, x: e.clientX, y: e.clientY };
    });
    document.addEventListener('pointermove', e => {
        if (!drag || e.pointerId !== drag.id) return;
        if (!drag.moved && Math.abs(e.clientY - drag.y) > Math.abs(e.clientX - drag.x) + 5) { drag = null; return; }
        if (Math.abs(e.clientX - drag.x) < 6 && !drag.moved) return;
        drag.moved = true;
        const target = document.elementFromPoint(e.clientX, e.clientY)?.closest('.ag-periods button');
        const next = drag.group.contains(target) ? target : null;
        if (next === drag.target) return;
        drag.target?.removeAttribute('data-drag-target');
        drag.target = next;
        drag.target?.setAttribute('data-drag-target', '');
    });
    function end(e) {
        if (!drag || e.pointerId !== drag.id) return;
        const { moved, target, group } = drag;
        drag = null;
        target?.removeAttribute('data-drag-target');
        if (e.type !== 'pointerup' || !moved) return;
        // Eat the subsequent native pointer click on the start button, including after touch capture.
        const clicks = new AbortController();
        const block = event => {
            if (!event.detail || !group.contains(event.target)) return;
            event.stopImmediatePropagation();
            clicks.abort();
        };
        document.addEventListener('click', block, { capture: true, signal: clicks.signal });
        document.addEventListener('pointerdown', () => clicks.abort(), { once: true, signal: clicks.signal });
        setTimeout(() => clicks.abort(), 300);
        target?.click();
    }
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);
})();
