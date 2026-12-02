'use strict';
'require view';
'require rpc';
'require fs';
'require ui';
'require uci';
'require poll';
'require apioai.status as details';
'require apioai.emmc as emmc';
'require apioai.accelerators as accelerators';
'require apioai.traffic as traffic';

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
const historyFile = '/tmp/apioai-traffic/history';
function snapshot(hasMode, hasCPU) {
    return Promise.all([
        optional(infoCall(), {}),
        hasCPU ? optional(cpuCall(), {}) : {},
        optional(interfacesCall(), []),
        hasMode ? optional(modeCall(), {}) : {}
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
function defaultRoute(iface, target) {
    return iface?.route?.find(route => route.target === target && +route.mask === 0 && !route.table);
}
function gateway(iface) {
    return (defaultRoute(iface, '0.0.0.0') || defaultRoute(iface, '::'))?.nexthop;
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
        const [tree, methods] = await Promise.all([optional(ui.menu.load(), {}), optional(rpc.list('luci'), {})]);
        const hasMode = !!tree.children?.admin?.children?.network?.children?.oecmode?.satisfied;
        const hasCPU = !!methods.luci?.getCPUUsage;
        return Promise.all([
            optional(boardCall(), {}),
            snapshot(hasMode, hasCPU),
            optional(fs.read(historyFile), ''),
            optional(uci.load('dhcp'), null),
            emmc.load(), accelerators.load(),
            hasMode, hasCPU
        ]);
    },
    render([board, initial, history, , devices, acceleration, hasMode, hasCPU]) {
        const chart = traffic.chart(),
            ip = E('strong'),
            modeName = E('strong'),
            age = E('strong'),
            foot = E('span'),
            nextHop = E('dd'),
            dns = E('dd');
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
        const state = {};
        function port(key, title, glyph, tint) {
            const sub = E('small'),
                badge = E('span', { class: 'ag-state' });
            const row = E('button', { type: 'button', class: 'ag-iface-row' }, [
                E('span', { class: 'ag-tile ag-' + tint }, [icon(glyph)]),
                E('span', { class: 'ag-row-text' }, [E('strong', {}, [title]), sub]),
                badge
            ]);
            state[key] = { sub, badge };
            row.addEventListener('click', () => {
                const ifc = state[key].iface;
                const protoNames = { static: '静态地址', dhcp: 'DHCP 客户端', pppoe: 'PPPoE', dhcpv6: 'DHCPv6 客户端' };
                const entries = [
                    ['接口', ifc?.interface],
                    ['网络设备', ifc?.l3_device || ifc?.device],
                    ['协议', protoNames[ifc?.proto] || ifc?.proto],
                    ['IPv4', address(ifc)],
                    ...(gateway(ifc) ? [['网关', gateway(ifc)]] : [])
                ];
                const heading = E('span', { class: 'ag-port-heading' }, [
                    E('span', { class: 'ag-tile ag-' + tint }, [icon(glyph)]),
                    E('span', {}, [title]), badge.cloneNode(true)
                ]);
                ui.showModal(heading, [
                    E('dl', { class: 'ag-port-facts' }, entries.map(([name, value]) =>
                        E('div', {}, [E('dt', {}, [name]), E('dd', {}, [value || blank])]))),
                    E('div', { class: 'right ag-dialog-actions' }, [
                        E('button', { type: 'button', class: 'ag-primary', click: () => {
                            ui.hideModal();
                            row.focus({ preventScroll: true });
                        } }, ['关闭'])
                    ])
                ], 'ag-port-dialog');
            });
            return row;
        }
        const ports = panel('网络接口', [
            port('wan', hasMode ? 'USB WAN' : 'WAN', hasMode ? 'usb-symbol' : 'hdd-network', 'mint'),
            port('lan', hasMode ? '有线 LAN' : 'LAN', 'ethernet', 'lilac'),
            E('dl', { class: 'ag-upstream' }, [E('dt', {}, ['上游网关']), nextHop, E('dt', {}, ['DNS']), dns]),
            E('div', { class: 'ag-card-foot' }, [icon('hdd-network'), foot])
        ]);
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
        accelerators.mount(resources, acceleration);
        function meter(key, text, percent) {
            const m = meters[key];
            m.value.textContent = text;
            m.bar.hidden = !Number.isFinite(percent);
            if (!m.bar.hidden) m.bar.value = percent;
        }
        function update([info, cpu, net, mode]) {
            const known = ['router', 'static', 'dhcp'].includes(mode.mode),
                bypass = known && mode.mode !== 'router';
            const iface = (name) => net.find((x) => x.interface === name);
            const routeOwner = target => net.find(x => x.up && defaultRoute(x, target));
            const wan = (!hasMode && (routeOwner('0.0.0.0') || routeOwner('::'))) || iface('wan'),
                lan = iface(bypass ? 'oec_home' : 'lan');
            ip.textContent = mode.current || address(lan) || blank;
            modeName.textContent = known
                ? !bypass
                    ? '主路由'
                    : mode.mode === 'dhcp'
                      ? '旁路由 · DHCP'
                      : '旁路由 · 固定 IP'
                : blank;
            age.textContent = duration(info.uptime);
            for (const [key, port] of [
                ['wan', wan],
                ['lan', lan]
            ]) {
                const s = state[key];
                s.iface = port;
                s.sub.textContent = [port?.l3_device || port?.device, address(port)].filter(Boolean).join(' · ') || blank;
                s.badge.textContent =
                    key === 'wan' && bypass ? '未启用' : port?.up ? '在线' : '未连接';
                s.badge.classList.toggle('ag-idle', s.badge.textContent !== '在线');
            }
            const dhcp = uci.sections('dhcp', 'dhcp').find(section => section.interface === 'lan');
            const upstream = bypass ? lan : wan;
            nextHop.textContent = gateway(upstream) || blank;
            dns.textContent = upstream?.['dns-server']?.join(' · ') || blank;
            foot.textContent =
                !dhcp
                    ? '下游 DHCP 状态未知'
                    : !bypass && dhcp.ignore !== '1'
                      ? '下游 DHCP 已启用'
                      : '下游 DHCP 已关闭';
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
            chart.select(upstream, info);
        }
        chart.data(history);
        update(initial);
        poll.add(chart.refresh, traffic.pollSeconds);
        poll.add(() => snapshot(hasMode, hasCPU).then(update), 10);
        poll.add(() => optional(fs.read(historyFile), '').then(chart.data), 60);
        return E('div', { id: 'ag-dashboard', class: 'ag-dashboard' }, [
            hero,
            E('div', { class: 'ag-overview-grid' }, [chart.node, ports]),
            details.render()
        ]);
    },
    handleSaveApply: null,
    handleSave: null,
    handleReset: null
});
