'use strict';
'require baseclass';
'require rpc';
'require ui';
'require apioai.updates as updates';

const devices = rpc.declare({ object: 'luci-rpc', method: 'getNetworkDevices' });
const lookupCarrier = rpc.declare({ object: 'apioai.network', method: 'carrier', nobatch: true });
const blank = '—';
const unique = values => [...new Set(values.filter(Boolean))];
const deviceOf = iface => iface?.l3_device || iface?.device;
const dockerDevice = name => /^(?:docker\d*|br-[0-9a-f]{12})$/i.test(name || '');
const groupTints = { wan: 'ag-mint', lan: 'ag-lilac', other: 'ag-service-tile' };
const glyphLabels = {
    '6-circle': 'IPv6 接口', 'box-seam': '容器网桥', bezier2: '隧道接口', 'usb-symbol': 'USB 网络接口',
    wifi: '无线接口', ethernet: '以太网接口', 'diagram-3': '网桥', globe2: '上联接口', 'hdd-network': '网络接口'
};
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
    // Exclude lease lifetimes and counters: ordinary dashboard polls must not trigger a lookup.
    const uplinkKey = routeOwners.length ? JSON.stringify(routes.map((entry, i) => {
        if (!entry) return null;
        const device = deviceOf(entry.iface);
        return [entry.iface.interface, device, inventory?.[device]?.ifindex, entry.route.nexthop,
            addresses(entry.iface, i === 0 ? 'ipv4' : 'ipv6').sort()];
    })) : null;
    return { groups, upstream, management,
        uplinkKey,
        gateways: unique(routes.map(r => r?.route.nexthop)),
        dns: unique(dnsSources.flatMap(iface => iface['dns-server'] || [])) };
}

function carrierName(info) {
    const name = info?.organization?.trim();
    if (name) {
        if (/^移动$|中国移动|中國移動|\bchina\s*mobile\b|\bcmnet\b/i.test(name)) return '中国移动';
        if (/^电信$|中国电信|中國電信|\bchina\s*telecom\b|\bchinanet\b/i.test(name)) return '中国电信';
        if (/^联通$|中国联通|中國聯通|\bchina\s*unicom\b|\bchina united network communications\b/i.test(name)) return '中国联通';
        if (/^广电$|中国广电|中國廣電|\bchina (?:broadnet|broadcasting network)\b/i.test(name)) return '中国广电';
        return name;
    }
    return info?.asn > 0 ? 'AS' + info.asn : '';
}

function carrierStatus(value) {
    const source = '通过当前 WAN 直连识别出口运营商。';
    const marks = { '中国移动': 'mobile', '中国联通': 'unicom', '中国电信': 'telecom', '中国广电': 'broadnet' };
    let key, lastUptime, generation = 0, nextLookup = 0;
    return function update(uplinkKey, uptime) {
        const changed = key !== uplinkKey || (uptime != null && lastUptime != null && uptime < lastUptime);
        key = uplinkKey;
        lastUptime = uptime;
        if (!changed && Date.now() < nextLookup) return;
        const current = ++generation;
        nextLookup = Infinity;
        if (!key) {
            delete value.dataset.carrier;
            value.textContent = '无上联';
            value.title = '未检测到活动的默认路由';
            return;
        }
        if (changed) {
            delete value.dataset.carrier;
            value.textContent = '检测中…';
            value.title = source;
        }
        return lookupCarrier().catch(() => null).then(info => {
            if (current !== generation) return;
            const name = carrierName(info);
            if (name) value.dataset.carrier = Object.hasOwn(marks, name) ? marks[name] : 'other';
            else delete value.dataset.carrier;
            value.textContent = name || '暂未识别';
            value.title = [info?.organization, info?.asn ? 'AS' + info.asn : null, source].filter(Boolean).join(' · ');
            nextLookup = Date.now() + (name ? 15 : 2) * 60 * 1000;
        });
    };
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
        [name, device].some(n => dockerDevice(n) || /^(?:easytier|tun\d+$|tap\d+$|wg\d+$|tailscale|zt[a-z0-9]{8,})/i.test(n || ''));
}

function interfaceGlyph(iface, group, hasMode, dev, meta) {
    const name = iface.interface, device = deviceOf(iface);
    if (name === 'wan6' || name === 'lan6' || iface.proto === 'dhcpv6') return '6-circle';
    if (dockerDevice(name) || dockerDevice(device)) return 'box-seam';
    if (serviceDevice(name, device, iface.proto, dev, meta)) return 'bezier2';
    if (meta?.port === 'usb' || (hasMode && name === 'wan')) return 'usb-symbol';
    if (dev?.wireless) return 'wifi';
    if (group === 'lan' || meta?.port === 'ethernet' || (hasMode && name === 'oec_home')) return 'ethernet';
    if (dev?.bridge || iface.proto === 'bridge') return 'diagram-3';
    return group === 'wan' ? 'globe2' : 'hdd-network';
}

