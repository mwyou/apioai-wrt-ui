'use strict';
'require baseclass';
'require rpc';
'require ui';

const devices = rpc.declare({ object: 'luci-rpc', method: 'getNetworkDevices' });
const blank = '—';
const unique = values => [...new Set(values.filter(Boolean))];
const deviceOf = iface => iface?.l3_device || iface?.device;
const addresses = (iface, family) => unique((iface?.[family + '-address'] || []).map(a => a.address)
    .concat(family === 'ipv6' ? (iface?.['ipv6-prefix-assignment'] || []).map(p => p['local-address']?.address) : []));

function defaultRoutes(iface, target) {
    return (iface?.route || []).filter(r => r.target === target && +r.mask === 0 &&
        (r.table == null || ['0', '254', 'main'].includes(String(r.table))));
}

function topology(net, hardware, inventory, zones, pools, hasMode, mode) {
    const bypass = mode === 'dhcp' || mode === 'static';
    const byName = new Map(net.map(iface => [iface.interface, iface]));
    const management = byName.get(bypass ? 'oec_home' : 'lan');
    const active = net.filter(iface => iface.up);
    const routes = ['0.0.0.0', '::'].map(target => active.flatMap(iface =>
        defaultRoutes(iface, target).map(route => ({ iface, route })))
        .sort((a, b) => (a.route.metric ?? a.iface.metric ?? 0) - (b.route.metric ?? b.iface.metric ?? 0))[0]);
    const routeOwners = unique(routes.map(r => r?.iface));
    const preferred = byName.get(bypass ? 'oec_home' : 'wan');
    const upstream = routeOwners[0] || preferred;
    const candidates = bypass ? [management] : ['wan', 'wan6'].map(n => byName.get(n));
    const dnsSources = unique([...routeOwners, ...candidates.filter(i => i?.up &&
        (!routeOwners.length || routeOwners.some(owner => deviceOf(owner) && deviceOf(owner) === deviceOf(i))))]);
    const groups = { wan: [], lan: [], other: [] };
    const claimed = new Set();
    const zoneByNetwork = new Map();
    for (const z of zones)
        for (const n of [].concat(z.network || []).flatMap(n => n.split(/\s+/))) zoneByNetwork.set(n, z.name);
    const dhcpNetworks = new Set(pools.map(p => p.interface));
    for (const iface of net) {
        const n = iface.interface, device = deviceOf(iface);
        if (!n || n === 'loopback') continue;
        claimed.add(iface.device);
        claimed.add(iface.l3_device);
        const zone = zoneByNetwork.get(n);
        let group = 'other', title = n;
        if (n === 'wan' || n === 'wan6' || (hasMode && n === 'oec_home')) {
            group = 'wan';
            title = n === 'wan' ? (hasMode ? 'USB WAN' : 'WAN') : n === 'wan6' ? 'WAN6' : '有线旁路上联';
        } else if (n === 'lan' || n === 'lan6') {
            group = 'lan';
            title = n === 'lan' ? (hasMode ? '有线 LAN' : 'LAN') : 'LAN6';
        } else if (serviceDevice(n, device, iface.proto, hardware?.[device], inventory?.[device])) {
            group = 'other';
        } else if (zone === 'wan' || routeOwners.includes(iface) || /^wan[_\d]/.test(n)) {
            group = 'wan';
        } else if (zone === 'lan' || dhcpNetworks.has(n)) {
            group = 'lan';
        }
        const inactive = hasMode && ((mode === 'router' && n === 'oec_home') ||
            (bypass && ['lan', 'wan', 'wan6'].includes(n)));
        const usbAbsent = hasMode && n === 'wan' && device && inventory != null && !Object.hasOwn(inventory, device);
        const state = iface.up ? '在线' : inactive ? '未启用' : usbAbsent ? '未接入' : iface.pending ? '连接中' : '未连接';
        groups[group].push({ key: 'net:' + n, title, iface, state });
    }
    // Docker and userspace tunnels need not register a network with netifd.
    for (const name of unique([...Object.keys(hardware || {}), ...Object.keys(inventory || {})]).sort()) {
        if (claimed.has(name) || name === 'lo') continue;
        const dev = hardware?.[name] || {}, meta = inventory?.[name] || {};
        if (dev.master || dev.wireless || meta.port || !(dev.bridge || serviceDevice(name, name, '', dev, meta))) continue;
        const iface = { device: name, proto: dev.bridge ? 'bridge' : meta.tunnel ? 'tun' : dev.devtype,
            'ipv4-address': dev.ipaddrs, 'ipv6-address': dev.ip6addrs };
        const title = name === 'docker0' ? 'Docker' : /^easytier\d*$/i.test(name) ? 'EasyTier' : name;
        const state = dev.flags?.up !== false && (dev.up || meta.state === 'up') ? '在线' :
            meta.state === 'unknown' ? '已识别' : '未连接';
        groups.other.push({ key: 'dev:' + name, title, iface, state });
    }
    const primary = bypass ? ['oec_home', 'wan', 'wan6'] : ['wan', 'wan6', 'oec_home'];
    const rank = n => primary.includes(n) ? primary.indexOf(n) : primary.length;
    groups.wan.sort((a, b) => rank(a.iface.interface) - rank(b.iface.interface));
    return { groups, upstream, management,
        gateways: unique(routes.map(r => r?.route.nexthop)),
        dns: unique(dnsSources.flatMap(iface => iface['dns-server'] || [])) };
}

