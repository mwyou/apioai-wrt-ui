'use strict';
'require baseclass';

// A LuCI plugin may own window handlers, global CSS, timers or a terminal.
// Keep them in their original document. Only expose its content opening, at
// the original viewport size so media queries, wallpapers and dialogs line up.
return baseclass.extend({
    async prepare(url, region, signal) {
        const slot = E('div', { class: 'ag-content-scroll ag-document-slot' });
        const frame = E('iframe', { class: 'ag-native-document', title: _('Loading view…') });
        const target = new URL(url);
        target.searchParams.set('_apioai_pane', '1');
        frame.src = target.href;
        slot.inert = true;
        slot.append(frame);
        region.after(slot);
        let inner, doc, size, tabs, modal, edited = false;
        const outerTabs = document.getElementById('ag-tabs');
        const tabButtons = new Map();
        function align() {
            if (!inner) return;
            const expanded = doc.body.classList.contains('modal-overlay-active') || !!doc.querySelector('dialog[open]');
            slot.classList.toggle('ag-document-modal', expanded);
            const box = inner.getBoundingClientRect();
            frame.style.left = (expanded ? 0 : -box.left) + 'px';
            frame.style.top = (expanded ? 0 : -box.top) + 'px';
        }
        function syncTabs() {
            if (outerTabs.querySelector('a')) return;
            const buttons = [...doc.querySelectorAll('#ag-tabs > .ag-page-tab')];
            for (const [source, copy] of tabButtons) {
                if (!buttons.includes(source)) { copy.remove(); tabButtons.delete(source); }
            }
            for (const button of buttons) {
                let copy = tabButtons.get(button);
                if (!copy) {
                    copy = E('button', { type: 'button', class: 'ag-page-tab', click: () => button.click() });
                    tabButtons.set(button, copy);
                    outerTabs.append(copy);
                }
                copy.textContent = button.textContent;
                copy.hidden = button.hidden;
                copy.setAttribute('aria-pressed', button.getAttribute('aria-pressed') || 'false');
            }
            outerTabs.hidden = !buttons.length;
        }
        function appearance() {
            const parent = window.apioaiAppearance?.get();
            if (parent) frame.contentWindow.apioaiAppearance?.set(parent.mode, parent.solid);
        }
        function markEdited(event) {
            if (event.isTrusted && event.target.closest('form .cbi-value') && frame.contentWindow.L?.hasViewPermission()) edited = true;
        }
        function followMenu(event) {
            const a = event.target.closest?.('a[href]');
            if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
                !a || a.target && a.target !== '_self' || a.hasAttribute('download') || a.hasAttribute('onclick') ||
                a.search || a.hash || a.origin !== location.origin || edited) return;
            const link = Array.from(document.querySelectorAll('#ag-nav a[data-ag-route],#ag-tabs a[data-ag-route]'))
                .find(item => item.href === a.href);
            if (link) { event.preventDefault(); link.click(); }
        }
        function watch() {
            size?.disconnect();
            tabs?.disconnect();
            modal?.disconnect();
            size = new ResizeObserver(align);
            size.observe(region);
            size.observe(inner);
            modal = new MutationObserver(align);
            modal.observe(doc.body, { attributes: true, attributeFilter: ['class'] });
            const bar = doc.getElementById('ag-tabs');
            tabs = new MutationObserver(syncTabs);
            if (bar) tabs.observe(bar, { subtree: true, childList: true, characterData: true, attributes: true });
            syncTabs();
            doc.addEventListener('input', markEdited);
            doc.addEventListener('change', markEdited);
            doc.addEventListener('click', followMenu);
            align();
        }
        function reloaded() {
            const next = frame.contentDocument;
            if (next === doc) return;
            const area = next?.getElementById('ag-page-content');
            if (!area || next.body.dataset.agShell !== document.body.dataset.agShell ||
                frame.contentWindow.L?.env?.sessionid !== L.env.sessionid) {
                location.assign(url);
                return;
            }
            doc = next;
            inner = area;
            edited = false;
            watch();
        }
        function remove() {
            size?.disconnect();
            tabs?.disconnect();
            modal?.disconnect();
            for (const copy of tabButtons.values()) copy.remove();
            window.removeEventListener('apioai-appearance', appearance);
            window.removeEventListener('resize', align);
            frame.removeEventListener('load', reloaded);
            slot.remove();
        }
        try {
            await new Promise((resolve, reject) => {
                let timer;
                const finish = error => {
                    clearTimeout(timer);
                    signal.removeEventListener('abort', cancelled);
                    error ? reject(error) : resolve();
                };
                const cancelled = () => finish(new DOMException('Navigation cancelled', 'AbortError'));
                const deadline = Date.now() + 20000;
                function inspect() {
                    try {
                        const child = frame.contentWindow;
                        doc = frame.contentDocument;
                        if (doc?.readyState !== 'loading' && doc?.URL !== 'about:blank') {
                            if (!doc || doc.body.dataset.agShell !== document.body.dataset.agShell ||
                                child.L?.env?.sessionid !== L.env.sessionid || child.L?.env?.token !== L.env.token)
                                throw new Error('LuCI document context changed');
                            inner = doc.getElementById('ag-page-content');
                            const content = inner?.querySelector('.ag-view');
                            const view = content?.querySelector(':scope > #view') || content;
                            if (child.L.loaded && view?.querySelector(':scope > :not(script,style,link,.spinning)')) {
                                finish(); return;
                            }
                        }
                        if (Date.now() >= deadline) throw new Error('LuCI document did not render');
                        timer = setTimeout(inspect, 35);
                    } catch (error) { finish(error); }
                }
                if (signal.aborted) { cancelled(); return; }
                signal.addEventListener('abort', cancelled, { once: true });
                inspect();
            });
        } catch (error) { remove(); throw error; }
        const env = frame.contentWindow.L.env;
        const page = {
            view: doc.body.dataset.agView, title: doc.querySelector('.ag-heading-title').textContent,
            documentTitle: doc.title, custom_css: !!doc.getElementById('ag-applications-css'),
            shell: doc.body.dataset.agShell, session: env.sessionid, token: env.token,
            env: { pathinfo: env.pathinfo, requestpath: env.requestpath, dispatchpath: env.dispatchpath, nodespec: env.nodespec },
            tabs: Array.from(doc.querySelectorAll('#ag-tabs > a'), a => ({
                href: a.getAttribute('href'), title: a.textContent, current: a.getAttribute('aria-current'), partial: a.dataset.agRoute
            }))
        };
        return {
            page,
            show(title, top) {
                frame.title = title;
                inner.scrollTop = top;
                watch();
                frame.addEventListener('load', reloaded);
                window.addEventListener('resize', align);
                window.addEventListener('apioai-appearance', appearance);
                slot.inert = false;
                slot.setAttribute('data-active', '');
            },
            hold: () => { slot.inert = true; },
            scroll: () => inner.scrollTop,
            busy: () => edited || doc.body.classList.contains('modal-overlay-active') ||
                !!inner.querySelector('button.spinning,.cbi-button.spinning'),
            remove
        };
    }
});
