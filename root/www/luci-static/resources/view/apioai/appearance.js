'use strict';
'require view';
return view.extend({
    render() {
        const prefs = window.apioaiAppearance;
        if (!prefs) return E('p', {}, ['请在 LuCI 的系统设置中选用 apioai-wrt-ui。']);
        const select = E('select', { id: 'ag-look' }, [
            E('option', { value: 'auto' }, ['跟随系统']),
            E('option', { value: 'light' }, ['浅色']),
            E('option', { value: 'dark' }, ['深色'])
        ]);
        const check = E('input', { id: 'ag-reduce', type: 'checkbox' });
        const picker = E('input', { id: 'ag-color', type: 'color' });
        const hex = E('input', { type: 'text', maxlength: 7, spellcheck: 'false', autocomplete: 'off',
            'aria-label': '十六进制主题色', 'aria-describedby': 'ag-color-error', placeholder: '#RRGGBB' });
        const error = E('small', { id: 'ag-color-error', hidden: '', role: 'status' }, ['请输入六位十六进制颜色，例如 #F4B9BD。']);
        const reset = E('button', { type: 'button', class: 'btn' }, ['恢复默认']);
        function setColor(color) { prefs.set(select.value, check.checked, color); }
        function update() {
            const s = prefs.get();
            select.value = s.mode;
            check.checked = s.solid;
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
        const change = () => prefs.set(select.value, check.checked);
        select.addEventListener('change', change);
        check.addEventListener('change', change);
        window.addEventListener('apioai-appearance', update);
        update();
        return E('section', { class: 'ag-panel ag-glass' }, [
            E('div', { class: 'ag-card-head' }, [E('h2', {}, ['apioai-wrt-ui'])]),
            E('div', { class: 'ag-setting-row' }, [E('label', { for: 'ag-look' }, ['外观模式']), select]),
            E('div', { class: 'ag-setting-row' }, [E('label', { for: 'ag-reduce' }, ['降低透明度']), check]),
            E('div', { class: 'ag-setting-row' }, [
                E('label', { for: 'ag-color' }, ['主题配色']),
                E('div', { class: 'ag-color-controls' }, [picker, hex, reset, error])
            ]),
            E('p', { class: 'ag-note' }, ['外观偏好保存在当前浏览器。'])
        ]);
    },
    handleSaveApply: null,
    handleSave: null,
    handleReset: null
});
