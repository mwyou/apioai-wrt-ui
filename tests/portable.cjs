'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '../root');
const dashboard = fs.readFileSync(path.join(root, 'www/luci-static/resources/view/apioai/overview.js'), 'utf8');

async function verifyTraffic() {
    const source = fs.readFileSync(path.join(root, 'www/luci-static/resources/apioai/traffic.js'), 'utf8');
    const { liveSeries, windowRates } = new Function('rpc', source.slice(0, source.indexOf('return baseclass.extend')) +
        '\nreturn { liveSeries, windowRates };')({ declare() {} });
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
    const pending = [];
    function element(tag, attrs = {}, children = []) {
        const e = { tag, children, dataset: { hours: attrs['data-hours'] }, ...attrs,
            append(child) { this.children.push(child); },
            addEventListener(type, handler) { this[type] = handler; },
            setAttribute(key, value) { this[key] = value; } };
        return e;
    }
    const theme = new Function('baseclass', 'rpc', 'L', 'E', 'performance', 'ResizeObserver', 'window', source)(
        { extend: x => x }, { declare: () => (mode, dev) => new Promise(resolve => pending.push({mode, dev, resolve})) },
        { resolveDefault: p => p }, element, { now: () => now * 1000 }, class { observe() {} }, { addEventListener() {} });
    const card = theme.chart(), [head, rates, , note] = card.node.children;
    const buttons = head.children[1].children;
    const values = () => rates.children.map(box => box.children[1].textContent);
    const select = (name, up = true) => card.select({ interface: 'tether', device: 'fallback', l3_device: name, up },
        { uptime: 100 + now, unixtime: epoch + now });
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
    card.data('112 10 tether 4000000 2000000\n112 10 wan 100 100');
    for (const button of buttons.slice(1)) {
        button.click();
        assert.equal(button['aria-pressed'], 'true');
        assert.deepEqual(values(), ['4.00', '2.00']);
    }
    select('enx1', false);
    buttons[0].click();
    assert.deepEqual(values(), ['—', '—']);
    assert.match(note.textContent, /未连接/);
}

async function loadDashboard(hasMode, hasCPU) {
    const calls = [];
    const rpc = {
        list: async () => ({ luci: hasCPU ? { getCPUUsage: {} } : {} }),
        declare: ({ object, method }) => async () => { calls.push(object + '.' + method); return {}; }
    };
    const menu = { children: { admin: { children: { network: { children: hasMode ? { oecmode: { satisfied: true } } : {} } } } } };
    const view = new Function('view', 'rpc', 'fs', 'ui', 'uci', 'L', 'emmc', 'accelerators', dashboard)(
        { extend: value => value }, rpc, { read: async () => '' }, { menu: { load: async () => menu } },
        { load: async () => {} }, { resolveDefault: (promise, otherwise) => Promise.resolve(promise).catch(() => otherwise) },
        { load: async () => [] }, { load: async () => ({ units: {} }) }
    );
    const data = await view.load();
    assert.deepEqual(data.slice(-2), [hasMode, hasCPU]);
    assert.equal(calls.includes('oecwrt.mode.read'), hasMode);
    assert.equal(calls.includes('luci.getCPUUsage'), hasCPU);
    assert.ok(calls.includes('network.interface.dump'));
}

(async () => {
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
    for (const template of ['head', 'header', 'sysauth'])
        assert.match(fs.readFileSync(path.join(templates, template + '.ut'), 'utf8'), /APIOAI-square\.png/);
    console.log('Verified live bandwidth, history, USB switching, optional RPCs, standalone styles and logo entry points.');
})().catch(error => { console.error(error); process.exitCode = 1; });
