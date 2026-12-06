'use strict';
'require baseclass';
'require rpc';
'require apioai.updates as updates';

const usage = rpc.declare({ object: 'apioai.accelerators', method: 'usage', expect: { '': {} } });
const units = [
    ['npu', 'NPU', 'diagram-3', '推理核心的平均使用率'],
    ['gpu', 'GPU', 'gpu-card', '图形处理器使用率'],
    ['decode', 'VPU 解码', 'box-arrow-in-down', '最忙解码引擎的硬件使用率'],
    ['encode', 'VPU 编码', 'box-arrow-up', '最忙编码引擎的硬件使用率']
];

function reading(sample, previous) {
    if (Number.isFinite(sample?.percent) && sample.percent >= 0 && sample.percent <= 100) {
        const p = sample.percent;
        return { text: p > 0 && p < 0.1 ? '<0.1%' : Number(p.toFixed(1)) + '%', percent: p };
    }
    if (!Number.isSafeInteger(sample?.events) || sample.events < 0) return null;
    const before = previous?.events;
    return { text: !Number.isSafeInteger(before) || before > sample.events ? '采样中'
        : before < sample.events ? '有活动' : '未见活动' };
}

function load() { return L.resolveDefault(usage(), null); }

return baseclass.extend({
    load,
    mount(resources, initial, signal) {
        const strip = E('section', { class: 'ag-accelerators', 'aria-label': '硬件加速', hidden: true });
        resources.append(strip);
        let previous = null;
        const controls = new Map();
        function update(report) {
            if (report == null) {
                for (const { text, bar } of controls.values()) {
                    updates.set(text, 'textContent', '—');
                    updates.set(bar.style, 'visibility', 'hidden');
                }
                return;
            }
            const gap = report?.uptime - previous?.uptime;
            const recent = gap > 0 && gap <= 10 ? (previous.units || {}) : {};
            const rows = [];
            for (const [key, label, glyph, description] of units) {
                const value = reading(report?.units?.[key], recent[key]);
                if (!value) continue;
                const percentage = value.percent != null;
                if (!controls.has(key)) {
                    const text = E('strong');
                    const bar = E('meter', { min: 0, max: 100, 'aria-label': label + '使用率' });
                    const row = E('div', { 'data-unit': key }, [
                        E('div', { class: 'ag-accel-caption' }, [
                            E('span', {}, [E('i', { class: 'ag-icon i-' + glyph, 'aria-hidden': 'true' }), label]), text
                        ]), bar
                    ]);
                    controls.set(key, { row, text, bar });
                }
                const { row, text, bar } = controls.get(key);
                updates.set(row, 'title', percentage ? description : '根据两次采样间的硬件中断判断活动');
                updates.set(text, 'textContent', value.text);
                updates.set(bar, 'hidden', !percentage);
                updates.set(bar.style, 'visibility', '');
                if (percentage) updates.set(bar, 'value', value.percent);
                rows.push(row);
            }
            if (rows.length !== strip.childElementCount || rows.some((row, i) => row !== strip.children[i]))
                strip.replaceChildren(...rows);
            updates.set(strip, 'hidden', !rows.length);
            previous = report;
        }
        update(initial);
        if (initial == null || !strip.hidden) updates.poll(() => load().then(update), 3, signal);
    }
});
