'use strict';
'require baseclass';
'require rpc';
'require poll';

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

return baseclass.extend({
    mount(resources) {
        const strip = E('section', { class: 'ag-accelerators', 'aria-label': '硬件加速', hidden: true });
        resources.append(strip);
        let previous = null;
        async function refresh() {
            const report = await L.resolveDefault(usage(), null);
            const gap = report?.uptime - previous?.uptime;
            const recent = gap > 0 && gap <= 10 ? (previous.units || {}) : {};
            const rows = [];
            for (const [key, label, glyph, description] of units) {
                const value = reading(report?.units?.[key], recent[key]);
                if (!value) continue;
                const percentage = value.percent != null;
                const title = percentage ? description : '根据两次采样间的硬件中断判断活动';
                rows.push(E('div', { 'data-unit': key, title }, [
                    E('div', { class: 'ag-accel-caption' }, [
                        E('span', {}, [E('i', { class: 'ag-icon i-' + glyph, 'aria-hidden': 'true' }), label]),
                        E('strong', {}, [value.text])
                    ]),
                    ...(percentage ? [E('meter', { min: 0, max: 100, value: value.percent, 'aria-label': label + '使用率' })] : [])
                ]));
            }
            strip.replaceChildren(...rows);
            strip.hidden = !rows.length;
            previous = report;
            return report == null || rows.length > 0;
        }
        refresh().then(supported => { if (supported) poll.add(refresh, 3); });
    }
});
