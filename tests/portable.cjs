'use strict';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '../root');
const dashboard = fs.readFileSync(path.join(root, 'www/luci-static/resources/view/apioai/overview.js'), 'utf8');
const visibility = { hidden: false };
let tick;
const updates = new Function('baseclass', 'poll', 'document',
    fs.readFileSync(path.join(root, 'www/luci-static/resources/apioai/updates.js'), 'utf8'))(
    { extend: obj => obj }, {
        add: run => { tick = run; },
        remove: run => { assert.equal(run, tick); tick = null; }
    }, visibility);

async function verifyNavigationPaint() {
    const source = fs.readFileSync(path.join(root, 'www/luci-static/resources/apioai/navigation.js'), 'utf8');
    const createPaint = new Function('document', 'dom', 'poll', 'ui',
        source.slice(0, source.indexOf('return baseclass.extend')) + '\nreturn paintView;');
    for (const cancel of [false, true]) {
        const viewport = { children: ['firewall'] };
        const document = { createElement: () => ({ children: [] }), dispatchEvent() {} };
        const dom = {
            content(node, value) { node.children = []; this.append(node, value); },
            append(node, value) { if (value != null) node.children.push(value); }
        };
        let polls = 0, commits = 0;
        const poll = {
            queue: [],
            add(fn) { this.queue.push({ fn }); fn(); return true; },
            remove() { return false; }
        };
        const original = [dom.content, dom.append, poll.add, poll.remove];
        const ui = {
            instantiateView() {
                dom.content(viewport, { nodeType: 1, classList: { contains: name => name === 'spinning' } });
                poll.add(() => {
                    polls++;
                    assert.deepEqual(viewport.children, ['logs', 'footer'], 'Log polls must target the new view');
                });
            }
        };
        const controller = new AbortController();
        const painting = createPaint(document, dom, poll, ui)('status/syslog', new Set(), viewport,
            controller.signal, () => { commits++; });
        assert.deepEqual(viewport.children, ['firewall']);
        assert.equal(polls, 0);
        if (cancel) controller.abort();
        dom.content(viewport, 'logs');
        dom.append(viewport, 'footer');
        await painting;
        assert.deepEqual(viewport.children, cancel ? ['firewall'] : ['logs', 'footer']);
        assert.equal(commits, cancel ? 0 : 1);
        assert.equal(polls, cancel ? 0 : 1);
        assert.deepEqual([dom.content, dom.append, poll.add, poll.remove], original);
    }
}

