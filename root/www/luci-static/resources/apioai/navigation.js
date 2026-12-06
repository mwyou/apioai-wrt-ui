'use strict';
'require baseclass';
'require dom';
'require poll';
'require uci';
'require ui';

function current(link, value) {
    if (value && link.getAttribute('aria-current') !== value) link.setAttribute('aria-current', value);
    else if (!value && link.hasAttribute('aria-current')) link.removeAttribute('aria-current');
}

function selectNavigation(path) {
    let group;
    for (const link of document.querySelectorAll('.ag-nav-scroll a[href]')) {
        const state = path === link.pathname ? 'page' : path.startsWith(link.pathname + '/') ? 'location' : null;
        current(link, state);
        if (state) group = link.closest('.ag-nav-group')?.getAttribute('aria-labelledby');
    }
    for (const link of document.querySelectorAll('.ag-nav-index a'))
        current(link, link.hash.slice(1) === group ? 'location' : null);
}

function syncTabs(items) {
    const bar = document.getElementById('ag-tabs');
    const old = new Map(Array.from(bar.querySelectorAll('a'), link => [link.getAttribute('href'), link]));
    for (const [index, item] of items.entries()) {
        const link = old.get(item.href) || E('a', { href: item.href });
        if (link.textContent !== item.title) link.textContent = item.title;
        link.toggleAttribute('data-ag-route', !!item.partial);
        current(link, item.current === 'page' ? 'page' : null);
        if (bar.children[index] !== link) bar.insertBefore(link, bar.children[index] || null);
    }
    while (bar.childElementCount > items.length) bar.lastElementChild.remove();
    bar.hidden = !items.length;
}

// LuCI's module loader instantiates a view on its first require. Rendering is
// asynchronous even after instantiateView() resolves. Serialize mounts so a
// late render can never write into a newer page's #view.
function rendered(viewport) {
    const ready = () => viewport.querySelector(':scope > :not(script, .spinning)');
    if (ready()) return Promise.resolve();
    return new Promise((resolve, reject) => {
        const observer = new MutationObserver(() => {
            if (ready()) { clearTimeout(timer); observer.disconnect(); resolve(); }
        });
        const timer = setTimeout(() => { observer.disconnect(); reject(new Error('View did not mount')); }, 12000);
        observer.observe(viewport, { childList: true });
    });
}

const overviewModules = ['updates', 'emmc', 'accelerators', 'status', 'traffic', 'interfaces'];
async function mount(view, visited, viewport) {
    const name = 'view.' + view.replaceAll('/', '.');
    if (visited.has(view)) {
        const original = await L.require(name);
        // LuCI caches its first instance. Give subsequent visits fresh form state.
        await Object.create(Object.getPrototypeOf(original)).__init__();
    } else if (view.startsWith('apioai/')) {
        if (view === 'apioai/overview' && !document.getElementById('ag-status-helpers')) {
            await new Promise((resolve, reject) => {
                const script = document.createElement('script');
                script.id = 'ag-status-helpers';
                script.src = L.resource('../apioai-wrt-ui/status-helpers.js') + '?v=1';
                script.onload = resolve;
                script.onerror = reject;
                document.head.append(script);
            });
        }
        const modules = view === 'apioai/overview' ? overviewModules : [];
        await apioaiLoad('1.8.0', () => Promise.all([
            ...modules.map(id => L.require('apioai.' + id)), ui.instantiateView(view)
        ]));
    } else {
        await ui.instantiateView(view);
    }
    await rendered(viewport);
    visited.add(view);
}

function pageStyle(id, file, needed) {
    let link = document.getElementById(id);
    if (!needed) { if (link) link.disabled = true; return; }
    if (link) { link.disabled = false; return; }
    link = document.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    link.href = L.resource('..', 'apioai-wrt-ui') + '/' + file;
    const loaded = new Promise((resolve, reject) => { link.onload = resolve; link.onerror = reject; });
    document.head.append(link);
    return loaded;
}

