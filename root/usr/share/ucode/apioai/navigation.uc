const labels = {
    'admin/status/overview': '状态总览', 'admin/network/network': '网络接口',
    'admin/network/oecmode': '工作模式', 'admin/system/apioai': '主题设置'
};
const icons = { status: 'grid-1x2', network: 'diagram-3', system: 'cpu', services: 'grid' };

// These views keep their UI in #view and use LuCI's page polling, or none.
// A template with its own scripts must run with a fresh document.
const views = [
    'status/routes', 'status/routesj', 'status/nftables', 'status/processes', 'status/syslog', 'status/dmesg',
    'system/startup', 'system/crontab', 'system/system', 'system/password', 'system/dropbear',
    'system/repokeys', 'system/uhttpd', 'system/mounts', 'system/leds',
    'network/interfaces', 'network/routes', 'network/oecmode', 'network/dns', 'network/dhcp',
    'firewall/zones', 'firewall/forwards', 'firewall/rules', 'firewall/snats', 'firewall/ipsets',
    'dockerman/overview', 'dockerman/events', 'dockerman/networks', 'dockerman/volumes', 'dockerman/compose',
    'cloudflared/config', 'ttyd/config', 'upnp/upnp', 'filebrowser', 'samba4', 'wolultra'
];

export function page_view(action) {
    if (action?.type == 'template' && index(['apioai/overview', 'apioai/appearance'], action.path) >= 0) return action.path;
    if (action?.type == 'view' && index(views, action.path) >= 0) return action.path;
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

export function navigation(tree, segments, translate) {
    let current = join('/', segments), groups = [], tabs = [];
    function can_switch(node, depth) {
        if (!node?.satisfied || depth > 6) return false;
        let action = node.action;
        if (page_view(action)) return true;
        if (action?.type == 'alias') {
            let target = tree;
            for (let part in split(action.path, '/')) target = target?.children?.[part];
            return can_switch(target, depth + 1);
        }
        if (action?.type == 'firstchild') {
            for (let child in entries(node, '', '', translate))
                if (!child.node.firstchild_ineligible) return can_switch(child.node, depth + 1);
        }
        return false;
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
        group.partial = group.linked && can_switch(group.node, 0);
        for (let item in group.items) item.partial = can_switch(item.node, 0);
        if (!length(group.items)) group.partial = can_switch(group.node, 0);
    }
    for (let tab in tabs) tab.partial = can_switch(tab.node, 0);
    return { groups, tabs };
};