async function verifyTraffic() {
    const source = fs.readFileSync(path.join(root, 'www/luci-static/resources/apioai/traffic.js'), 'utf8');
    const { liveSeries, windowRates, strokeSamples } = new Function('rpc', source.slice(0, source.indexOf('return baseclass.extend')) +
        '\nreturn { liveSeries, windowRates, strokeSamples };')({ declare() {} });
    const levels = [0, 0, 5, 100, 1, 2, 2, 0];
    let segment = 0;
    strokeSamples({
        beginPath() {}, moveTo() {}, stroke() {},
        bezierCurveTo(x1, y1, x2, y2, x, y) {
            const a = levels[segment++], b = levels[segment];
            assert.deepEqual([x, y], [segment, b]);
            assert.ok(x1 < x2 && x2 < x);
            assert.ok([y1, y2].every(h => h >= Math.min(a,b) && h <= Math.max(a,b)));
            if (a === 100) assert.equal(y1, a);
            if (b === 100) assert.equal(y2, b);
        }
    }, levels.map((y,x) => ({ x, y })));
    assert.equal(segment, levels.length - 1);
    const series = liveSeries(-Infinity), epoch = 1234567890;
    const row = (t, rx, tx) => [epoch + t, rx, 17, tx, 31];
    const samples = [row(0, 0, 0), row(1, 0, 0), row(3, 25e6, 5e6)];
    series.accept(samples, 3);
    assert.equal(series.read(3).current, null, 'Unverified collector cache on older procd');
    assert.deepEqual(series.read(3, epoch).current, {end: epoch + 3, dt: 2, rx: 100e6, tx: 20e6});
    series.accept([...samples, row(4, 25e6, 5e6)], 4);
    assert.equal(series.read(4).current.rx, 0, 'A genuine idle sample has a numeric rate');
    assert.equal(series.read(10).current, null, 'Repeated old samples cannot freeze a speed on screen');
    const history = windowRates(series.read(4).records, epoch + 4, 3600, 60);
    assert.equal(history.covered, 4);
    assert.deepEqual(history.mean, {rx: 50e6, tx: 10e6});
    series.accept([row(30, 8e6, 2e6)], 30);
    assert.equal(series.read(30).current, null, 'No delta across an outage');
    series.accept([row(31, 1, 2)], 31);
    assert.equal(series.read(31).current, null, 'No delta across a counter reset');
    series.accept([row(32, 11, 22)], 32);
    assert.equal(series.read(32).current.tx, 160);
    series.accept([], 33);
    assert.equal(series.read(33).current, null);
    series.accept([row(33, 29, 28)], 120);
    assert.equal(series.read(120).current, null, 'An old collector cache after a tab was hidden stays stale');
    for (let t = 33; t <= 240; t++) series.accept([row(t, t, t)], t);
    assert.equal(series.read(240).records.length, 180);

    // Drive the rendered card through an overlapping USB request and a WAN switch.
    let now = 10;
    const pending = [], histories = [];
    const prefs = new Map();
    function element(tag, attrs = {}, children = []) {
        const e = { tag, children, dataset: { hours: attrs['data-hours'] }, ...attrs,
            append(child) { this.children.push(child); },
            replaceChildren(...children) { this.children = children; },
            addEventListener(type, handler) { this[type] = handler; },
            setAttribute(key, value) { this[key] = value; } };
        return e;
    }
    const theme = new Function('updates', 'baseclass', 'rpc', 'L', 'E', 'performance', 'ResizeObserver', 'window', source)(updates,
        { extend: x => x }, { declare: ({method}) => method === 'history'
            ? source => new Promise(resolve => histories.push({source, resolve}))
            : (mode, dev) => new Promise(resolve => pending.push({mode, dev, resolve})) },
        { resolveDefault: p => p }, element, { now: () => now * 1000 }, class { observe() {} },
        { addEventListener() {}, localStorage: { getItem: k => prefs.get(k), setItem: (k,v) => prefs.set(k,v) } });
    const card = theme.chart(), [head, rates, , note] = card.node.children;
    const [, picker, ranges] = head.children, buttons = ranges.children;
    const values = () => rates.children.map(box => box.children[1].textContent);
    const lan = { interface: 'lan', l3_device: 'br-lan', up: true };
    const setNetwork = (chart, name, up, includeLan = true, index = 2) => {
        const wan = { interface: 'tether', device: 'fallback', l3_device: name, up };
        chart.select(wan, { uptime: 100 + now, unixtime: epoch + now }, includeLan ? [wan, lan] : [wan],
            { ...(up && { [name]: {ifindex: 4, state: 'up'} }), ...(includeLan && { 'br-lan': {ifindex: index, state: 'up'} }) });
    };
    const select = (name, up = true) => setNetwork(card, name, up);
    select('usb0');
    assert.deepEqual(buttons.map(b => b['aria-pressed']), ['true','false','false','false']);
    select('enx1');
    assert.deepEqual(pending.map(p => [p.mode, p.dev]), [['interface','usb0'],['interface','enx1']]);
    now = 12;
    pending[1].resolve([row(9, 0, 0), row(10, 9e6, 8e6), row(11, 10e6, 10e6), row(12, 12e6, 11e6)]);
    await card.refresh();
    pending[0].resolve(samples);
    await Promise.resolve();
    assert.deepEqual(values(), ['16.00', '8.00']);
    assert.match(note.textContent, /^enx1/);
    for (const button of buttons.slice(1)) {
        button.click();
        assert.equal(histories.at(-1).source, 'tether');
        histories.at(-1).resolve([[112, 10, 4e6, 2e6]]);
        await card.refreshHistory();
        assert.equal(button['aria-pressed'], 'true');
        assert.deepEqual(values(), ['4.00', '2.00']);
    }
    select('enx1', false);
    buttons[0].click();
    assert.deepEqual(values(), ['—', '—']);
    assert.match(note.textContent, /未连接/);
    picker.value = 'br-lan';
    picker.change();
    assert.equal(pending.at(-1).dev, 'br-lan');
    assert.equal(rates.children[0].children[0].children[1].textContent, '当前接收 RX');
    buttons[1].click();
    const late = histories.at(-1);
    assert.equal(late.source, '@br-lan');
    select('eth1');
    picker.value = 'eth1';
    picker.change();
    assert.equal(histories.at(-1).source, '@eth1');
    histories.at(-1).resolve([[112, 10, 7e6, 3e6]]);
    await card.refreshHistory();
    late.resolve([[112, 10, 20e6, 90e6]]);
    await Promise.resolve();
    assert.deepEqual(values(), ['7.00', '3.00']);
    picker.value = 'br-lan';
    picker.change();
    histories.at(-1).resolve([[112, 10, 0, 9e6]]);
    await card.refreshHistory();
    setNetwork(card, 'eth1', true, false);
    assert.equal(picker.value, 'br-lan');
    assert.match(note.textContent, /br-lan · 未连接/);
    assert.deepEqual(values(), ['0.00', '9.00'], 'An unplugged device keeps its own history');
    buttons[0].click();
    assert.deepEqual(values(), ['—', '—']);
    const reopened = theme.chart();
    setNetwork(reopened, 'eth1', true);
    assert.equal(reopened.node.children[0].children[1].value, 'br-lan');
    const before = pending.length;
    setNetwork(reopened, 'eth1', true, true, 12);
    assert.equal(pending.length, before + 1, 'Same-name replacement starts a fresh live series');
}

