'use strict';
'require baseclass';
'require fs';
'require dom';
'require network';
'require poll';
'require rpc';
'require ui';

const emmcHealth = rpc.declare({ object: 'apioai.emmc', method: 'health', expect: { devices: [] } });

function wear(raw) {
    const value = /^0x[0-9a-f]{2}$/i.test(raw) ? Number(raw) : 0;
    if (value === 11) return '已超过额定寿命';
    if (value < 1 || value > 10) return '未报告';
    return ((value - 1) * 10) + '–' + (value * 10) + '%';
}

function emmcRow(chip) {
    const status = { '0x01': '备用块正常', '0x02': '备用块预警', '0x03': '备用块紧急' }[chip.pre_eol] || '备用块状态未报告';
    return E('div', { class: 'ag-emmc' }, [
        E('div', {}, [E('strong', {}, ['eMMC · ' + (chip.name || chip.device)]), E('span', {}, [status])]),
        E('p', {}, ['估计已用寿命　A ' + wear(chip.a) + ' · B ' + wear(chip.b)])
    ]);
}

const titles = {
    '10_system': '设备与固件', '20_memory': '内存明细', '25_storage': '存储空间',
    '29_ports': '物理端口', '30_network': '上游网络与连接', '40_dhcp': 'DHCP 租约', '80_upnp': 'UPnP 端口映射'
};

function trimSystemSummary(content) {
    if (!content.querySelectorAll) return;
    const summary = new Set(['Hostname', 'Kernel Version', 'Uptime'].map(label => _(label)));
    if (document.querySelector('.ag-resource-list [aria-label="CPU 使用率"]')) {
        summary.add(_('CPU usage (%)'));
        summary.add(_('CPU Usage (%)'));
    }
    for (const row of content.querySelectorAll('tr')) {
        if (summary.has(row.cells[0]?.textContent.trim())) row.remove();
    }
}

function renderStatusBody(name, body, content) {
    const previous = body.querySelector('.ag-status-strip');
    const scrollLeft = previous?.scrollLeft || 0;
    const hadFocus = previous && previous === document.activeElement;
    const scrollTop = body.scrollTop;
    // LuCI modules may return DOM fragments, arrays or text.
    dom.content(body, content);
    if (name === '80_upnp') {
        body.scrollTop = scrollTop;
        return;
    }
    if (name !== '29_ports' && name !== '30_network') return;
    const strip = body.querySelector(name === '29_ports' ? ':scope > :has(> .ifacebox)' : '.network-status-table');
    if (!strip) return;
    strip.classList.add('ag-status-strip');
    strip.style.removeProperty('grid-template-columns');
    strip.style.removeProperty('margin-bottom');
    strip.tabIndex = 0;
    strip.setAttribute('role', 'region');
    strip.setAttribute('aria-label', name === '29_ports' ? '物理端口列表' : '上游接口列表');
    strip.scrollLeft = scrollLeft;
    if (hadFocus) strip.focus({ preventScroll: true });
}

async function mount(grid) {
    // Some status includes call the legacy global even when only the UI module exports it.
    if (typeof L.itemlist !== 'function') L.itemlist = ui.itemlist.bind(ui);
    const entries = await fs.list('/www' + L.resource('view/status/include'));
    const names = entries.filter(e => e.type === 'file' && /^[\w-]+\.js$/.test(e.name))
        .map(e => e.name.slice(0, -3)).sort();
    const paired = ['10_system', '25_storage', '20_memory', '29_ports', '30_network', '80_upnp'];
    const ordered = paired.filter(name => names.includes(name)).concat(names.filter(name => !paired.includes(name)));
    const chips = names.includes('25_storage') ? await L.resolveDefault(emmcHealth(), []) : [];
    const widgets = await Promise.all(ordered.map(async name => {
        const section = E('section', { class: 'ag-panel ag-glass ag-status-panel', 'data-module': name, hidden: true });
        grid.append(section);
        try {
            const widget = await L.require('view.status.include.' + name);
            const body = E('div', { class: 'ag-status-body' });
            const title = titles[name] || widget.title || name.replace(/^\d+_/, '');
            if (name === '80_upnp') {
                body.tabIndex = 0;
                body.setAttribute('role', 'region');
                body.setAttribute('aria-label', title);
            }
            section.append(E('div', { class: 'ag-card-head' }, [E('h2', {}, [title])]), body);
            if (name === '25_storage') section.append(...chips.map(emmcRow));
            return { name, widget, body, section };
        } catch (_) { return null; }
    }));
    async function update({ name, widget, body, section }) {
        try {
            const data = widget.load ? await widget.load() : null;
            const content = widget.render ? await widget.render(data) : widget.content;
            if (content == null) { section.hidden = true; return; }
            if (name === '10_system') trimSystemSummary(content);
            section.hidden = false;
            renderStatusBody(name, body, content);
            if (widget.oneshot) { widget.oneshot(data); widget.oneshot = null; }
        } catch (_) {
            if (!section.hidden) body.replaceChildren(E('p', { class: 'ag-note' }, ['暂时无法读取数据']));
        }
    }
    let pending;
    function refresh() {
        if (!pending) pending = network.flushCache().then(() => Promise.all(widgets.filter(Boolean).map(update)))
            .finally(() => { pending = null; });
        return pending;
    }
    poll.add(refresh, 30);
    await refresh();
}
return baseclass.extend({
    render() {
        const grid = E('div', { class: 'ag-detail-grid' });
        mount(grid).catch(() => grid.append(E('p', { class: 'ag-note' }, ['暂时无法读取详细状态'])));
        return grid;
    }
});
