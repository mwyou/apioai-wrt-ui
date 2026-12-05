'use strict';
(() => {
    const designs = {
        'apioai-wrt-ui': { name: '梦幻', color: '#F4B9BD', mode: 'auto' },
        'apioai-liquid-glass': { name: 'Liquid Glass', color: '#557B79', mode: 'auto', backdrop: true },
        'apioai-glassmorphism': { name: 'Glassmorphism', color: '#E4B863', mode: 'dark', backdrop: true },
        'apioai-neumorphism': { name: 'Neumorphism', color: '#6D5DFC', mode: 'light' }
    };
    const requested = document.currentScript?.dataset.design;
    const design = Object.hasOwn(designs, requested) ? requested : 'apioai-wrt-ui';
    const key = design + '.appearance';
    const defaultColor = designs[design].color;
    const validColor = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
    let settings = {};
    try {
        settings = JSON.parse(localStorage.getItem(key)) || {};
    } catch (_) {}
    const system = matchMedia('(prefers-color-scheme: dark)');
    const options = ['auto', 'light', 'dark'];
    let mode = options.includes(settings.mode) ? settings.mode : designs[design].mode;
    const hasBackdrop = designs[design].backdrop === true;
    let backdrop = hasBackdrop && settings.backdrop !== 'gradient' ? 'optical' : 'gradient';
    let solid = settings.solid === true;
    let color = validColor(settings.color) ? settings.color.toUpperCase() : defaultColor;
    function paint() {
        const dark = mode === 'auto' ? system.matches : mode === 'dark';
        const root = document.documentElement;
        root.dataset.design = design;
        if (hasBackdrop) root.dataset.backdrop = backdrop;
        root.dataset.theme = dark ? 'dark' : 'light';
        root.dataset.solid = String(solid);
        root.toggleAttribute('data-custom-color', color !== defaultColor);
        if (color === defaultColor) root.style.removeProperty('--user-color');
        else root.style.setProperty('--user-color', color);
        window.dispatchEvent(new Event('apioai-appearance'));
    }
    window.apioaiAppearance = {
        name: designs[design].name,
        defaultColor, hasBackdrop,
        get() {
            return { mode, solid, color, backdrop };
        },
        set(next, reduced, chosen, background) {
            if (options.includes(next)) mode = next;
            solid = reduced === true;
            if (hasBackdrop && ['optical', 'gradient'].includes(background)) backdrop = background;
            if (validColor(chosen)) color = chosen.toUpperCase();
            try {
                localStorage.setItem(key, JSON.stringify(hasBackdrop ? { mode, solid, color, backdrop } : { mode, solid, color }));
            } catch (_) {}
            paint();
        }
    };
    system.addEventListener('change', paint);
    paint();
})();
