'use strict';
'require view';
'require rpc';
const listStyles = rpc.declare({ object: 'apioai.styles', method: 'list' });
const canManage = rpc.declare({ object: 'session', method: 'access', params: ['scope', 'object', 'function'], expect: { access: false } });
const commands = {};
for (const method of ['install', 'activate', 'remove'])
    commands[method] = rpc.declare({ object: 'apioai.styles', method, params: ['id'], timeout: 23000 });

function styleManager(initial, writable, signal) {
    const list = E('div', { class: 'ag-style-list' });
    const message = E('p', { class: 'ag-style-message', role: 'status' });
    async function act(method, id) {
        for (const button of list.querySelectorAll('button')) button.disabled = true;
        message.textContent = { install: '正在下载并校验…', activate: '正在切换…', remove: '正在卸载…' }[method];
        try {
            const state = await commands[method](id);
            if (signal.aborted) return;
            if (state.error || !Array.isArray(state.items)) throw new Error(state.error || '未能读取风格状态。');
            if (method === 'activate' || (method === 'install' && state.current === id)) { location.reload(); return; }
            draw(state);
            message.textContent = method === 'install' ? '下载完成，可以启用。' : '已卸载。';
        } catch (error) {
            message.textContent = error.message;
            for (const button of list.querySelectorAll('button')) button.disabled = !writable;
        }
    }
    function draw(state) {
        list.replaceChildren();
        for (const item of state.items) {
            const current = item.id === state.current;
            const actions = [];
            function action(method, label) {
                const button = E('button', { type: 'button', class: 'btn', 'data-action': method }, [label]);
                button.disabled = !writable;
                button.addEventListener('click', () => act(method, item.id));
                actions.push(button);
            }
            if (!item.installed || item.update) action('install', item.installed ? '更新' : '下载');
            if (item.installed && !current) action('activate', '启用');
            if (item.installed && !item.builtin && !current) action('remove', '卸载');
            const status = [current ? '使用中' : item.installed ? '已安装' : '待下载'];
            if (item.builtin) status.push('内置');
            else if (!item.installed) status.push(Math.ceil(item.bytes / 1024) + ' KiB');
            list.append(E('article', { class: 'ag-style-item', 'data-style': item.id, 'aria-current': String(current) }, [
                E('div', { class: 'ag-style-swatch', 'aria-hidden': 'true' }), E('h3', {}, [item.name]),
                E('small', {}, [status.join(' · ')]), E('div', { class: 'ag-style-actions' }, actions)
            ]));
        }
    }
    if (Array.isArray(initial?.items)) draw(initial);
    else message.textContent = '无法读取风格列表，请刷新后重试。';
    return E('section', { class: 'ag-panel ag-glass' }, [
        E('div', { class: 'ag-card-head' }, [E('h2', {}, ['apioai-wrt-ui'])]), list, message
    ]);
}
function colorSetting(signal, id, label, read, save, resetValue = () => save(read().fallback)) {
    const picker = E('input', { id, type: 'color' });
    const hex = E('input', { type: 'text', maxlength: 7, spellcheck: 'false', autocomplete: 'off',
        'aria-label': '十六进制' + (label === '主题配色' ? '主题色' : label), 'aria-describedby': id + '-error', placeholder: '#RRGGBB' });
    const error = E('small', { id: id + '-error', hidden: '', role: 'status' });
    const reset = E('button', { type: 'button', class: 'btn' }, ['恢复默认']);
    let lastTheme;
    function update() {
        const { value, fallback } = read();
        const theme = document.documentElement.dataset.theme;
        picker.value = value;
        error.textContent = '请输入六位十六进制颜色，例如 ' + fallback + '。';
        if (document.activeElement !== hex || theme !== lastTheme) {
            hex.value = value;
            hex.removeAttribute('aria-invalid');
            error.hidden = true;
        }
        lastTheme = theme;
    }
    picker.addEventListener('input', () => save(picker.value));
    reset.addEventListener('click', resetValue);
    hex.addEventListener('input', () => {
        const value = hex.value.trim().replace(/^#/, '');
        const valid = /^[0-9a-f]{6}$/i.test(value);
        hex.setAttribute('aria-invalid', String(!valid));
        error.hidden = valid;
        if (valid) save('#' + value);
    });
    hex.addEventListener('blur', () => { if (error.hidden) hex.value = read().value; });
    update();
    window.addEventListener('apioai-appearance', update, { signal });
    if (id === 'ag-font-color') window.addEventListener('apioai-material', update, { signal });
    return E('div', { class: 'ag-setting-row' }, [E('label', { for: id }, [label]),
        E('div', { class: 'ag-color-controls' }, [picker, hex, reset, error])]);
}

function wallpaperGallery(prefs, writable, signal) {
    const style = prefs.wallpaperStyle;
    const endpoint = name => L.url('admin', 'apioai-wallpapers', name);
    const image = id => endpoint('image') + '?id=' + encodeURIComponent(id);
    const options = [...(prefs.hasLandscape ? [['alpine', '雪山湖泊']] : []),
        ...(prefs.hasBackdrop ? [['optical', '光学纹理']] : []), ['gradient', prefs.hasBackdrop ? '柔和渐变' : '默认背景']];
    const select = E('select', {id: 'ag-backdrop'});
    const picker = E('input', {type: 'file', multiple: '', hidden: '', accept: 'image/jpeg,image/png,image/webp,image/avif', 'aria-label': '壁纸图片'});
    const upload = E('button', {type: 'button', class: 'btn'}, ['上传壁纸']);
    const reset = E('button', {type: 'button', class: 'btn'}, ['恢复风格默认背景']);
    const status = E('small', {class: 'ag-wallpaper-status', role: 'status'});
    const grid = E('div', {class: 'ag-wallpaper-grid', 'aria-label': '壁纸库'});
    let library, busy = false, revision = 0;
    function draw() {
        const selected = library?.selected?.[style] || prefs.get().backdrop;
        const items = library?.items || [];
        select.replaceChildren(...options.map(([value, label]) => E('option', {value}, [label])));
        const chosen = items.find(item => item.id === selected);
        if (chosen) select.append(E('option', {value: chosen.id}, [chosen.name]));
        else if (selected === 'custom') select.append(E('option', {value: 'custom'}, ['此浏览器的旧壁纸']));
        select.value = selected;
        select.disabled = upload.disabled = busy || !writable || !library;
        reset.hidden = !library?.selected?.[style] || !writable;
        reset.disabled = busy;
        grid.replaceChildren(...items.map(item => {
            const button = E('button', {type: 'button', class: 'ag-wallpaper-tile', 'data-wallpaper-id': item.id,
                'aria-pressed': String(item.id === selected)}, [
                E('img', {src: image(item.id), alt: '', loading: 'lazy'}), E('span', {}, [item.name])
            ]);
            button.disabled = busy || !writable;
            button.addEventListener('click', () => act(() => change('select', {id: item.id})));
            const actions = [button];
            if (!item.builtin && writable) {
                const remove = E('button', {type: 'button', class: 'btn', 'aria-label': '删除 ' + item.name}, ['删除']);
                const used = Object.values(library.selected).includes(item.id);
                remove.disabled = busy || used;
                if (used) remove.title = '请先为使用此图的风格选择其他背景';
                remove.addEventListener('click', () => act(() => change('remove', {id: item.id})));
                actions.push(remove);
            }
            return E('div', {class: 'ag-wallpaper-item'}, actions);
        }));
    }
    async function change(operation, fields = {}) {
        const form = new FormData();
        for (const [k,v] of Object.entries({token: L.env.token, style, operation, ...fields})) form.append(k, v);
        const response = await fetch(endpoint('change'), {method: 'POST', body: form});
        const state = await response.json();
        if (!response.ok || state.error) throw new Error(state.error || '保存壁纸失败。');
        library = state;
        const current = state.selected[style] || '';
        prefs.applyWallpaper(current, state.items.some(i => i.id === current) ? image(current) : null);
    }
    async function act(task) {
        if (busy) return;
        ++revision;
        busy = true; status.textContent = ''; draw();
        try { await task(); } catch (e) { status.textContent = e.message; }
        finally { busy = false; draw(); }
    }
    upload.addEventListener('click', () => picker.click());
    reset.addEventListener('click', () => act(() => change('reset')));
    picker.addEventListener('change', () => {
        const files = [...picker.files];
        picker.value = '';
        if (files.length) act(async () => {
            for (const file of files) {
                const blob = await prefs.prepareWallpaper(file);
                await change('upload', {name: file.name, image: blob});
            }
            status.textContent = '已存入路由器，点选缩略图即可应用。';
        });
    });
    select.addEventListener('change', () => { const id = select.value; act(() => change('select', {id})); });
    async function readLibrary() {
        const response = await fetch(endpoint('list'), {cache: 'no-store', signal});
        if (!response.ok) throw new Error('无法读取路由器壁纸库。');
        return response.json();
    }
    function adopt(data) {
        library = data;
        const selected = library.selected[style];
        if (selected || prefs.get().sharedChoice) prefs.applyWallpaper(selected || '', library.items.some(i => i.id === selected) ? image(selected) : null);
    }
    async function load() {
        adopt(await readLibrary());
        const marker = 'apioai-wallpapers.imported-v1';
        if (writable && !localStorage.getItem(marker)) {
            for (const old of await prefs.oldWallpapers()) {
                await change('import', {name: old.name, style: old.style, used: old.used ? '1' : '0', image: old.blob});
            }
            localStorage.setItem(marker, '1');
        }
    }
    const section = E('section', {class: 'ag-wallpaper-library'}, [
        E('div', {class: 'ag-setting-row'}, [E('label', {for: 'ag-backdrop'}, ['页面背景']),
            E('div', {class: 'ag-wallpaper-controls'}, [select, upload, picker, reset])]),
        E('h3', {}, ['壁纸库']), E('p', {class: 'ag-note'}, ['壁纸保存在路由器上，手机和电脑共用。']), grid, status
    ]);
    act(load);
    window.addEventListener('focus', async () => {
        if (!section.isConnected || busy) return;
        const seen = ++revision;
        try {
            const latest = await readLibrary();
            if (!busy && seen === revision) { adopt(latest); draw(); }
        } catch (_) { /* Keep the loaded gallery while offline. */ }
    }, { signal });
    return section;
}

function fontSetting(prefs, signal) {
    const imported = E('option', { value: 'file' });
    const select = E('select', { id: 'ag-font' }, [
        ...[['default', '思源黑体（主题默认）'], ['pingfang', '苹方（本机优先）'], ['system', '系统无衬线'], ['serif', '衬线'], ['local', '本机字体']].map(
            ([value, label]) => E('option', { value }, [label])), imported
    ]);
    const choose = E('button', { type: 'button', class: 'btn' }, ['导入字体']);
    const file = E('input', { type: 'file', accept: '.woff2,.woff,.ttf,.otf', hidden: '', 'aria-label': '字体文件' });
    const name = E('input', { type: 'text', maxlength: 180, 'aria-label': '本机字体名称', placeholder: '本机字体名称' });
    const apply = E('button', { type: 'button', class: 'btn' }, ['应用字体']);
    const local = E('div', { class: 'ag-local-font' }, [name, apply]);
    const status = E('small', { role: 'status', class: 'ag-font-status' });
    let editing = false;
    function update() {
        const state = prefs.get();
        select.value = editing ? 'local' : state.font;
        imported.hidden = imported.disabled = !state.fileFont;
        imported.textContent = state.fileFont || '已导入字体';
        local.hidden = select.value !== 'local';
        if (!editing && document.activeElement !== name) name.value = state.localFont;
    }
    async function change(kind, value) {
        select.disabled = choose.disabled = apply.disabled = true;
        status.textContent = '';
        try {
            await prefs.setFont(kind, value);
            editing = false;
        } catch (error) {
            status.textContent = error.name === 'QuotaExceededError' ? '浏览器存储空间不足，请选择较小的字体。' : error.message;
        } finally {
            select.disabled = choose.disabled = apply.disabled = false;
            update();
        }
    }
    select.addEventListener('change', () => {
        editing = select.value === 'local';
        if (editing) { status.textContent = ''; update(); name.focus(); }
        else change(select.value);
    });
    name.addEventListener('input', () => { editing = true; });
    apply.addEventListener('click', () => change('local', name.value));
    name.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); apply.click(); } });
    choose.addEventListener('click', () => file.click());
    file.addEventListener('change', async () => {
        if (file.files[0]) await change('file', file.files[0]);
        file.value = '';
    });
    update();
    window.addEventListener('apioai-appearance', update, { signal });
    return E('div', { class: 'ag-setting-row' }, [E('label', { for: 'ag-font' }, ['界面字体']),
        E('div', { class: 'ag-font-controls' }, [select, choose, file, local, status])]);
}

