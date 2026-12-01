'use strict';
'require baseclass';
'require ui';

const labels = {
    'admin/status/overview': '状态总览',
    'admin/network/network': '网络接口',
    'admin/network/oecmode': '工作模式',
    'admin/system/apioai': '外观设置'
};
const icons = { status: 'grid-1x2', network: 'diagram-3', system: 'cpu', services: 'grid',
    nas: 'device-ssd', control: 'ethernet', vpn: 'hdd-network' };
const current = L.env.dispatchpath.join('/');
const positionKey = 'apioai-wrt-ui.navigation';

// LuCI filters and sorts authorized nodes, but replaces alias children with the
// target's children. Walk the original nodes to keep each menu path finite.
function children(node) {
    return node ? ui.menu.getChildren(node).map(item => node.children[item.name]) : [];
}
function label(node, path) {
    return labels[path.join('/')] || _(node.title);
}
function link(node, path, includeDescendants = false) {
    const target = path.join('/');
    const inside = current.startsWith(target + '/');
    const position = target === current ? 'page' : includeDescendants && inside ? 'location' : null;
    return E('a', { href: L.url(...path), 'aria-current': position }, [label(node, path)]);
}
function renderMenu(tree, nav) {
    const index = E('div', { class: 'ag-nav-index', role: 'group', 'aria-label': '跳到菜单分组' });
    const scroll = E('div', { class: 'ag-nav-scroll' });
    function group(node, path) {
        const items = children(node);
        if (!items.length) {
            scroll.append(E('div', { class: 'ag-nav-single' }, [link(node, path)]));
            return;
        }
        const id = 'ag-group-' + path.join('-');
        const title = label(node, path);
        const head = E('h2', { id, tabindex: '-1' }, [
            E('i', { class: 'ag-icon i-' + (icons[node.name] || 'grid'), 'aria-hidden': 'true' }),
            node.action && !['firstchild', 'alias'].includes(node.action.type) ? link(node, path) : title
        ]);
        const jump = E('a', { href: '#' + id }, [title]);
        jump.addEventListener('click', event => {
            event.preventDefault();
            scroll.scrollTop += head.getBoundingClientRect().top - scroll.getBoundingClientRect().top;
            head.focus({ preventScroll: true });
        });
        index.append(jump);
        scroll.append(E('section', { class: 'ag-nav-group', 'aria-labelledby': id }, [
            head, E('ul', {}, items.map(item =>
                E('li', {}, [link(item, [...path, item.name], true)])))
        ]));
    }
    for (const top of children(tree)) {
        if (top.name === 'admin') {
            for (const node of children(top)) group(node, ['admin', node.name]);
        } else group(top, [top.name]);
    }
    nav.replaceChildren(index, scroll);
    // Keep the same part of a long menu in view when following a link.
    try {
        const saved = JSON.parse(sessionStorage.getItem(positionKey));
        if (saved && saved.path === location.pathname) scroll.scrollTop = saved.top;
    } catch (_) {}
    const active = scroll.querySelector('[aria-current]');
    if (active) {
        const rect = active.getBoundingClientRect(), bounds = scroll.getBoundingClientRect();
        if (rect.top < bounds.top || rect.bottom > bounds.bottom)
            scroll.scrollTop += rect.top - bounds.top - scroll.clientHeight / 3;
    }
    scroll.addEventListener('click', event => {
        const anchor = event.target.closest('a[href]');
        if (anchor) {
            try { sessionStorage.setItem(positionKey, JSON.stringify({ path: anchor.pathname, top: scroll.scrollTop })); } catch (_) {}
        }
    });
}
function syncPageContent() {
    const view = document.querySelector('.ag-view');
    const normalize = text => text.trim().replace(/\s+/g, ' ');
    const title = normalize(document.querySelector('.ag-heading h1').textContent);
    function checkHeading(heading) {
        if (!heading.matches(':is(.ag-view, #view, .cbi-map, #view > div, .ag-view > div) > :is(h1, h2)')) return;
        if (heading.closest('article, section, .cbi-section, [data-tab-title]')) return;
        const duplicate = normalize(heading.textContent) === title &&
            !heading.querySelector('a[href], button, input, select');
        heading.classList.toggle('ag-repeat-title', duplicate);
    }
    function checkElement(el) {
        if (el.tagName !== 'TD') { checkHeading(el); return; }
        const table = el.closest('table.table');
        const header = table?.tHead?.rows[0] || table?.rows[0];
        if (!header || header === el.parentElement) return;
        el.colSpan = Array.from(header.cells).reduce((total, cell) => total + cell.colSpan, 0) || 1;
    }
    function added(node) {
        if (node.nodeType !== 1) return;
        const targets = 'h1,h2,tr.placeholder > td:only-child';
        if (node.matches(targets)) checkElement(node);
        if (node.firstElementChild) node.querySelectorAll(targets).forEach(checkElement);
    }
    added(view);
    // LuCI JS views mount after the shell, while legacy CBI headings are server-rendered.
    new MutationObserver(records => {
        for (const record of records) {
            const changed = record.target.parentElement?.closest('h1,h2');
            if (changed) checkHeading(changed);
            if (record.target.nodeType === 1 && record.target.matches('h1,h2')) checkHeading(record.target);
            record.addedNodes.forEach(added);
        }
    }).observe(view, { childList: true, subtree: true, characterData: true });
}
return baseclass.extend({
    __init__() {
        syncPageContent();
        document.getElementById('ag-toggle-look').addEventListener('click', () => {
            const theme = document.documentElement.dataset.theme;
            window.apioaiAppearance.set(theme === 'dark' ? 'light' : 'dark', window.apioaiAppearance.get().solid);
        });
        ui.menu.load().then(tree => {
            renderMenu(tree, document.getElementById('ag-nav'));
            const tabs = document.getElementById('ag-tabs');
            let node = tree;
            for (const [index, part] of L.env.dispatchpath.entries()) {
                node = children(node).find(item => item.name === part);
                if (!node) break;
                if (index < 2) continue;
                const path = L.env.dispatchpath.slice(0, index + 1);
                for (const item of children(node)) tabs.append(link(item, [...path, item.name]));
            }
            tabs.hidden = !tabs.childElementCount;
        });
    }
});