function verifyPorts() {
    const source = fs.readFileSync(path.join(root, 'www/luci-static/resources/apioai/status.js'), 'utf8');
    const ports = new Function('rpc', source.slice(0, source.indexOf('async function renderPorts')) +
        '\nreturn physicalPorts;')({ declare() {} });
    const native = { role: 'unknown', device: 'eth0' };
    const board = JSON.stringify({network:{lan:{device:'eth0'}, wan:{device:'usb0'}}});
    const fixed = { eth0:{port:'ethernet'}, 'br-lan':{}, docker0:{}, wlan0:{} };
    for (const name of ['usb0', 'enx1a2b3c', 'eth1']) {
        const inventory = { ...fixed, [name]: {port:'usb', driver:'rndis_host'} };
        assert.deepEqual(ports([[native], board],inventory), [native, {device:name}]);
        assert.equal(ports([[native, {device:name}], board],inventory).length, 2);
        assert.equal(ports(null,inventory).length, 2);
    }
    assert.deepEqual(ports([[], board], fixed), [{role:'lan', device:'eth0'}]);
    assert.deepEqual(ports([[native, {device:'usb0'}], board], fixed), [native]);
}

function verifyInterfaceGroups() {
    const source = fs.readFileSync(path.join(root, 'www/luci-static/resources/apioai/interfaces.js'), 'utf8');
    const { topology, dhcpStatus, addresses, interfaceGlyph } = new Function('rpc', source.slice(0, source.lastIndexOf('return baseclass.extend')) +
        '\nreturn { topology, dhcpStatus, addresses, interfaceGlyph };')({ declare() {} });
    const route = (target, nexthop, metric) => ({ target, nexthop, mask: 0, metric });
    const gw = '192.168.191.112', v6 = 'fe80::1';
    const wan = { interface: 'wan', l3_device: 'usb0', up: true, route: [route('0.0.0.0', gw, 10)], 'dns-server': [gw] };
    const wan6 = { interface: 'wan6', l3_device: 'usb0', up: true, route: [route('::', v6, 10)], 'dns-server': [gw, '2001:db8::53'] };
    const lan = { interface: 'lan', device: 'br-lan', up: true, 'dns-server': ['192.168.1.1'] };
    const home = { interface: 'oec_home', device: 'eth0', up: false };
    const guest = { interface: 'guest', device: 'br-guest', up: true };
    const logical = { interface: 'mesh', device: 'my-tunnel', proto: 'none', up: true };
    const pools = [{interface: 'lan'}, {interface: 'guest', ignore: '1'}];
    const zones = [{name:'lan',network:['lan','guest','mesh']}];
    const hardware = {docker0:{bridge:true, ipaddrs:[{address:'172.17.0.1'}]}, 'br-guest':{bridge:true},
        'br-123456789abc':{bridge:true,ports:['veth0']}, veth0:{master:'br-123456789abc'}, 'my-tunnel':{}, 'mesh1':{}, eth0:{}, lo:{}};
    const inventory = {eth0:{port:'ethernet'}, 'my-tunnel':{tunnel:true}, 'mesh1':{tunnel:true,state:'unknown'}};
    const render = (net, mode, hw = hardware, meta = inventory) => topology(net, hw, meta, zones, pools, true, mode);
    const data = render([home, guest, logical, lan, wan, wan6, {interface:'loopback',device:'lo'}], 'router');
    const keys = group => group.map(x => x.key).sort();
    assert.deepEqual(data.groups.wan.map(x=>x.key), ['net:wan','net:wan6','net:oec_home']);
    assert.deepEqual(keys(data.groups.lan), ['net:guest','net:lan']);
    assert.deepEqual(keys(data.groups.other), ['dev:br-123456789abc','dev:docker0','dev:mesh1','net:mesh']);
    const glyphs = {};
    for (const [group, entries] of Object.entries(data.groups)) for (const row of entries) {
        const device = row.iface.l3_device || row.iface.device;
        glyphs[row.key] = interfaceGlyph(row.iface, group, true, hardware[device], inventory[device]);
    }
    assert.deepEqual(glyphs, {'net:wan':'usb-symbol', 'net:wan6':'6-circle', 'net:oec_home':'ethernet',
        'net:lan':'ethernet', 'net:guest':'ethernet', 'net:mesh':'bezier2', 'dev:mesh1':'bezier2',
        'dev:docker0':'box-seam', 'dev:br-123456789abc':'box-seam'});
    assert.equal(interfaceGlyph({interface:'wan'}, 'wan', false), 'globe2');
    assert.equal(interfaceGlyph({interface:'wan'}, 'wan', false, {wireless:true}), 'wifi');
    assert.equal(interfaceGlyph({interface:'uplink'}, 'wan', false, {}, {port:'usb'}), 'usb-symbol');
    assert.equal(data.groups.wan[2].state, '未启用');
    assert.deepEqual(data.gateways,[gw,v6]);
    assert.deepEqual(data.dns,[gw,'2001:db8::53']);
    assert.equal(render([{ ...wan, uptime: 50 }, wan6], 'router').uplinkKey, data.uplinkKey);
    assert.notEqual(render([wan], 'router').uplinkKey, render([wan6], 'router').uplinkKey);
    assert.ok(render([wan6], 'router').uplinkKey, 'IPv6 alone has a usable egress');
    for (const replacement of [
        { l3_device: 'eth1' }, { route: [route('0.0.0.0', '10.0.0.1', 10)] },
        { 'ipv4-address': [{ address: '10.0.0.2' }] }
    ]) assert.notEqual(render([{ ...wan, ...replacement }, wan6], 'router').uplinkKey, data.uplinkKey);
    assert.notEqual(render([wan, wan6], 'router', {}, {usb0:{ifindex:42}}).uplinkKey, data.uplinkKey);
    assert.equal(render([lan], 'router').uplinkKey, null);
    assert.deepEqual(addresses(data.groups.other.find(x=>x.key==='dev:docker0').iface, 'ipv4'), ['172.17.0.1']);
    assert.match(dhcpStatus(data.groups.lan,pools,'router'), /lan 已启用/);
    assert.match(dhcpStatus(data.groups.lan,pools,'router'), /guest 已关闭/);
    const disabled = [wan, wan6, lan].map(iface => ({ ...iface, up: false }));
    for (const mode of ['dhcp', 'static']) {
        const dns = mode === 'static' ? ['10.0.0.53', '10.0.0.54'] : ['10.0.0.53'];
        const uplink = { ...home, up: true, proto: mode, route: [route('0.0.0.0','10.0.0.1',0)], 'dns-server': dns };
        const bypass = render([...disabled, uplink], mode, {}, {});
        assert.deepEqual(bypass.gateways, ['10.0.0.1']);
        assert.deepEqual(bypass.dns, dns);
        assert.equal(bypass.upstream, uplink);
        assert.notEqual(bypass.uplinkKey, data.uplinkKey);
        assert.equal(bypass.management, uplink);
        assert.equal(bypass.groups.wan[0].iface, uplink);
        assert.deepEqual(bypass.groups.wan.map(row => row.state), ['在线', '未启用', '未启用']);
        assert.equal(dhcpStatus(bypass.groups.lan, pools, mode), '已关闭');
        assert.deepEqual(bypass.groups.other, []);
    }
    assert.deepEqual(render([], '', null, null).groups, {wan:[],lan:[],other:[]});
}