return baseclass.extend({
    start(bindPage, unbind) {
        const body = document.body, region = document.getElementById('ag-page-content');
        const content = region.querySelector('.ag-view');
        if (!Array.isArray(poll.queue)) return;
        let route = location.href, entry = 0, serial = 0, request, mounting = Promise.resolve(), edited = false;
        const positions = new Map(), visited = new Set([body.dataset.agView]);
        const permissions = new Map([[body.dataset.agView, !!L.env.nodespec?.readonly]]);
        const historyKey = 'apioaiPage';
        history.replaceState({ ...history.state, [historyKey]: entry }, '', route);
        function markEdited(event) {
            if (!body.dataset.agView.startsWith('apioai/') && event.isTrusted) edited = true;
        }
        content.addEventListener('input', markEdited);
        content.addEventListener('change', markEdited);
        const busy = () => edited || document.body.classList.contains('modal-overlay-active') ||
            !!content.querySelector('button.spinning, .cbi-button.spinning') ||
            ['creates', 'changes', 'deletes', 'reorder'].some(key =>
                Object.values(uci.state?.[key] || {}).some(value => value === true || Object.keys(value || {}).length));
        function full(url) {
            if (location.href === url) location.reload();
            else location.assign(url);
        }
        async function switchTo(url, previousEntry) {
            request?.abort();
            const controller = new AbortController();
            request = controller;
            try {
                const fragment = new URL(url);
                fragment.searchParams.set('_apioai_view', '1');
                const response = await fetch(fragment, {
                    credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
                    headers: { Accept: 'application/json' }
                });
                if (!response.ok || response.redirected || !response.headers.get('Content-Type')?.includes('application/json'))
                    throw new Error('Full page required');
                const page = await response.json();
                if (!page.view || page.shell !== body.dataset.agShell ||
                    page.session !== L.env.sessionid || page.token !== L.env.token ||
                    (permissions.has(page.view) && permissions.get(page.view) !== !!page.env.nodespec?.readonly))
                    throw new Error('Page context changed');
                await mounting;
                await rendered(content.querySelector('#view'));
                if (controller.signal.aborted) return;
                if (busy() || !window.apioaiCorePolls) throw new Error('Use native navigation');
                const oldPolls = poll.queue.filter(item => !window.apioaiCorePolls.has(item.fn));
                // Some native views resolve polls against document IDs. Drain an
                // in-flight call before replacing its DOM; the overview owns its abort signal.
                if (!body.classList.contains('ag-overview')) {
                    const deadline = performance.now() + 1200;
                    while (oldPolls.some(item => item.r === false)) {
                        if (controller.signal.aborted) return;
                        if (performance.now() > deadline) throw new Error('Page is busy');
                        await new Promise(resolve => setTimeout(resolve, 25));
                    }
                }
                if (controller.signal.aborted) return;
                positions.set(entry, region.scrollTop);
                if (previousEntry == null) {
                    entry = ++serial;
                    history.pushState({ [historyKey]: entry }, '', url);
                } else entry = previousEntry;
                route = url;
                document.dispatchEvent(new Event('apioai-view-leave'));
                for (const item of oldPolls) poll.remove(item.fn);
                unbind();
                uci.unload(Object.keys(uci.loaded || {}));
                Object.assign(L.env, page.env);
                permissions.set(page.view, !!page.env.nodespec?.readonly);
                body.dataset.page = page.env.requestpath.join('-');
                body.dataset.agView = page.view;
                body.classList.toggle('ag-overview', page.view === 'apioai/overview');
                document.title = page.documentTitle;
                const heading = document.querySelector('.ag-heading-title');
                if (heading.textContent !== page.title) heading.textContent = page.title;
                selectNavigation(L.url(...page.env.dispatchpath));
                syncTabs(page.tabs);
                const viewport = E('div', { id: 'view' }, E('div', { class: 'spinning' }, _('Loading view…')));
                dom.content(content, viewport);
                region.scrollTop = 0;
                region.setAttribute('aria-busy', 'true');
                unbind = bindPage();
                edited = false;
                mounting = (async () => {
                    await Promise.all([
                        pageStyle('ag-applications-css', 'applications.css?v=1.4.10', page.custom_css),
                        pageStyle('ag-manager-css', 'manager.css?v=1.6.7', page.view === 'apioai/appearance')
                    ]);
                    // network keeps an interface snapshot across calls in the same document.
                    if (/^(network\/|firewall\/|status\/routes|cloudflared\/config|dockerman\/networks)/.test(page.view))
                        await (await L.require('network')).flushCache();
                    await mount(page.view, visited, viewport);
                    region.removeAttribute('aria-busy');
                    region.scrollTop = positions.get(entry) || 0;
                    if (!controller.signal.aborted) region.focus({ preventScroll: true });
                })();
                await mounting;
            } catch (_) {
                if (!controller.signal.aborted) full(url);
            }
        }
        document.addEventListener('click', event => {
            if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            const link = event.target.closest?.('#ag-nav a[data-ag-route], #ag-tabs a[data-ag-route]');
            if (!link || link.target && link.target !== '_self' || link.hasAttribute('download') ||
                link.origin !== location.origin || link.hash || link.search || busy() || !window.apioaiCorePolls) return;
            event.preventDefault();
            if (link.href === route && location.href === route) { request?.abort(); return; }
            switchTo(link.href, null);
        });
        window.addEventListener('popstate', event => {
            if (location.href === route) return;
            const previous = new URL(route);
            if (previous.pathname === location.pathname && previous.search === location.search) {
                request?.abort();
                route = location.href;
                return;
            }
            if (!Number.isInteger(event.state?.[historyKey]) || busy()) { location.reload(); return; }
            switchTo(location.href, event.state[historyKey]);
        });
    }
});