return view.extend({
    handleSaveApply: null, handleSave: null, handleReset: null,
    load() { return Promise.all([listStyles().catch(() => null), canManage('ubus', 'apioai.styles', 'install').catch(() => false),
        canManage('apioai-wallpapers', 'library', 'manage').catch(() => false)]); },
    render([catalog, writable, wallpaperWrite]) {
        const prefs = window.apioaiAppearance;
        if (!prefs) return E('p', {}, ['请在 LuCI 的系统设置中选用 apioai-wrt-ui。']);
        const lifetime = new AbortController();
        document.addEventListener('apioai-view-leave', () => lifetime.abort(), { once: true });
        const signal = lifetime.signal;
        const select = E('select', { id: 'ag-look' }, [
            E('option', { value: 'auto' }, ['跟随系统']),
            E('option', { value: 'light' }, ['浅色']),
            E('option', { value: 'dark' }, ['深色'])
        ]);
        const opacity = E('input', { id: 'ag-transparency', type: 'range', min: 0, max: 100, step: 1 });
        const percent = E('output', { for: 'ag-transparency' });
        const check = E('input', { id: 'ag-reduce', type: 'checkbox' });
        const weight = E('select', { id: 'ag-font-weight' }, [
            E('option', { value: 'theme' }, ['跟随主题']),
            E('option', { value: 'normal' }, ['常规']),
            E('option', { value: 'bold' }, ['加粗'])
        ]);
        weight.addEventListener('change', () => prefs.setWeight(weight.value));
        function update() {
            const s = prefs.get();
            select.value = s.mode;
            weight.value = s.weight;
            check.checked = s.solid;
            opacity.disabled = s.solid;
            opacity.value = s.solid ? 0 : s.transparency;
            percent.value = opacity.value + '%';
            opacity.setAttribute('aria-valuetext', percent.value);
        }
        const change = () => prefs.set(select.value, check.checked);
        opacity.addEventListener('input', () => prefs.set(select.value, check.checked, undefined, undefined, opacity.valueAsNumber));
        select.addEventListener('change', change);
        check.addEventListener('change', change);
        window.addEventListener('apioai-appearance', update, { signal });
        update();
        const preferences = E('section', { class: 'ag-panel ag-glass' }, [
            E('div', { class: 'ag-card-head' }, [E('h2', {}, [prefs.name])]),
            E('div', { class: 'ag-setting-row' }, [E('label', { for: 'ag-look' }, ['外观模式']), select]),
            fontSetting(prefs, signal),
            colorSetting(signal, 'ag-font-color', '字体颜色', prefs.textPalette, prefs.setTextColor, () => prefs.setTextColor(null)),
            E('div', { class: 'ag-setting-row' }, [E('label', { for: 'ag-font-weight' }, ['字体粗细']), weight]),
            ...(prefs.hasGallery ? [wallpaperGallery(prefs, wallpaperWrite, signal)] : []),
            E('div', { class: 'ag-setting-row' }, [E('label', { for: 'ag-transparency' }, ['面板透明度']),
                E('div', { class: 'ag-opacity-controls' }, [opacity, percent])]),
            E('div', { class: 'ag-setting-row' }, [E('label', { for: 'ag-reduce' }, ['使用实色面板']), check]),
            ...(prefs.hasBase ? [colorSetting(signal, 'ag-base', '基底色', () => ({ value: prefs.get().base, fallback: prefs.get().defaultBase }), prefs.setBase)] : []),
            colorSetting(signal, 'ag-color', prefs.hasBase ? '强调色' : '主题配色',
                () => ({ value: prefs.get().color, fallback: prefs.defaultColor }), value => prefs.set(select.value, check.checked, value)),
            E('p', { class: 'ag-note' }, ['字体、配色和透明度保存在当前浏览器。'])
        ]);
        const panels = [styleManager(catalog, writable, signal), preferences];
        if (document.documentElement.dataset.design === 'apioai-liquid-glass') panels.push(E('apioai-liquid-settings'));
        return E('div', { class: 'ag-manager' }, panels);
    }
});