async function verifyCarrier() {
    const source = fs.readFileSync(path.join(root, 'www/luci-static/resources/apioai/interfaces.js'), 'utf8');
    let now = 0;
    const pending = [];
    const rpc = { declare: ({method}) => method === 'carrier'
        ? () => new Promise((resolve, reject) => pending.push({resolve, reject})) : null };
    const { carrierStatus, carrierName } = new Function('rpc', 'Date', source.slice(0, source.lastIndexOf('return baseclass.extend')) +
        '\nreturn { carrierStatus, carrierName };')(rpc, { now: () => now });
    for (const [organization, expected] of [
        ['China Mobile Communications Group', '中国移动'], ['CHINANET Guangdong province network', '中国电信'],
        ['China United Network Communications', '中国联通'], ['China Broadnet', '中国广电'], ['Example Transit', 'Example Transit'],
        ['移动', '中国移动'], ['联通', '中国联通'], ['电信', '中国电信'], ['广电', '中国广电']
    ]) assert.equal(carrierName({ organization }), expected);
    assert.equal(carrierName({ asn: 64512 }), 'AS64512');
    const value = { dataset: {} }, update = carrierStatus(value);
    update(null);
    assert.equal(value.textContent, '无上联');
    assert.equal(pending.length, 0);
    const phone = update('usb', 12);
    assert.equal(value.textContent, '检测中…');
    update('usb', 19);
    assert.equal(pending.length, 1);
    const wired = update('wired', 11);
    pending[1].resolve({organization: 'CHINANET', asn: 4134});
    await wired;
    pending[0].resolve({organization: 'Earlier carrier'});
    await phone;
    assert.equal(value.textContent, '中国电信');
    assert.equal(value.dataset.carrier, 'telecom');
    assert.match(value.title, /AS4134/);
    now += 15 * 60_000 - 1;
    update('wired', 400);
    assert.equal(pending.length, 2);
    now++;
    const expired = update('wired', 401);
    pending[2].reject(new Error('offline'));
    await expired;
    assert.equal(value.textContent, '暂未识别');
    assert.equal(value.dataset.carrier, undefined);
    now += 2 * 60_000 - 1;
    update('wired', 500);
    assert.equal(pending.length, 3);
    now++;
    const retry = update('wired', 501);
    pending[3].resolve({asn: 64513});
    await retry;
    assert.equal(value.textContent, 'AS64513');
    assert.equal(value.dataset.carrier, 'other');
    const reconnected = update('wired', 2);
    assert.equal(pending.length, 5);
    update(null);
    pending[4].resolve({organization: 'Previous link'});
    await reconnected;
    assert.equal(value.textContent, '无上联');
}