function dhcpStatus(interfaces, pools, mode) {
    if (mode === 'dhcp' || mode === 'static') return '已关闭';
    const names = new Set(interfaces.map(row => row.iface.interface));
    const settings = pools.filter(p => names.has(p.interface)).map(p =>
        [p.interface, p.ignore === '1' || p.dhcpv4 === 'disabled' ? '已关闭' : '已启用']);
    const states = unique(settings.map(([, state]) => state));
    if (!states.length) return '未知';
    return states.length === 1 ? states[0] : settings.map(([n, state]) => n + ' ' + state).join(' · ');
}

function serviceDevice(name, device, proto, dev, meta) {
    const tunnel = /^(wireguard|openvpn|easytier|gre|gretap|vxlan|tun|tap)$/;
    return meta?.tunnel || tunnel.test(proto) || tunnel.test(dev?.devtype) ||
        [name, device].some(n => /^(?:docker\d+$|br-[0-9a-f]{12}$|easytier|tun\d+$|tap\d+$|wg\d+$|tailscale|zt[a-z0-9]{8,})/i.test(n || ''));
}

function card() {
    const groups = {}, rows = new Map();
    const gateways = E('dd'), dns = E('dd'), dhcp = E('dd');
    const node = E('div', { class: 'ag-interface-columns' });
    function facts(entries) {
        return E('dl', { class: 'ag-interface-facts' }, entries.flatMap(([label, value]) => [E('dt', {}, [label]), value]));
    }
    for (const [key, title] of [['wan', 'WAN'], ['lan', 'LAN'], ['other', '其他服务口']]) {
        const list = E('div', { class: 'ag-interface-list' });
        const empty = E('p', { class: 'ag-interface-empty' });
        groups[key] = { list, empty };
        const footer = key === 'wan' ? facts([['上游网关', gateways], ['DNS', dns]]) :
            key === 'lan' ? facts([['下游 DHCP', dhcp]]) : null;
        const glyph = { wan: 'hdd-network', lan: 'ethernet', other: 'diagram-3' }[key];
        node.append(E('section', { class: 'ag-interface-group', 'aria-label': title }, [
            E('h3', {}, [E('i', { class: 'ag-icon i-' + glyph, 'aria-hidden': 'true' }), title]),
            list, empty, ...(footer ? [footer] : [])
        ]));
    }
    function show(row) {
        const { title, iface } = row.item;
        const protocols = { static: '静态地址', dhcp: 'DHCP 客户端', dhcpv6: 'DHCPv6 客户端', pppoe: 'PPPoE', bridge: '网桥', tun: 'TUN/TAP' };
        const entries = [
            ['接口', iface.interface], ['网络设备', deviceOf(iface)], ['协议', protocols[iface.proto] || iface.proto],
            ['IPv4', addresses(iface, 'ipv4').join(' · ')], ['IPv6', addresses(iface, 'ipv6').join(' · ')],
            ['网关', unique(['0.0.0.0', '::'].flatMap(target => defaultRoutes(iface, target).map(r => r.nexthop))).join(' · ')],
            ['DNS', (iface['dns-server'] || []).join(' · ')]
        ];
        ui.showModal(E('span', { class: 'ag-port-heading' }, [E('span', {}, [title]), row.badge.cloneNode(true)]), [
            E('dl', { class: 'ag-port-facts' }, entries.filter(([key, value]) => value || key === 'IPv4' || key === 'IPv6')
                .map(([key, value]) => E('div', {}, [E('dt', {}, [key]), E('dd', {}, [value || blank])]))),
            E('div', { class: 'right ag-dialog-actions' }, [E('button', { type: 'button', class: 'ag-primary',
                click: () => { ui.hideModal(); if (row.button.isConnected) row.button.focus({ preventScroll: true }); } }, ['关闭'])])
        ], 'ag-port-dialog');
    }
    function createRow() {
        const title = E('strong'), sub = E('small'), badge = E('span', { class: 'ag-state' });
        const button = E('button', { type: 'button', class: 'ag-iface-row' }, [
            E('span', { class: 'ag-row-text' }, [title, sub]), badge
        ]);
        const row = { title, sub, badge, button };
        button.addEventListener('click', () => show(row));
        return row;
    }
    return { node, update(net, hardware, inventory, zones, pools, hasMode, mode) {
        const data = topology(net || [], net && hardware, net && inventory, zones, pools, hasMode, mode);
        const keep = new Set();
        for (const [group, items] of Object.entries(data.groups)) {
            const { list, empty } = groups[group];
            items.forEach((item, index) => {
                let row = rows.get(item.key);
                if (!row) { row = createRow(); rows.set(item.key, row); }
                keep.add(item.key);
                row.item = item;
                row.title.textContent = item.title;
                row.sub.textContent = unique([item.iface.interface, deviceOf(item.iface),
                    addresses(item.iface, 'ipv4')[0] || addresses(item.iface, 'ipv6')[0]]).filter(value => value !== item.title).join(' · ');
                row.badge.textContent = item.state;
                row.badge.classList.toggle('ag-idle', item.state !== '在线');
                if (list.children[index] !== row.button) list.insertBefore(row.button, list.children[index] || null);
            });
            empty.textContent = group === 'other' ? '暂无其他服务接口' : '暂无接口';
            if (!net || (group === 'other' && !hardware && !inventory)) empty.textContent = '接口状态暂不可用';
            empty.hidden = items.length > 0;
        }
        for (const [key, row] of rows) if (!keep.has(key)) { row.button.remove(); rows.delete(key); }
        gateways.textContent = data.gateways.join(' · ') || blank;
        dns.textContent = data.dns.join(' · ') || blank;
        dhcp.textContent = dhcpStatus(data.groups.lan, pools, mode);
        return data;
    } };
}

return baseclass.extend({ card, devices });
