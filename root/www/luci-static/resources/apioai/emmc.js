'use strict';
'require baseclass';
'require rpc';

const health = rpc.declare({ object: 'apioai.emmc', method: 'health', expect: { devices: [] } });
const detect = rpc.declare({ object: 'apioai.emmc', method: 'detect', expect: { devices: [] } });

function wear(raw) {
    const value = /^0x[0-9a-f]{2}$/i.test(raw) ? Number(raw) : 0;
    if (value === 11) return '超过额定寿命';
    if (value < 1 || value > 10) return '未报告';
    return ((value - 1) * 10) + '–' + (value * 10) + '%';
}

function row(chip) {
    const status = { '0x01': '正常', '0x02': '预警', '0x03': '紧急' }[chip.pre_eol] || '未报告';
    return E('div', { class: 'ag-emmc-reading' }, [
        E('small', {}, [chip.name || chip.device]),
        E('p', {}, ['已用寿命　A ' + wear(chip.a) + ' · B ' + wear(chip.b)]),
        E('p', {}, ['备用块　' + status])
    ]);
}

return baseclass.extend({
    load: () => L.resolveDefault(health(), []),
    render(chips) {
        if (!chips.length) return null;
        const results = E('div', {}, chips.map(row));
        const feedback = E('small', { role: 'status' });
        const button = E('button', { type: 'button', class: 'ag-emmc-check', click: async () => {
            button.disabled = true;
            button.textContent = '检测中';
            try {
                const current = await detect();
                if (!current.length) throw new Error();
                results.replaceChildren(...current.map(row));
                const time = new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit', second: '2-digit'});
                feedback.textContent = '已检测 ' + time;
                feedback.title = current.every(chip => chip.source === 'extcsd') ? '读取自 eMMC EXT_CSD' : '读取自内核 eMMC 健康报告';
            } catch (_) {
                feedback.textContent = '读取失败，可重试';
            } finally {
                button.disabled = false;
                button.textContent = '检测';
            }
        } }, ['检测']);
        return E('section', { class: 'ag-emmc', 'aria-label': 'eMMC 健康' }, [
            E('div', { class: 'ag-emmc-head' }, [E('h3', {}, ['eMMC 健康']), button]), results, feedback
        ]);
    }
});
