'use strict';
(() => {
    const key = 'apioai-wrt-ui.appearance';
    const defaultColor = '#F4B9BD';
    const validColor = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
    let settings = {};
    try {
        settings = JSON.parse(localStorage.getItem(key)) || {};
    } catch (_) {}
    const system = matchMedia('(prefers-color-scheme: dark)');
    const options = ['auto', 'light', 'dark'];
    let mode = options.includes(settings.mode) ? settings.mode : 'auto';
    let solid = settings.solid === true;
    let color = validColor(settings.color) ? settings.color.toUpperCase() : defaultColor;
    function paint() {
        const dark = mode === 'auto' ? system.matches : mode === 'dark';
        const root = document.documentElement;
        root.dataset.theme = dark ? 'dark' : 'light';
        root.dataset.solid = String(solid);
        root.toggleAttribute('data-custom-color', color !== defaultColor);
        if (color === defaultColor) root.style.removeProperty('--user-color');
        else root.style.setProperty('--user-color', color);
        window.dispatchEvent(new Event('apioai-appearance'));
    }
    window.apioaiAppearance = {
        defaultColor,
        get() {
            return { mode, solid, color };
        },
        set(next, reduced, chosen) {
            if (options.includes(next)) mode = next;
            solid = reduced === true;
            if (validColor(chosen)) color = chosen.toUpperCase();
            try {
                localStorage.setItem(key, JSON.stringify({ mode, solid, color }));
            } catch (_) {}
            paint();
        }
    };
    system.addEventListener('change', paint);
    paint();
})();
