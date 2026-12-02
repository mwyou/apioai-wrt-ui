'use strict';
'require baseclass';
'require rpc';

const health = rpc.declare({ object: 'apioai.emmc', method: 'health', expect: { '': {} } });
const detect = rpc.declare({ object: 'apioai.emmc', method: 'detect', expect: { '': {} } });

function wear(raw) {
    const code = /^0x[0-9a-f]{2}$/i.test(raw) ? Number(raw) : 0;
    if (code === 11) return { start: 100, end: 100, text: '超过额定寿命' };
    if (code < 1 || code > 10) return null;
    const end = code * 10;
    return { start: end - 10, end, text: (end - 10) + '–' + end + '%' };
}

function supported(report) {
    return [
        ...(report.devices || []).filter(chip => wear(chip.a) || wear(chip.b)),
        ...(report.disks || []).filter(d => Number.isInteger(d.percent) && d.percent >= 0 &&
            ((d.measure === 'used' && d.percent <= 255) || (d.measure === 'remaining' && d.percent <= 100)))
    ];
}

function wearBar(label, value, title) {
    return E('div', { class: 'ag-wear', title }, [
        E('span', { class: 'ag-wear-label' }, [label]),
        E('strong', { class: 'ag-wear-value' }, [value.text]),
        E('span', {
            class: 'ag-wear-track', 'aria-hidden': 'true',
            style: '--wear-start:' + value.start + '%;--wear-end:' + value.end + '%'
        }, [E('span', { class: 'ag-wear-fill' })])
    ]);
}

function row(chip) {
    const caption = E('div', { class: 'ag-health-caption' }, [
        E('small', {}, [(chip.measure ? '硬盘' : 'eMMC') + ' · ' + (chip.name || chip.device)])
    ]);
    const device = E('div', { class: 'ag-emmc-reading' }, [caption]);
    if (chip.measure) {
        const remaining = chip.measure === 'remaining';
        const used = remaining ? 100 - chip.percent : chip.percent;
        const end = Math.min(used, 100);
        if (remaining) caption.append(E('small', {}, ['剩余耐久度 ' + chip.percent + '%']));
        device.append(wearBar('已用耐久度', { start: end, end, text: used + '%' }));
    } else {
        const status = { '0x01': ['normal', '正常'], '0x02': ['warning', '预警'], '0x03': ['critical', '紧急'] }[String(chip.pre_eol).toLowerCase()];
        if (status) caption.append(E('small', { class: 'ag-spares', 'data-state': status[0],
            title: 'PRE_EOL_INFO = ' + chip.pre_eol }, ['备用块' + status[1]]));
        for (const key of ['a', 'b']) {
            const value = wear(chip[key]);
            if (value) device.append(wearBar(key.toUpperCase() + ' 类已用寿命', value,
                'DEVICE_LIFE_TIME_EST_TYP_' + key.toUpperCase() + ' = ' + chip[key]));
        }
    }
    return device;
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
