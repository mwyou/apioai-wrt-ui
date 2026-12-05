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
    const hasLandscape = design === 'apioai-liquid-glass' && document.currentScript?.dataset.landscape === '1';
    const defaultBackdrop = hasLandscape ? 'alpine' : hasBackdrop ? 'optical' : 'gradient';
    let backdrop = settings.backdrop === 'custom' && settings.hasWallpaper ? 'custom'
        : settings.backdrop === 'gradient' ? 'gradient'
        : settings.backdrop === 'optical' && hasBackdrop ? 'optical' : defaultBackdrop;
    let hasWallpaper = settings.hasWallpaper === true;
    let wallpaperURL;
    let transparency = Number.isInteger(settings.transparency) && settings.transparency >= 0 && settings.transparency <= 100
        ? settings.transparency : null;
    let solid = settings.solid === true;
    let color = validColor(settings.color) ? settings.color.toUpperCase() : defaultColor;
    function paint() {
        const dark = mode === 'auto' ? system.matches : mode === 'dark';
        const root = document.documentElement;
        root.dataset.design = design;
        if (hasBackdrop || backdrop === 'custom') root.dataset.backdrop = backdrop === 'custom' && !wallpaperURL ? defaultBackdrop : backdrop;
        else delete root.dataset.backdrop;
        if (wallpaperURL && backdrop === 'custom') root.style.setProperty('--apioai-wallpaper', 'url("' + wallpaperURL + '")');
        else root.style.removeProperty('--apioai-wallpaper');
        root.toggleAttribute('data-pane-transparency', transparency !== null && !solid);
        if (transparency !== null) root.style.setProperty('--pane-fill', (100 - transparency) + '%');
        root.dataset.theme = dark ? 'dark' : 'light';
        root.dataset.solid = String(solid);
        root.toggleAttribute('data-custom-color', color !== defaultColor);
        if (color === defaultColor) root.style.removeProperty('--user-color');
        else root.style.setProperty('--user-color', color);
        window.dispatchEvent(new Event('apioai-appearance'));
    }
    function persist() {
        try {
            localStorage.setItem(key, JSON.stringify({ mode, solid, color, transparency, hasWallpaper,
                backdrop: hasBackdrop || backdrop === 'custom' ? backdrop : undefined }));
        } catch (_) {}
        paint();
    }
    // One image per style and browser. Commit the blob before changing the active background.
    function wallpaperStore(blob) {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open('apioai-wallpapers', 1);
            request.onupgradeneeded = () => request.result.createObjectStore('images');
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
                const db = request.result;
                const tx = db.transaction('images', blob ? 'readwrite' : 'readonly');
                const images = tx.objectStore('images');
                const op = blob ? images.put(blob, design) : images.get(design);
                tx.oncomplete = () => { db.close(); resolve(op.result); };
                tx.onabort = () => { db.close(); reject(tx.error); };
            };
        });
    }
    function useImage(blob) {
        if (wallpaperURL) URL.revokeObjectURL(wallpaperURL);
        wallpaperURL = URL.createObjectURL(blob);
    }
    let imageRevision = 0;
    if (hasWallpaper) wallpaperStore().then(blob => {
        if (wallpaperURL) return;
        if (blob) useImage(blob);
        else { hasWallpaper = false; if (backdrop === 'custom') backdrop = defaultBackdrop; }
        paint();
    }).catch(() => {});
    async function setWallpaper(file) {
        if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.type))
            throw new Error('请选择 JPG、PNG、WebP 或 AVIF 图片。');
        const revision = ++imageRevision;
        const url = URL.createObjectURL(file);
        try {
            const image = new Image();
            image.src = url;
            await image.decode();
            const ratio = Math.min(1, 2560 / Math.max(image.naturalWidth, image.naturalHeight));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
            canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
            canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
            const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', .88));
            if (!blob) throw new Error();
            if (revision !== imageRevision) return;
            await wallpaperStore(blob);
            if (revision !== imageRevision) return;
            useImage(blob);
            hasWallpaper = true;
            backdrop = 'custom';
            persist();
        } finally { URL.revokeObjectURL(url); }
    }
    window.apioaiAppearance = {
        name: designs[design].name,
        defaultColor, hasBackdrop, hasLandscape, setWallpaper,
        get() {
            const dark = document.documentElement.dataset.theme === 'dark';
            const natural = { 'apioai-wrt-ui': color !== defaultColor ? 22 : dark ? 23 : 34, 'apioai-liquid-glass': hasLandscape ? (dark ? 92 : 96) : (dark ? 67 : 79),
                'apioai-glassmorphism': dark ? 92 : 53, 'apioai-neumorphism': 0 };
            return { mode, solid, color, backdrop, hasWallpaper, transparency: transparency ?? natural[design] };
        },
        set(next, reduced, chosen, background, percent) {
            if (options.includes(next)) mode = next;
            solid = reduced === true;
            if (background === 'gradient' || (hasBackdrop && background === 'optical') ||
                (hasLandscape && background === 'alpine') || (hasWallpaper && background === 'custom'))
                backdrop = background;
            if (Number.isFinite(percent)) transparency = Math.max(0, Math.min(100, Math.round(percent)));
            if (validColor(chosen)) color = chosen.toUpperCase();
            persist();
        }
    };
    system.addEventListener('change', paint);
    paint();
})();
