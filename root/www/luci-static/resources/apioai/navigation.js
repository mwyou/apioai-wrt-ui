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
        if (item.partial) link.dataset.agRoute = item.partial;
        else delete link.dataset.agRoute;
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
async function mount(view, visited) {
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
    visited.add(view);
}

// LuCI writes a spinner into #view on construction, then replaces it with the
// rendered nodes before building the permission-aware footer. Keep the live
// viewport and its glass surfaces until that second write. No duplicate form IDs.
async function paintView(view, visited, viewport, signal, commit) {
    const content = dom.content, append = dom.append;
    const addPoll = poll.add, removePoll = poll.remove, pendingPolls = new Map();
    const discarded = document.createElement('div');
    let resolvePaint, rejectPaint, wrote = false;
    const painted = new Promise((resolve, reject) => { resolvePaint = resolve; rejectPaint = reject; });
    const timeout = setTimeout(() => rejectPaint(new Error('View did not render')), 12000);
    function write(node, children) {
        if (node !== viewport) return content.call(this, node, children);
        const target = signal.aborted ? discarded : node;
        if (wrote) return content.call(this, target, children);
        if (children?.nodeType === 1 && children.classList.contains('spinning')) return node;
        if (children == null) { rejectPaint(new Error('View failed to render')); return node; }
        wrote = true;
        if (!signal.aborted) commit();
        const result = content.call(this, target, children);
        resolvePaint();
        return result;
    }
    function appendToPage(node, children) {
        return append.call(this, node === viewport && signal.aborted ? discarded : node, children);
    }
    dom.content = write;
    dom.append = appendToPage;
    // LuCI can run a poll immediately on registration. Both logs target
    // #syslog, so start the new page's polls only after its nodes are in place.
    poll.add = (fn, interval) => {
        if (pendingPolls.has(fn) || poll.queue.some(item => item.fn === fn)) return false;
        pendingPolls.set(fn, interval);
        return true;
    };
    poll.remove = fn => pendingPolls.delete(fn) || removePoll.call(poll, fn);
    try {
        await Promise.all([painted, mount(view, visited)]);
    } finally {
        clearTimeout(timeout);
        dom.content = content;
        dom.append = append;
        poll.add = addPoll;
        poll.remove = removePoll;
        dom.content(discarded, null);
    }
    if (signal.aborted) document.dispatchEvent(new Event('apioai-view-leave'));
    else for (const [fn, interval] of pendingPolls) poll.add(fn, interval);
}

async function prepareStyle(id, file, needed) {
    let link = document.getElementById(id);
    if (!link && needed) {
        link = document.createElement('link');
        link.id = id;
        link.rel = 'stylesheet';
        link.media = 'not all';
        link.href = L.resource('..', 'apioai-wrt-ui') + '/' + file;
        const loaded = new Promise((resolve, reject) => { link.onload = resolve; link.onerror = reject; });
        document.head.append(link);
        await loaded;
    }
    return () => { if (link) link.media = needed ? 'all' : 'not all'; };
}

async function loadPage(url, signal) {
    const fragment = new URL(url);
    fragment.searchParams.set('_apioai_view', '1');
    const response = await fetch(fragment, {
        credentials: 'same-origin', cache: 'no-store', signal, headers: { Accept: 'application/json' }
    });
    if (!response.ok || response.redirected || !response.headers.get('Content-Type')?.includes('application/json'))
        throw new Error('Full page required');
    return response.json();
}