async function loadDashboard(hasMode, hasCPU) {
    const calls = [];
    const rpc = {
        list: async () => ({ luci: hasCPU ? { getCPUUsage: {} } : {} }),
        declare: ({ object, method }) => async () => { calls.push(object + '.' + method); return {}; }
    };
    const view = new Function('view', 'rpc', 'details', 'document', 'uci', 'L', 'emmc', 'accelerators', 'interfaces', dashboard)(
        { extend: value => value }, rpc, { devices: async () => ({}) }, { querySelector: () => hasMode },
        { load: async () => {} }, { resolveDefault: (promise, otherwise) => Promise.resolve(promise).catch(() => otherwise) },
        { load: async () => [] }, { load: async () => ({ units: {} }) }, { devices: async () => ({}) }
    );
    const data = await view.load();
    assert.deepEqual(data.slice(-2), [hasMode, hasCPU]);
    assert.equal(calls.includes('oecwrt.mode.read'), hasMode);
    assert.equal(calls.includes('luci.getCPUUsage'), hasCPU);
    assert.ok(calls.includes('network.interface.dump'));
}

function verifyAppearances() {
    const staticDir = path.join(root, 'www/luci-static');
    const source = fs.readFileSync(path.join(staticDir, 'apioai-wrt-ui/appearance.js'), 'utf8');
    const saved = new Map([['apioai-wrt-ui.appearance', JSON.stringify({mode:'dark', color:'#125578', solid:true})]]);
    for (const [design, label, color, mode] of [
        ['apioai-wrt-ui', '梦幻', '#125578', 'dark'],
        ['apioai-liquid-glass', 'Liquid Glass', '#557B79', 'light'],
        ['apioai-glassmorphism', 'Glassmorphism', '#E4B863', 'dark'],
        ['apioai-neumorphism', 'Neumorphism', '#6D5DFC', 'light']
    ]) {
        const html = {dataset:{}, style:{setProperty(){},removeProperty(){}}, toggleAttribute(){}};
        const win = { dispatchEvent(){} };
        new Function('document','window','localStorage','matchMedia',source)(
            { currentScript:{dataset:{design,landscape:design === 'apioai-liquid-glass' ? '1' : '0'}}, documentElement:html }, win,
            {getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)}, ()=>({matches:false,addEventListener(){}}));
        assert.equal(win.apioaiAppearance.name, label);
        assert.equal(html.dataset.theme, mode);
        assert.equal(win.apioaiAppearance.get().color, color);
        const textured = ['apioai-liquid-glass', 'apioai-glassmorphism'].includes(design);
        assert.equal(html.dataset.backdrop, design === 'apioai-liquid-glass' ? 'alpine' : textured ? 'optical' : undefined);
        if (design === 'apioai-liquid-glass') assert.equal(win.apioaiAppearance.get().transparency, 96);
        const oldSize = saved.size;
        win.apioaiAppearance.set('light', false, '#AA7733', 'gradient');
        assert.equal(html.dataset.backdrop, textured ? 'gradient' : undefined);
        assert.equal(JSON.parse(saved.get(design + '.appearance')).backdrop, undefined, 'New gallery selections belong to the router');
        assert.equal(win.apioaiAppearance.hasGallery, design !== 'apioai-neumorphism');
        win.apioaiAppearance.set('light', false, undefined, undefined, 78);
        win.apioaiAppearance.set('dark', true);
        assert.equal(win.apioaiAppearance.get().transparency, 78);
        assert.equal(JSON.parse(saved.get(design + '.appearance')).transparency, 78);
        win.apioaiAppearance.set('light', false, undefined, 'custom', 120);
        assert.equal(win.apioaiAppearance.get().transparency, 100);
        assert.equal(win.apioaiAppearance.get().backdrop, 'gradient', 'Only a saved image can be selected');
        assert.equal(saved.size, oldSize + (design === 'apioai-wrt-ui' ? 0 : 1));
        win.apioaiAppearance.setFont('pingfang');
        assert.equal(JSON.parse(saved.get(design + '.appearance')).font, 'pingfang');
        const style = design === 'apioai-wrt-ui' ? 'dream' : design.slice(7);
        const sheet = style === 'neumorphism' ? path.join(staticDir, 'apioai-wrt-ui/neumorphism.css') :
            path.join(root, '..', 'styles', style, 'theme.css');
        assert.ok(fs.existsSync(sheet), style + ' stylesheet');
    }
}