function card() {
    const groups = {}, rows = new Map();
    const gateways = E('dd'), dns = E('dd'), dhcp = E('dd');
    const carrier = E('dd', { class: 'ag-carrier', 'aria-live': 'polite' }, ['暂未识别']);
    const updateCarrier = carrierStatus(carrier);
    const node = E('div', { class: 'ag-interface-columns' });
    function facts(entries) {
        return E('dl', { class: 'ag-interface-facts' }, entries.flatMap(([label, value]) => [E('dt', {}, [label]), value]));
    }
    for (const [key, title] of [['wan', 'WAN'], ['lan', 'LAN'], ['other', '其他服务口']]) {
        const empty = E('p', { class: 'ag-interface-empty' });
        const list = E('div', { class: 'ag-interface-list' }, [empty]);
        groups[key] = { list, empty };
        const summary = key === 'wan' ? facts([['出口运营商', carrier], ['上游网关', gateways], ['DNS', dns]]) :
            key === 'lan' ? facts([['下游 DHCP', dhcp]]) : null;
        const glyph = { wan: 'hdd-network', lan: 'ethernet', other: 'diagram-3' }[key];
        node.append(E('section', { class: 'ag-interface-group', 'aria-label': title }, [
            E('div', { class: 'ag-interface-head' }, [
                E('h3', {}, [E('i', { class: 'ag-icon i-' + glyph, 'aria-hidden': 'true' }), title]),
                ...(summary ? [summary] : [])
            ]),
            list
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
        ui.showModal(E('span', { class: 'ag-port-heading' }, [row.tile.cloneNode(true), E('span', {}, [title]), row.badge.cloneNode(true)]), [
            E('dl', { class: 'ag-port-facts' }, entries.filter(([key, value]) => value || key === 'IPv4' || key === 'IPv6')
                .map(([key, value]) => E('div', {}, [E('dt', {}, [key]), E('dd', {}, [value || blank])]))),
            E('div', { class: 'right ag-dialog-actions' }, [E('button', { type: 'button', class: 'ag-primary',
                click: () => { ui.hideModal(); if (row.button.isConnected) row.button.focus({ preventScroll: true }); } }, ['关闭'])])
        ], 'ag-port-dialog');
    }
    function createRow() {
        const title = E('strong'), sub = E('small'), badge = E('span', { class: 'ag-state' });
        const glyph = E('i'), tile = E('span', { 'aria-hidden': 'true' }, [glyph]);
        const button = E('button', { type: 'button', class: 'ag-iface-row' }, [
            tile, E('span', { class: 'ag-row-text' }, [title, sub]), badge
        ]);
        const row = { title, sub, badge, button, tile, glyph };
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
                const device = deviceOf(item.iface);
                const glyph = interfaceGlyph(item.iface, group, hasMode, hardware?.[device], inventory?.[device]);
                updates.set(row.glyph, 'className', 'ag-icon i-' + glyph);
                updates.set(row.tile, 'className', 'ag-tile ' + groupTints[group]);
                updates.set(row.tile, 'title', glyphLabels[glyph]);
                updates.set(row.title, 'textContent', item.title);
                updates.set(row.sub, 'textContent', unique([item.iface.interface, device,
                    addresses(item.iface, 'ipv4')[0] || addresses(item.iface, 'ipv6')[0]]).filter(value => value !== item.title).join(' · '));
                updates.set(row.badge, 'textContent', item.state);
                row.badge.classList.toggle('ag-idle', item.state !== '在线');
                if (list.children[index] !== row.button) list.insertBefore(row.button, list.children[index] || null);
            });
            const unavailable = !net || (group === 'other' && !hardware && !inventory);
            updates.set(empty, 'textContent', unavailable ? '接口状态暂不可用' : group === 'other' ? '暂无其他服务接口' : '暂无接口');
            updates.set(empty, 'hidden', items.length > 0);
        }
        for (const [key, row] of rows) if (!keep.has(key)) { row.button.remove(); rows.delete(key); }
        updates.set(gateways, 'textContent', data.gateways.join(' · ') || blank);
        updates.set(dns, 'textContent', data.dns.join(' · ') || blank);
        updates.set(dhcp, 'textContent', dhcpStatus(data.groups.lan, pools, mode));
        if (net) updateCarrier(data.uplinkKey, data.upstream?.uptime);
        return data;
    } };
}

return baseclass.extend({ card, devices });