return baseclass.extend({
    start(bindPage, unbind) {
        const body = document.body, region = document.getElementById('ag-page-content');
        const content = region.querySelector('.ag-view');
        if (!Array.isArray(poll.queue)) return;
        let route = location.href, entry = 0, serial = 0, request, mounting = Promise.resolve(), edited = false, activeDocument;
        const positions = new Map(), visited = new Set([body.dataset.agView]);
        const permissions = new Map([[body.dataset.agView, !!L.env.nodespec?.readonly]]);
        const historyKey = 'apioaiPage';
        history.replaceState({ ...history.state, [historyKey]: entry }, '', route);
        function markEdited(event) {
            const view = body.dataset.agView;
            if (event.isTrusted && !view.startsWith('apioai/') && view !== 'status/syslog' && view !== 'status/dmesg')
                edited = true;
        }
        content.addEventListener('input', markEdited);
        content.addEventListener('change', markEdited);
        const busy = () => edited || activeDocument?.busy() || document.body.classList.contains('modal-overlay-active') ||
            !!content.querySelector('button.spinning, .cbi-button.spinning') ||
            ['creates', 'changes', 'deletes', 'reorder'].some(key =>
                Object.values(uci.state?.[key] || {}).some(value => value === true || Object.keys(value || {}).length));
        function full(url) {
            if (location.href === url) location.reload();
            else location.assign(url);
        }
        async function openDocument(url, signal) {
            const pages = await apioaiLoad('1.8.2', () => L.require('apioai.documents'));
            return pages.prepare(url, region, signal);
        }
        function showRoute(page) {
            body.dataset.page = page.env.requestpath.join('-');
            body.dataset.agView = page.view;
            body.classList.toggle('ag-overview', page.view === 'apioai/overview');
            document.title = page.documentTitle;
            const heading = document.querySelector('.ag-heading-title');
            if (heading.textContent !== page.title) heading.textContent = page.title;
            selectNavigation(L.url(...page.env.dispatchpath));
            syncTabs(page.tabs);
        }
        const initial = content.querySelector('[data-ag-initial-document]');
        if (initial) {
            route = new URL(initial.dataset.agInitialDocument, location.href).href;
            history.replaceState({ ...history.state, [historyKey]: entry, apioaiDocument: true }, '', route);
            const controller = new AbortController();
            request = controller;
            content.inert = true;
            region.setAttribute('aria-busy', 'true');
            mounting = openDocument(route, controller.signal).then(pane => {
                if (controller.signal.aborted) { pane.remove(); return; }
                dom.content(initial, null);
                activeDocument = pane;
                const page = pane.page;
                unbind();
                Object.assign(L.env, page.env);
                showRoute(page);
                unbind = bindPage();
                pane.show(page.title, 0);
                content.inert = false;
                region.removeAttribute('aria-busy');
            }).catch(() => {
                if (!controller.signal.aborted) {
                    const native = new URL(route);
                    native.searchParams.set('_apioai_native', '1');
                    location.replace(native);
                }
            });
        }
        async function switchTo(url, previousEntry, asDocument) {
            request?.abort();
            if (url === route && url === location.href) {
                // Reselecting the visible page cancels a fetch. If its polls have
                // already been detached, remount it at the same history entry.
                previousEntry ??= entry;
                if (!content.inert) { entry = previousEntry; return; }
            }
            const controller = new AbortController();
            request = controller;
            let prepared;
            try {
                let page;
                if (asDocument) {
                    prepared = await openDocument(url, controller.signal);
                    page = prepared.page;
                } else page = await loadPage(url, controller.signal);
                if (!page.view || page.shell !== body.dataset.agShell ||
                    page.session !== L.env.sessionid || page.token !== L.env.token ||
                    (permissions.has(page.view) && permissions.get(page.view) !== !!page.env.nodespec?.readonly))
                    throw new Error('Page context changed');
                await mounting;
                const viewport = content.querySelector('#view');
                if (!activeDocument && !viewport.hasAttribute('data-ag-initial-document')) await rendered(viewport);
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
                positions.set(entry, activeDocument ? activeDocument.scroll() : region.scrollTop);
                document.dispatchEvent(new Event('apioai-view-leave'));
                for (const item of oldPolls) poll.remove(item.fn);
                uci.unload(Object.keys(uci.loaded || {}));
                Object.assign(L.env, page.env);
                permissions.set(page.view, !!page.env.nodespec?.readonly);
                content.inert = true;
                activeDocument?.hold();
                region.setAttribute('aria-busy', 'true');
                mounting = (async () => {
                    const styles = await Promise.all([
                        prepareStyle('ag-applications-css', 'applications.css?v=1.4.10', page.custom_css),
                        prepareStyle('ag-manager-css', 'manager.css?v=1.6.7', page.view === 'apioai/appearance')
                    ]);
                    // network keeps an interface snapshot across calls in the same document.
                    if (/^(network\/|firewall\/|status\/routes|cloudflared\/config|dockerman\/networks)/.test(page.view))
                        await (await L.require('network')).flushCache();
                    if (controller.signal.aborted) return;
                    const commit = () => {
                        if (previousEntry == null) {
                            entry = ++serial;
                            history.pushState({ [historyKey]: entry, apioaiDocument: page.view.startsWith('document:') }, '', url);
                        } else entry = previousEntry;
                        route = url;
                        unbind();
                        activeDocument?.remove();
                        activeDocument = null;
                        viewport.removeAttribute('data-ag-initial-document');
                        styles.forEach(apply => apply());
                        showRoute(page);
                    };
                    if (page.view.startsWith('document:')) {
                        const pane = prepared || await openDocument(url, controller.signal);
                        if (controller.signal.aborted) { pane.remove(); return; }
                        commit();
                        dom.content(viewport, null);
                        activeDocument = pane;
                        pane.show(page.title, positions.get(entry) || 0);
                    } else await paintView(page.view, visited, viewport, controller.signal, commit);
                    if (!controller.signal.aborted) {
                        unbind = bindPage();
                        edited = false;
                        content.inert = false;
                        region.removeAttribute('aria-busy');
                        region.scrollTop = positions.get(entry) || 0;
                        region.focus({ preventScroll: true });
                    }
                })();
                await mounting;
            } catch (_) {
                if (!controller.signal.aborted) full(url);
            } finally {
                if (prepared && prepared !== activeDocument) prepared.remove();
            }
        }
        document.addEventListener('click', event => {
            if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            const link = event.target.closest?.('.ag-brand[data-ag-route], #ag-nav a[data-ag-route], #ag-tabs a[data-ag-route]');
            if (!link || link.target && link.target !== '_self' || link.hasAttribute('download') ||
                link.origin !== location.origin || link.hash || link.search || busy() || !window.apioaiCorePolls) return;
            event.preventDefault();
            switchTo(link.href, null, link.dataset.agRoute === 'document');
        });
        window.addEventListener('popstate', event => {
            const previousEntry = event.state?.[historyKey];
            const previous = new URL(route);
            if (previous.pathname === location.pathname && previous.search === location.search) {
                route = location.href;
                switchTo(route, Number.isInteger(previousEntry) ? previousEntry : entry, event.state?.apioaiDocument);
                return;
            }
            if (!Number.isInteger(previousEntry) || busy()) { location.reload(); return; }
            switchTo(location.href, previousEntry, event.state.apioaiDocument);
        });
    }
});