(async () => {
    let writes = 0, value = '';
    const field = { get textContent() { return value; }, set textContent(text) { value = text; writes++; } };
    updates.poll(() => updates.set(field, 'textContent', 'online'), 3);
    visibility.hidden = true; tick(); assert.equal(writes, 0);
    visibility.hidden = false; tick(); tick(); assert.equal(writes, 1);
    const page = new AbortController();
    updates.poll(() => updates.set(field, 'textContent', 'late'), 3, page.signal);
    const queued = tick;
    page.abort();
    assert.equal(tick, null);
    queued();
    updates.poll(() => {}, 3, page.signal);
    assert.equal(tick, null, 'A slow status include cannot start a poll after leaving the page');
    assert.equal(writes, 1);
    verifyAppearances();
    verifyPorts();
    verifyInterfaceGroups();
    await verifyNavigationPaint();
    await verifyCarrier();
    await verifyTraffic();
    const accel = fs.readFileSync(path.join(root, 'www/luci-static/resources/apioai/accelerators.js'), 'utf8');
    const reading = new Function('rpc', accel.slice(0, accel.indexOf('return baseclass.extend')) + '\nreturn reading;')({ declare() {} });
    assert.equal(reading({ percent: 0 }).text, '0%');
    assert.equal(reading({ percent: 0.03 }).text, '<0.1%');
    assert.equal(reading({ events: 2 }, { events: 1 }).text, '有活动');
    assert.equal(reading({ events: 2 }, { events: 2 }).text, '未见活动');
    assert.equal(reading({ events: 0 }, { events: 2 }).text, '采样中');
    assert.equal(reading({}, {}), null);
    const status = fs.readFileSync(path.join(root, 'www/luci-static/resources/apioai/emmc.js'), 'utf8');
    const { wear, supported } = new Function('rpc', status.slice(0, status.indexOf('function row')) + '\nreturn {wear, supported};')({ declare() {} });
    assert.deepEqual(['0x00','0x01','0x03','0x0A','0x0b','0xff',''].map(wear), [
        null, { start: 0, end: 10, text: '0–10%' }, { start: 20, end: 30, text: '20–30%' },
        { start: 90, end: 100, text: '90–100%' }, { start: 100, end: 100, text: '超过额定寿命' }, null, null
    ]);
    assert.deepEqual(supported({ devices: [{ a:'0x00', b:'0xff', pre_eol:'0x01' }], disks:[{ hours:1200 }] }), []);
    const emmc = { a:'0x03' }, fresh = {measure:'used',percent:0}, used = {measure:'used',percent:112}, ata = {measure:'remaining',percent:85};
    assert.deepEqual(supported({devices:[emmc], disks:[fresh,used,ata,{measure:'remaining',percent:150}]}), [emmc,fresh,used,ata]);
    for (const hasMode of [false, true]) {
        for (const hasCPU of [false, true]) await loadDashboard(hasMode, hasCPU);
    }
    const templates = path.join(root, 'usr/share/ucode/luci/template/themes/apioai-wrt-ui');
    const head = fs.readFileSync(path.join(templates, 'head.ut'), 'utf8');
    assert.doesNotMatch(head, /argon/i);
    const icons = fs.readFileSync(path.join(root, 'www/luci-static/apioai-wrt-ui/icons.css'));
    const iconRevision = createHash('sha256').update(icons).digest('hex').slice(0, 12);
    assert.ok(head.includes('icons.css?v=' + iconRevision + '"'), 'New glyph mappings must invalidate browser caches');
    for (const template of ['head', 'header', 'sysauth'])
        assert.match(fs.readFileSync(path.join(templates, template + '.ut'), 'utf8'), /APIOAI-square\.png/);
    console.log('Verified live bandwidth, history, USB switching, optional RPCs, standalone styles and logo entry points.');
})().catch(error => { console.error(error); process.exitCode = 1; });
