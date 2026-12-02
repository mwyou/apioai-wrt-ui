'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '../root');
const dashboard = fs.readFileSync(path.join(root, 'www/luci-static/resources/view/apioai/overview.js'), 'utf8');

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
    console.log('Verified optional OEC and CPU RPCs, standalone styles and all three logo entry points.');
})().catch(error => { console.error(error); process.exitCode = 1; });
