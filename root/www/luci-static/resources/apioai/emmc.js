'use strict';
'require baseclass';
'require rpc';

const health = rpc.declare({ object: 'apioai.emmc', method: 'health', expect: { '': {} } });
const detect = rpc.declare({ object: 'apioai.emmc', method: 'detect', expect: { '': {} } });

function wear(raw) {
    const value = /^0x[0-9a-f]{2}$/i.test(raw) ? Number(raw) : 0;
    if (value === 11) return '超过额定寿命';
    if (value < 1 || value > 10) return '未报告';
    return ((value - 1) * 10) + '–' + (value * 10) + '%';
}

function supported(report) {
    return [
        ...(report.devices || []).filter(chip => wear(chip.a) !== '未报告' || wear(chip.b) !== '未报告'),
        ...(report.disks || []).filter(d => Number.isInteger(d.percent) && d.percent >= 0 &&
            ((d.measure === 'used' && d.percent <= 255) || (d.measure === 'remaining' && d.percent <= 100)))
    ];
}

function row(chip) {
    if (chip.measure) return E('div', { class: 'ag-emmc-reading' }, [
        E('small', {}, ['硬盘 · ' + (chip.name || chip.device)]),
        E('p', {}, [(chip.measure === 'used' ? '已用耐久度　' : '剩余耐久度　') + chip.percent + '%'])
    ]);
    const status = { '0x01': '正常', '0x02': '预警', '0x03': '紧急' }[chip.pre_eol];
    const estimates = ['a','b'].filter(key => wear(chip[key]) !== '未报告').map(key => key.toUpperCase() + ' ' + wear(chip[key]));
    return E('div', { class: 'ag-emmc-reading' }, [
        E('small', {}, ['eMMC · ' + (chip.name || chip.device)]),
        E('p', {}, ['已用寿命　' + estimates.join(' · ')]),
        ...(status ? [E('p', {}, ['备用块　' + status])] : [])
    ]);
}

return baseclass.extend({
    load: () => L.resolveDefault(health(), {}).then(supported),
    render(chips) {
        if (!chips.length) return null;
        const results = E('div', { class: 'ag-health-devices' }, chips.map(row));
        const feedback = E('small', { role: 'status' });
        const button = E('button', { type: 'button', class: 'ag-emmc-check', click: async () => {
            button.disabled = true;
            button.textContent = '检测中';
            try {
                const current = supported(await detect());
                if (!current.length) { button.closest('.ag-emmc').remove(); return; }
                results.replaceChildren(...current.map(row));
                const time = new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit', second: '2-digit'});
                feedback.textContent = '已检测 ' + time;
                feedback.title = Array.from(new Set(current.map(chip => chip.measure ? 'SMART' :
                    chip.source === 'extcsd' ? 'eMMC EXT_CSD' : '内核 eMMC 健康报告'))).join(' · ');
            } catch (_) {
                feedback.textContent = '读取失败，可重试';
            } finally {
                button.disabled = false;
                button.textContent = '检测';
            }
        } }, ['检测']);
        return E('section', { class: 'ag-emmc', 'aria-label': '存储寿命' }, [
            E('div', { class: 'ag-emmc-head' }, [E('h3', {}, ['存储寿命']), button]), results, feedback
        ]);
    }
});
