'use strict';
'require baseclass';
'require fs';
'require dom';
'require network';
'require poll';
'require ui';

const titles = {
    '10_system': '设备与固件', '20_memory': '内存明细', '25_storage': '存储分区',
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

async function mount(grid) {
    // Some status includes call the legacy global even when only the UI module exports it.
    if (typeof L.itemlist !== 'function') L.itemlist = ui.itemlist.bind(ui);
    const entries = await fs.list('/www' + L.resource('view/status/include'));
    const names = entries.filter(e => e.type === 'file' && /^[\w-]+\.js$/.test(e.name))
        .map(e => e.name.slice(0, -3)).sort();
    const widgets = await Promise.all(names.map(async name => {
        const section = E('section', { class: 'ag-panel ag-glass ag-status-panel', 'data-module': name, hidden: true });
        grid.append(section);
        try {
            const widget = await L.require('view.status.include.' + name);
            const body = E('div', { class: 'ag-status-body' });
            const title = titles[name] || widget.title || name.replace(/^\d+_/, '');
            section.append(E('div', { class: 'ag-card-head' }, [E('h2', {}, [title])]), body);
            return { name, widget, body, section };
        } catch (_) { return null; }
    }));
    async function update({ name, widget, body, section }) {
        try {
            const data = widget.load ? await widget.load() : null;
            const content = widget.render ? await widget.render(data) : widget.content;
            if (content == null) { section.hidden = true; return; }
            if (name === '10_system') trimSystemSummary(content);
            // LuCI modules may return DOM fragments, arrays or text.
            dom.content(body, content);
            section.hidden = false;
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
