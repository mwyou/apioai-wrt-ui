'use strict';
'require view';
'require rpc';
const listStyles = rpc.declare({ object: 'apioai.styles', method: 'list' });
const canManage = rpc.declare({ object: 'session', method: 'access', params: ['scope', 'object', 'function'], expect: { access: false } });
const commands = {};
for (const method of ['install', 'activate', 'remove'])
    commands[method] = rpc.declare({ object: 'apioai.styles', method, params: ['id'], timeout: 23000 });

function styleManager(initial, writable) {
    const list = E('div', { class: 'ag-style-list' });
    const message = E('p', { class: 'ag-style-message', role: 'status' });
    async function act(method, id) {
        for (const button of list.querySelectorAll('button')) button.disabled = true;
        message.textContent = { install: '正在下载并校验…', activate: '正在切换…', remove: '正在卸载…' }[method];
        try {
            const state = await commands[method](id);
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
            if (item.installed && item.id !== 'dream' && !current) action('remove', '卸载');
            const status = [current ? '使用中' : item.installed ? '已安装' : '待下载'];
            if (item.id === 'dream') status.push('内置');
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
return view.extend({
    handleSaveApply: null, handleSave: null, handleReset: null,
    load() { return Promise.all([listStyles().catch(() => null), canManage('ubus', 'apioai.styles', 'install').catch(() => false)]); },
    render([catalog, writable]) {
        const prefs = window.apioaiAppearance;
        if (!prefs) return E('p', {}, ['请在 LuCI 的系统设置中选用 apioai-wrt-ui。']);
        const select = E('select', { id: 'ag-look' }, [
            E('option', { value: 'auto' }, ['跟随系统']),
            E('option', { value: 'light' }, ['浅色']),
            E('option', { value: 'dark' }, ['深色'])
        ]);
        const background = E('select', { id: 'ag-backdrop' }, [
            E('option', { value: 'optical' }, ['光学纹理']),
            E('option', { value: 'gradient' }, ['柔和渐变'])
        ]);
        const check = E('input', { id: 'ag-reduce', type: 'checkbox' });
        const picker = E('input', { id: 'ag-color', type: 'color' });
        const hex = E('input', { type: 'text', maxlength: 7, spellcheck: 'false', autocomplete: 'off',
            'aria-label': '十六进制主题色', 'aria-describedby': 'ag-color-error', placeholder: '#RRGGBB' });
        const error = E('small', { id: 'ag-color-error', hidden: '', role: 'status' }, ['请输入六位十六进制颜色，例如 ' + prefs.defaultColor + '。']);
        const reset = E('button', { type: 'button', class: 'btn' }, ['恢复默认']);
        function setColor(color) { prefs.set(select.value, check.checked, color); }
        function update() {
            const s = prefs.get();
            select.value = s.mode;
            check.checked = s.solid;
            background.value = s.backdrop;
            picker.value = s.color;
            if (document.activeElement !== hex) {
                hex.value = s.color;
                hex.removeAttribute('aria-invalid');
                error.hidden = true;
            }
        }
        picker.addEventListener('input', () => setColor(picker.value));
        reset.addEventListener('click', () => { hex.value = prefs.defaultColor; setColor(prefs.defaultColor); });
        hex.addEventListener('input', () => {
            const value = hex.value.trim().replace(/^#/, '');
            const valid = /^[0-9a-f]{6}$/i.test(value);
            hex.setAttribute('aria-invalid', String(!valid));
            error.hidden = valid;
            if (valid) setColor('#' + value);
        });
        hex.addEventListener('blur', () => { if (error.hidden) hex.value = prefs.get().color; });
        const change = () => prefs.set(select.value, check.checked, undefined, background.value);
        background.addEventListener('change', change);
        select.addEventListener('change', change);
        check.addEventListener('change', change);
        window.addEventListener('apioai-appearance', update);
        update();
        const preferences = E('section', { class: 'ag-panel ag-glass' }, [
            E('div', { class: 'ag-card-head' }, [E('h2', {}, [prefs.name])]),
            E('div', { class: 'ag-setting-row' }, [E('label', { for: 'ag-look' }, ['外观模式']), select]),
            ...(prefs.hasBackdrop ? [E('div', { class: 'ag-setting-row' }, [E('label', { for: 'ag-backdrop' }, ['页面背景']), background])] : []),
            ...(prefs.name === 'Neumorphism' ? [] : [E('div', { class: 'ag-setting-row' }, [E('label', { for: 'ag-reduce' }, ['降低透明度']), check])]),
            E('div', { class: 'ag-setting-row' }, [
                E('label', { for: 'ag-color' }, ['主题配色']),
                E('div', { class: 'ag-color-controls' }, [picker, hex, reset, error])
            ]),
            E('p', { class: 'ag-note' }, ['外观偏好保存在当前浏览器。'])
        ]);
        const panels = [styleManager(catalog, writable), preferences];
        if (document.documentElement.dataset.design === 'apioai-liquid-glass') panels.push(E('apioai-liquid-settings'));
        return E('div', { class: 'ag-manager' }, panels);
    }
});
