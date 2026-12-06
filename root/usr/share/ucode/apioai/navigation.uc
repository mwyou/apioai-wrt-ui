const labels = {
    'admin/status/overview': '状态总览', 'admin/network/network': '网络接口',
    'admin/network/oecmode': '工作模式', 'admin/system/apioai': '主题设置'
};
const icons = { status: 'grid-1x2', network: 'diagram-3', system: 'cpu', services: 'grid' };

// These views keep their UI in #view and use LuCI's page polling, or none.
// Other views and CBI templates own their document, listeners and timers.
const views = [
    'status/routes', 'status/routesj', 'status/nftables', 'status/processes', 'status/syslog', 'status/dmesg',
    'system/startup', 'system/crontab', 'system/system', 'system/password', 'system/dropbear',
    'system/repokeys', 'system/uhttpd', 'system/mounts', 'system/leds', 'system/reboot', 'system/flash',
    'network/interfaces', 'network/routes', 'network/oecmode', 'network/dns', 'network/dhcp', 'network/diagnostics',
    'firewall/zones', 'firewall/forwards', 'firewall/rules', 'firewall/snats', 'firewall/ipsets',
    'dockerman/overview', 'dockerman/events', 'dockerman/networks', 'dockerman/volumes', 'dockerman/compose',
    'dockerman/configuration', 'cloudflared/config', 'cloudflared/tunnels', 'ttyd/config', 'upnp/upnp', 'filebrowser', 'samba4', 'wolultra'
];

export function page_view(action) {
    if (action?.type == 'template' && index(['apioai/overview', 'apioai/appearance'], action.path) >= 0) return action.path;
    if (action?.type == 'view' && index(views, action.path) >= 0) return action.path;
    if (action?.type == 'view' || action?.type == 'template') return 'document:' + action.path;
    if (action?.type == 'call' && action.module == 'luci.dispatcher' &&
        index(['invoke_form_action', 'invoke_cbi_action'], action.function) >= 0)
        return 'document:' + action.parameters[0];
    return null;
};

// Match LuCI's firstchild eligibility without modifying the dispatcher's tree.
function visible(node) {
    if (!node?.satisfied || !node.title) return false;
    if (node.action?.type != 'firstchild') return true;
    for (let name, child in node.children)
        if (!child.firstchild_ineligible && visible(child)) return true;
    return false;
}

function entries(parent, prefix, current, translate) {
    let list = [];
    for (let name, node in parent?.children) {
        if (!visible(node)) continue;
        let path = prefix ? prefix + '/' + name : name;
        push(list, { name, node, path, title: labels[path] || translate(node.title),
            current: path == current ? 'page' : index(current, path + '/') == 0 ? 'location' : null });
    }
    return sort(list, (a, b) => ((a.node.order ?? 1000) - (b.node.order ?? 1000)) ||
        (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

export function route_view(tree, node, depth) {
    if (!node?.satisfied || depth > 6) return null;
    let action = node.action;
    let view = page_view(action);
    if (view) return view;
    if (action?.type == 'alias') {
        let target = tree;
        for (let part in split(action.path, '/')) target = target?.children?.[part];
        return route_view(tree, target, depth + 1);
    }
    if (action?.type == 'firstchild') {
        for (let child in entries(node, '', '', x => x))
            if (!child.node.firstchild_ineligible) return route_view(tree, child.node, depth + 1);
    }
    return null;
};

export function navigation(tree, segments, translate) {
    let current = join('/', segments), groups = [], tabs = [];
    function can_switch(node) {
        let view = route_view(tree, node, 0);
        return view ? (index(view, 'document:') == 0 ? 'document' : 'view') : null;
    }
    function children(item) { return entries(item.node, item.path, current, translate); }
    function add(group, items) {
        group.items = items;
        group.id = 'ag-group-' + replace(group.path, /\//g, '-');
        group.icon = icons[group.name] || 'grid';
        group.linked = group.node.action && index(['firstchild', 'alias'], group.node.action.type) < 0;
        group.selected = group.path == current || length(filter(items, item => !!item.current)) > 0;
        push(groups, group);
    }
    for (let top in entries(tree, '', current, translate)) {
        if (top.name != 'admin') { add(top, children(top)); continue; }
        let sections = children(top), moved = [], services, pos = null;
        for (let group in sections) {
            let items = children(group);
            if (group.name == 'services') {
                services = group;
                services.items = items;
                pos = length(groups);
            }
            else if (index(['vpn', 'control', 'nas'], group.name) >= 0) {
                pos ??= length(groups);
                if (group.node.action && index(['firstchild', 'alias'], group.node.action.type) < 0)
                    push(moved, group);
                push(moved, ...items);
            }
            else {
                if (group.name == 'system') {
                    for (let item in items)
                        if (index(['ttyd', 'terminal'], item.name) >= 0) push(moved, item);
                    items = filter(items, item => index(['ttyd', 'terminal'], item.name) < 0);
                    if (!length(items) && group.node.action?.type == 'firstchild') continue;
                }
                add(group, items);
            }
        }
        if (services || length(moved)) {
            services ??= { node: {}, name: 'services', path: 'admin/services', title: translate('Services') };
            add(services, [...(services.items || []), ...moved]);
            let merged = pop(groups);
            splice(groups, pos ?? length(groups), 0, merged);
        }
    }
    let node = tree, prefix = '';
    for (let i = 0; i < length(segments); i++) {
        let name = segments[i];
        node = node?.children?.[name];
        if (!visible(node)) break;
        prefix = prefix ? prefix + '/' + name : name;
        if (i >= 2) push(tabs, ...entries(node, prefix, current, translate));
    }
    for (let group in groups) {
        group.partial = group.linked && can_switch(group.node);
        for (let item in group.items) item.partial = can_switch(item.node);
        if (!length(group.items)) group.partial = can_switch(group.node);
    }
    for (let tab in tabs) tab.partial = can_switch(tab.node);
    return { groups, tabs };
};
