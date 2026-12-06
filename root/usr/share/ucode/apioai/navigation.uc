const labels = {
    'admin/status/overview': '状态总览', 'admin/network/network': '网络接口',
    'admin/network/oecmode': '工作模式', 'admin/system/apioai': '主题设置'
};
const icons = { status: 'grid-1x2', network: 'diagram-3', system: 'cpu', services: 'grid' };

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
    return { groups, tabs };
};
