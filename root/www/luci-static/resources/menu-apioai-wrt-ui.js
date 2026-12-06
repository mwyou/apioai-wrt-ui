'use strict';
'require baseclass';
const positionKey = 'apioai-wrt-ui.navigation';

function bindNavigation(nav) {
    const index = nav.querySelector('.ag-nav-index');
    const scroll = nav.querySelector('.ag-nav-scroll');
    index.addEventListener('click', event => {
        const jump = event.target.closest('a');
        const head = jump && document.getElementById(jump.hash.slice(1));
        if (!head) return;
        event.preventDefault();
        index.querySelector('[aria-current]')?.removeAttribute('aria-current');
        jump.setAttribute('aria-current', 'location');
        scroll.scrollTop += head.getBoundingClientRect().top - scroll.getBoundingClientRect().top;
        head.focus({ preventScroll: true });
    });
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
        const span = Array.from(header.cells).reduce((total, cell) => total + cell.colSpan, 0) || 1;
        if (el.colSpan !== span) el.colSpan = span;
    }
    function added(node) {
        if (node.nodeType !== 1) return;
        const targets = 'h1,h2,tr.placeholder > td:only-child';
        if (node.matches(targets)) checkElement(node);
        if (node.firstElementChild) node.querySelectorAll(targets).forEach(checkElement);
    }
    added(view);
    // LuCI JS views mount after the shell, while legacy CBI headings are server-rendered.
    const observer = new MutationObserver(records => {
        for (const record of records) {
            const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
            const heading = target?.closest('h1,h2');
            if (heading) checkHeading(heading);
            record.addedNodes.forEach(added);
        }
    });
    observer.observe(view, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
}

function showPageTabs(bar) {
    function revealSelected() {
        const selected = bar.querySelector('[aria-current="page"], [aria-pressed="true"]');
        if (!selected || bar.scrollWidth <= bar.clientWidth) return;
        const button = selected.getBoundingClientRect(), rail = bar.getBoundingClientRect();
        if (button.left < rail.left) bar.scrollLeft += button.left - rail.left;
        else if (button.right > rail.right) bar.scrollLeft += button.right - rail.right;
    }
    const size = new ResizeObserver(revealSelected);
    size.observe(bar);
    if (bar.childElementCount) {
        bar.hidden = false;
        revealSelected();
        return () => size.disconnect();
    }
    const view = document.querySelector('.ag-view');
    const hasLinks = ':has(> li[data-tab] > a)';
    const pageMenus = [
        ':scope > .cbi-tabmenu', ':scope > .cbi-map > .cbi-tabmenu',
        '#view > .cbi-tabmenu', '#view > div:not(.cbi-section, [data-tab]) > .cbi-tabmenu'
    ].map(path => path + hasLinks).join(',');
    const pageMaps = ':scope > .cbi-map, :scope > form > .cbi-map, #view > .cbi-map, #view > form > .cbi-map';
    function findMenu() {
        const direct = view.querySelector(pageMenus);
        if (direct) return direct;
        // In single-section forms such as System, the section tabs control the whole page.
        const maps = view.querySelectorAll(pageMaps);
        if (maps.length !== 1) return null;
        const sections = maps[0].querySelectorAll(':scope > .cbi-section');
        if (sections.length !== 1) return null;
        const groups = sections[0].querySelectorAll(':scope > .cbi-tabmenu' + hasLinks);
        return groups.length === 1 ? groups[0] : null;
    }
    let menu;
    const buttons = new Map();
    // LuCI's switchTab() finds the tab panes beside the original menu.
    // Keep that relationship intact and delegate header buttons to the bound links.
    function update() {
        const links = Array.from(menu.querySelectorAll(':scope > li[data-tab] > a'));
        for (const [link, button] of buttons) {
            if (!links.includes(link)) { button.remove(); buttons.delete(link); }
        }
        for (const [index, link] of links.entries()) {
            const item = link.parentElement;
            let button = buttons.get(link);
            if (!button) {
                button = E('button', { type: 'button', class: 'ag-page-tab', click: () => link.click() });
                buttons.set(link, button);
            }
            if (bar.children[index] !== button) bar.insertBefore(button, bar.children[index] || null);
            const text = link.textContent.trim(), hidden = item.hidden || item.dataset.tabDisabled === 'true';
            const pressed = String(item.classList.contains('cbi-tab'));
            if (button.textContent !== text) button.textContent = text;
            if (button.hidden !== hidden) button.hidden = hidden;
            if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed);
            if (button.dataset.errors !== item.dataset.errors) {
                if (item.dataset.errors == null) delete button.dataset.errors;
                else button.dataset.errors = item.dataset.errors;
            }
        }
        bar.hidden = !links.length;
        menu.classList.toggle('ag-heading-source', !bar.hidden);
        revealSelected();
    }
    const state = new MutationObserver(update);
    function locate() {
        const next = findMenu();
        if (next === menu) return;
        state.disconnect();
        menu?.classList.remove('ag-heading-source');
        buttons.clear();
        bar.replaceChildren();
        bar.hidden = true;
        menu = next;
        if (!menu) return;
        update();
        state.observe(menu, { subtree: true, childList: true, characterData: true, attributes: true,
            attributeFilter: ['class', 'hidden', 'data-errors', 'data-tab-disabled'] });
    }
    // Polling updates form values and status tables. Only structural changes can replace the page tabs.
    const structure = '.cbi-map, .cbi-section, .cbi-tabmenu, li[data-tab] > a';
    const containsStructure = node => node.nodeType === 1 && (node.matches(structure) || node.querySelector(structure));
    const tree = new MutationObserver(records => {
        if (records.some(record => [...record.addedNodes, ...record.removedNodes].some(containsStructure))) locate();
    });
    tree.observe(view, { subtree: true, childList: true });
    locate();
    return () => { tree.disconnect(); state.disconnect(); size.disconnect(); };
}

return baseclass.extend({
    __init__() {
        const embedded = window.frameElement?.classList.contains('ag-native-document');
        if (embedded) {
            document.querySelector('.ag-sidebar').inert = true;
            document.querySelector('.ag-heading').inert = true;
            document.querySelector('.ag-skip').hidden = true;
        } else {
            document.getElementById('ag-toggle-look').addEventListener('click', () => {
                const theme = document.documentElement.dataset.theme;
                window.apioaiAppearance.set(theme === 'dark' ? 'light' : 'dark', window.apioaiAppearance.get().solid);
            });
            bindNavigation(document.getElementById('ag-nav'));
        }
        const tabs = document.getElementById('ag-tabs');
        function bindPage() {
            const overview = document.body.classList.contains('ag-overview');
            const stopContent = !overview && syncPageContent();
            const stopTabs = (!overview || tabs.childElementCount) && showPageTabs(tabs);
            return () => { if (stopContent) stopContent(); if (stopTabs) stopTabs(); };
        }
        const unbind = bindPage();
        if (document.body.dataset.agView && !embedded && window.fetch && window.AbortController)
            apioaiLoad('1.8.2', () => L.require('apioai.navigation')).then(
                navigation => navigation.start(bindPage, unbind),
                () => {} // The server-rendered links work if the optional module cannot load.
            );
    }
});
