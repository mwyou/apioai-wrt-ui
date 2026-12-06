'use strict';
'require view';
'require rpc';
'require uci';
'require apioai.updates as updates';
'require apioai.status as details';
'require apioai.emmc as emmc';
'require apioai.accelerators as accelerators';
'require apioai.traffic as traffic';
'require apioai.interfaces as interfaces';

const boardCall = rpc.declare({ object: 'system', method: 'board' });
const infoCall = rpc.declare({ object: 'system', method: 'info' });
const cpuCall = rpc.declare({ object: 'luci', method: 'getCPUUsage' });
const interfacesCall = rpc.declare({
    object: 'network.interface',
    method: 'dump',
    expect: { interface: [] }
});
const modeCall = rpc.declare({ object: 'oecwrt.mode', method: 'read' });
const optional = (request, fallback) => L.resolveDefault(request, fallback);
const icon = (name) => E('i', { class: 'ag-icon i-' + name, 'aria-hidden': 'true' });
const panel = (title, content, right) =>
    E('section', { class: 'ag-panel ag-glass' }, [
        E('div', { class: 'ag-card-head' }, [E('h2', {}, [title]), right || E('span')]),
        ...content
    ]);
const blank = '—';
function snapshot(hasMode, hasCPU) {
    return Promise.all([
        optional(infoCall(), {}),
        hasCPU ? optional(cpuCall(), {}) : {},
        optional(interfacesCall(), null),
        hasMode ? optional(modeCall(), {}) : {},
        optional(details.devices(), null),
        optional(interfaces.devices(), null)
    ]);
}
function bytes(value) {
    if (!Number.isFinite(value)) return blank;
    if (value >= 1073741824) return (value / 1073741824).toFixed(1) + ' GiB';
    return Math.round(value / 1048576) + ' MiB';
}
function address(iface) {
    return iface?.['ipv4-address']?.[0]?.address;
}
function duration(s) {
    if (!Number.isFinite(s)) return blank;
    return (
        Math.floor(s / 86400) +
        ' 天 ' +
        (Math.floor(s / 3600) % 24) +
        ' 小时 ' +
        (Math.floor(s / 60) % 60) +
        ' 分'
    );
}
function fraction(used, total) {
    return Number.isFinite(used) && total > 0 ? Math.max(0, Math.min(100, (100 * used) / total)) : NaN;
}
return view.extend({
    async load() {
        const hasMode = !!document.querySelector('#ag-nav a[href$="/admin/network/oecmode"]');
        const methods = await optional(rpc.list('luci'), {});
        const hasCPU = !!methods.luci?.getCPUUsage;
        return Promise.all([
            optional(boardCall(), {}),
            snapshot(hasMode, hasCPU),
            Promise.all(['dhcp', 'firewall'].map(config => optional(uci.load(config), null))),
            emmc.load(), accelerators.load(),
            hasMode, hasCPU
        ]);
    },
    render([board, initial, , devices, acceleration, hasMode, hasCPU]) {
        const lifetime = new AbortController();
        document.addEventListener('apioai-view-leave', () => lifetime.abort(), { once: true });
        const signal = lifetime.signal;
        const chart = traffic.chart(signal),
            ip = E('strong'),
            modeName = E('strong'),
            age = E('strong');
        function fact(label, value) {
            return E('div', {}, [E('small', {}, [label]), value]);
        }
        const identity = E('div', { class: 'ag-hero-content' }, [
            E('h2', {}, [board.hostname || blank]),
            E('p', {}, [[board.model, board.kernel].filter(Boolean).join(' · ')]),
            E('div', { class: 'ag-hero-facts' }, [
                fact('管理地址', ip),
                ...(hasMode ? [fact('工作模式', modeName)] : []),
                fact('运行时间', age)
            ])
        ]);
        const networkCard = interfaces.card();
        const ports = panel('网络接口', [networkCard.node]);
        ports.classList.add('ag-ports');
        const meters = {};
        function resource(name, label, glyph) {
            const value = E('strong'),
                bar = E('meter', { min: 0, max: 100, 'aria-label': label });
            meters[name] = { value, bar };
            return E('div', {}, [E('span', {}, [icon(glyph), label]), value, bar]);
        }
        const resources = E('section', { class: 'ag-resources', 'aria-label': '设备资源' }, [
            E('div', { class: 'ag-card-head' }, [
                E('h3', {}, ['设备资源'])
            ]),
            E('div', { class: 'ag-resource-list' }, [
                resource('cpu', hasCPU ? 'CPU 使用率' : '1 分钟负载', 'cpu'),
                resource('mem', '内存', 'memory'),
                resource('root', '系统存储', 'device-ssd')
            ])
        ]);
        const hero = E('article', { class: 'ag-hero ag-glass' }, [identity, resources]);
        const health = emmc.render(devices);
        if (health) resources.before(health);
        accelerators.mount(resources, acceleration, signal);
        function meter(key, text, percent) {
            const m = meters[key];
            updates.set(m.value, 'textContent', text);
            updates.set(m.bar, 'hidden', !Number.isFinite(percent));
            if (!m.bar.hidden) updates.set(m.bar, 'value', percent);
        }
        function update([info, cpu, net, mode, netdevs, hardware]) {
            if (signal.aborted) return;
            const known = ['router', 'static', 'dhcp'].includes(mode.mode),
                bypass = known && mode.mode !== 'router';
            const { upstream, management } = networkCard.update(net, hardware, netdevs,
                uci.sections('firewall', 'zone'), uci.sections('dhcp', 'dhcp'), hasMode, mode.mode);
            updates.set(ip, 'textContent', mode.current || address(management) || blank);
            updates.set(modeName, 'textContent', known
                ? !bypass
                    ? '主路由'
                    : mode.mode === 'dhcp'
                      ? '旁路由 · DHCP'
                      : '旁路由 · 固定 IP'
                : blank);
            updates.set(age, 'textContent', duration(info.uptime));
            const mem = info.memory || {},
                used = mem.total - (mem.available ?? mem.free + (mem.buffered || 0) + (mem.cached || 0));
            const cpuPct = parseFloat(cpu.cpuusage),
                disk = info.root || {};
            const load = info.load?.[0];
            const cpuValue = hasCPU ? (Number.isFinite(cpuPct) ? cpuPct + '%' : blank)
                : (Number.isFinite(load) ? (load / 65536).toFixed(2) : blank);
            meter('cpu', cpuValue, cpuPct);
            meter(
                'mem',
                Number.isFinite(used) ? bytes(used) + ' / ' + bytes(mem.total) : blank,
                fraction(used, mem.total)
            );
            meter(
                'root',
                disk.total ? bytes(disk.used * 1024) + ' / ' + bytes(disk.total * 1024) : blank,
                fraction(disk.used, disk.total)
            );
            chart.select(upstream, info, net || [], netdevs);
        }
        update(initial);
        updates.poll(chart.refresh, traffic.pollSeconds, signal);
        updates.poll(() => snapshot(hasMode, hasCPU).then(update), 10, signal);
        updates.poll(chart.refreshHistory, 60, signal);
        return E('div', { id: 'ag-dashboard', class: 'ag-dashboard' }, [
            hero,
            E('div', { class: 'ag-overview-grid' }, [chart.node, ports]),
            details.render(signal)
        ]);
    },
    handleSaveApply: null,
    handleSave: null,
    handleReset: null
});
