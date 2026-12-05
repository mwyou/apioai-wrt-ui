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
    const wallpaperStyle = design === 'apioai-wrt-ui' ? 'dream' : design.slice(7);
    const hasGallery = wallpaperStyle !== 'neumorphism';
    let sharedChoice = hasGallery ? document.currentScript?.dataset.choice || '' : '';
    const hasLandscape = design === 'apioai-liquid-glass' && document.currentScript?.dataset.landscape === '1';
    const defaultBackdrop = hasLandscape ? 'alpine' : hasBackdrop ? 'optical' : 'gradient';
    let wallpaperURL = hasGallery ? document.currentScript?.dataset.wallpaper : '';
    let backdrop = wallpaperURL ? 'custom' : sharedChoice || defaultBackdrop;
    let transparency = Number.isInteger(settings.transparency) && settings.transparency >= 0 && settings.transparency <= 100
        ? settings.transparency : null;
    let solid = settings.solid === true;
    let color = validColor(settings.color) ? settings.color.toUpperCase() : defaultColor;
    const baseDefaults = design === 'apioai-neumorphism' ? { light: '#E0E5EC', dark: '#303943' } : null;
    const bases = {};
    const textColors = {};
    for (const theme of ['light', 'dark']) {
        if (baseDefaults && validColor(settings.bases?.[theme])) bases[theme] = settings.bases[theme].toUpperCase();
        if (validColor(settings.textColors?.[theme])) textColors[theme] = settings.textColors[theme].toUpperCase();
    }
    const weights = ['theme', 'normal', 'bold'];
    let weight = weights.includes(settings.weight) ? settings.weight : 'theme';
    const scheme = () => (mode === 'auto' ? system.matches : mode === 'dark') ? 'dark' : 'light';
    const fontStacks = { default: '', pingfang: '"PingFang SC", system-ui, "Microsoft YaHei UI", sans-serif',
        system: 'system-ui, sans-serif', serif: 'ui-serif, Georgia, "Songti SC", SimSun, serif' };
    const cleanName = value => typeof value === 'string' && value.length <= 180 && !/[\x00-\x1f\x7f]/.test(value) ? value.trim() : '';
    let localFont = cleanName(settings.localFont), fileFont = cleanName(settings.fileFont);
    let font = settings.font === 'local' && localFont ? 'local' : settings.font === 'file' && fileFont ? 'file'
        : Object.hasOwn(fontStacks, settings.font) ? settings.font : 'default';
    let face, fontRevision = 0;
    function luminance(hex) {
        const [r, g, b] = hex.slice(1).match(/../g).map(c => {
            const v = parseInt(c, 16) / 255;
            return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
        });
        return r * .2126 + g * .7152 + b * .0722;
    }
    // Read the active stylesheet's default, including accent mixes and custom Neumorphism bases.
    // Text overrides live on body so the original palette is always available on html.
    let swatch;
    function textPalette() {
        const ink = getComputedStyle(document.documentElement).getPropertyValue('--ink').trim();
        let fallback = ink.toUpperCase();
        if (!validColor(ink)) {
            swatch ||= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
            swatch.fillStyle = ink;
            swatch.fillRect(0, 0, 1, 1);
            fallback = '#' + [...swatch.getImageData(0, 0, 1, 1).data].slice(0, 3)
                .map(c => c.toString(16).padStart(2, '0')).join('').toUpperCase();
        }
        return { value: textColors[scheme()] || fallback, fallback };
    }
    function paint() {
        const root = document.documentElement;
        root.dataset.design = design;
        if (hasBackdrop || backdrop === 'custom') root.dataset.backdrop = backdrop === 'custom' && !wallpaperURL ? defaultBackdrop : backdrop;
        else delete root.dataset.backdrop;
        if (wallpaperURL && backdrop === 'custom') root.style.setProperty('--apioai-wallpaper', 'url("' + wallpaperURL + '")');
        else root.style.removeProperty('--apioai-wallpaper');
        root.toggleAttribute('data-pane-transparency', transparency !== null && !solid);
        if (transparency !== null) root.style.setProperty('--pane-fill', (100 - transparency) + '%');
        root.dataset.theme = scheme();
        if (design === 'apioai-liquid-glass') {
            // Fade the optical coatings over the last few points of transparency.
            const naturalFill = root.dataset.theme === 'dark' ? 8 : 4;
            const gain = transparency === null || solid ? 1 : Math.min(1, (100 - transparency) / naturalFill);
            root.style.setProperty('--water-finish-weight', gain);
            root.toggleAttribute('data-glass-clear', gain === 0);
        }
        const base = bases[scheme()];
        root.toggleAttribute('data-custom-base', !!base);
        if (base) {
            root.style.setProperty('--neumo-base', base);
            root.style.setProperty('--neumo-foreground', luminance(base) >= .179 ? '#000' : '#fff');
        } else {
            root.style.removeProperty('--neumo-base');
            root.style.removeProperty('--neumo-foreground');
        }
        const family = font === 'local' ? JSON.stringify(localFont) + ', system-ui, sans-serif'
            : font === 'file' ? (face ? '"ApioaiUserFont", system-ui, sans-serif' : '') : fontStacks[font];
        root.toggleAttribute('data-user-font', !!family);
        if (family) root.style.setProperty('--apioai-font', family);
        else root.style.removeProperty('--apioai-font');
        if (weight === 'theme') delete root.dataset.textWeight;
        else root.dataset.textWeight = weight;
        const ink = textColors[scheme()];
        if (ink) {
            const level = luminance(ink), lightBackdrop = level < .179;
            root.dataset.textBackdrop = lightBackdrop ? 'light' : 'dark';
            root.style.setProperty('--apioai-ink', ink);
            // Leave headroom for the tint and reflection composited above the reading filter.
            const limit = lightBackdrop ? Math.min(1, 5.5 * (level + .05) - .05) : Math.max(0, (level + .05) / 5.5 - .05);
            const srgb = limit <= .0031308 ? 12.92 * limit : 1.055 * limit ** (1 / 2.4) - .055;
            root.style.setProperty('--apioai-reading-limit', limit);
            root.style.setProperty('--apioai-reading-veil', lightBackdrop ? 'rgb(255 255 255 / ' + srgb + ')' : 'rgb(0 0 0 / ' + (1 - srgb) + ')');
            const field = lightBackdrop ? Math.max(241, Math.ceil(255 * srgb)) : Math.min(39, Math.floor(255 * srgb));
            root.style.setProperty('--apioai-field', 'rgb(' + [field, field, field].join(' ') + ')');
        } else {
            delete root.dataset.textBackdrop;
            root.style.removeProperty('--apioai-ink');
            root.style.removeProperty('--apioai-reading-limit');
            root.style.removeProperty('--apioai-reading-veil');
            root.style.removeProperty('--apioai-field');
        }
        root.dataset.solid = String(solid);
        root.toggleAttribute('data-custom-color', color !== defaultColor);
        if (color === defaultColor) root.style.removeProperty('--user-color');
        else root.style.setProperty('--user-color', color);
        window.dispatchEvent(new Event('apioai-appearance'));
    }
    function persist() {
        try {
            localStorage.setItem(key, JSON.stringify({ mode, solid, color, transparency, font, localFont, fileFont,
                bases: baseDefaults ? bases : undefined, textColors, weight,
                hasWallpaper: settings.hasWallpaper, backdrop: settings.backdrop }));
        } catch (_) {}
        paint();
    }
    // Preserve the original wallpaper keys. Each style also has its own font record.
    function assetStore(key, blob) {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open('apioai-wallpapers', 1);
            request.onupgradeneeded = () => request.result.createObjectStore('images');
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
                const db = request.result;
                const tx = db.transaction('images', blob ? 'readwrite' : 'readonly');
                const images = tx.objectStore('images');
                const op = blob ? images.put(blob, key) : images.get(key);
                tx.oncomplete = () => { db.close(); resolve(op.result); };
                tx.onabort = () => { db.close(); reject(tx.error); };
            };
        });
    }
    async function prepareWallpaper(file) {
        if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.type))
            throw new Error('请选择 JPG、PNG、WebP 或 AVIF 图片。');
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
            if (blob.type !== 'image/webp') throw new Error('此浏览器无法生成 WebP 壁纸。');
            return blob;
        } finally { URL.revokeObjectURL(url); }
    }
    async function setFont(kind, value) {
        const revision = ++fontRevision;
        if (kind === 'local') {
            const name = cleanName(value ?? localFont);
            if (!name) throw new Error('请输入本机安装的字体名称。');
            try { await new FontFace('ApioaiFontCheck', 'local(' + JSON.stringify(name) + ')').load(); }
            catch (_) { throw new Error('浏览器找不到这款字体，请核对名称或导入字体文件。'); }
            if (revision !== fontRevision) return;
            localFont = name;
        } else if (kind === 'file' && (value || !face)) {
            const blob = value || await assetStore(design + '.font');
            if (!blob) throw new Error('请重新选择字体文件。');
            let loaded;
            try { loaded = await new FontFace('ApioaiUserFont', await blob.arrayBuffer()).load(); }
            catch (_) { throw new Error('无法读取字体，请选择有效的 WOFF2、WOFF、TTF 或 OTF 文件。'); }
            if (revision !== fontRevision) return;
            if (value) await assetStore(design + '.font', blob);
            if (revision !== fontRevision) return;
            if (face) document.fonts.delete(face);
            document.fonts.add(loaded);
            face = loaded;
            fileFont = cleanName(blob.name) || '已导入字体';
        } else if (kind !== 'file' && !Object.hasOwn(fontStacks, kind)) return;
        font = kind;
        persist();
    }
    window.apioaiAppearance = {
        name: designs[design].name,
        defaultColor, hasBackdrop, hasLandscape, hasGallery, wallpaperStyle, prepareWallpaper, setFont, textPalette, hasBase: !!baseDefaults,
        applyWallpaper(choice, url) {
            if (!hasGallery) return;
            sharedChoice = choice;
            wallpaperURL = url || '';
            backdrop = wallpaperURL ? 'custom' : choice || defaultBackdrop;
            paint();
        },
        async oldWallpapers() {
            const result = [];
            for (const [key, info] of Object.entries(designs)) {
                const old = await assetStore(key);
                if (!old) continue;
                let saved;
                try { saved = JSON.parse(localStorage.getItem(key + '.appearance')); } catch (_) {}
                result.push({ key, blob: old, name: info.name + ' · 旧壁纸',
                    style: key === 'apioai-wrt-ui' || key === 'apioai-neumorphism' ? 'dream' : key.slice(7),
                    used: key !== 'apioai-neumorphism' && saved?.backdrop === 'custom' });
            }
            return result;
        },
        setTextColor(value) {
            if (value === null) delete textColors[scheme()];
            else if (validColor(value)) textColors[scheme()] = value.toUpperCase();
            else return;
            persist();
        },
        setWeight(value) {
            if (!weights.includes(value)) return;
            weight = value;
            persist();
        },
        setBase(value) {
            if (!baseDefaults || !validColor(value)) return;
            const theme = scheme();
            if (value.toUpperCase() === baseDefaults[theme]) delete bases[theme];
            else bases[theme] = value.toUpperCase();
            persist();
        },
        get() {
            const dark = document.documentElement.dataset.theme === 'dark';
            const natural = { 'apioai-wrt-ui': color !== defaultColor ? 22 : dark ? 23 : 34, 'apioai-liquid-glass': hasLandscape ? (dark ? 92 : 96) : (dark ? 67 : 79),
                'apioai-glassmorphism': dark ? 92 : 53, 'apioai-neumorphism': 0 };
            const defaultBase = baseDefaults?.[scheme()];
            return { mode, solid, color, backdrop, sharedChoice, hasWallpaper: !!wallpaperURL, transparency: transparency ?? natural[design],
                defaultBase, base: bases[scheme()] || defaultBase, font, localFont, fileFont, weight };
        },
        set(next, reduced, chosen, background, percent) {
            if (options.includes(next)) mode = next;
            solid = reduced === true;
            if (background === 'gradient' || (hasBackdrop && background === 'optical') ||
                (hasLandscape && background === 'alpine') || (wallpaperURL && background === 'custom'))
                backdrop = background;
            if (Number.isFinite(percent)) transparency = Math.max(0, Math.min(100, Math.round(percent)));
            if (validColor(chosen)) color = chosen.toUpperCase();
            persist();
        }
    };
    system.addEventListener('change', paint);
    paint();
    if (font === 'file') setFont('file').catch(() => {
        if (fontRevision === 1) { font = 'default'; paint(); }
    });
})();
