'use strict';
'require view';
'require form';
return view.extend({
    async render() {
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
        const map = new form.Map('luci');
        const section = map.section(form.NamedSection, 'main', 'core');
        const design = section.option(form.ListValue, 'mediaurlbase', '界面风格');
        design.value('/luci-static/apioai-wrt-ui', '甜梦');
        design.value('/luci-static/apioai-liquid-glass', 'Liquid Glass');
        design.value('/luci-static/apioai-glassmorphism', 'Glassmorphism');
        design.value('/luci-static/apioai-neumorphism', 'Neumorphism');
        design.rmempty = false;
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
        return E('div', {}, [await map.render(), preferences]);
    }
});
