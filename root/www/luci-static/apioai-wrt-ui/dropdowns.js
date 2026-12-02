'use strict';

// Keep LuCI's menu in its original DOM tree for selection, validation and keyboard handling.
// A manual popover lets the open list escape scrollable tables and modal panels.
(() => {
    const supportsPopover = 'showPopover' in HTMLElement.prototype;
    let active, frame;
    function place() {
        frame = 0;
        if (!active) return;
        const { box, list } = active;
        if (!box.isConnected || !list.isConnected) { release(); return; }
        const view = window.visualViewport;
        const x = (view?.offsetLeft || 0) + 8, y = (view?.offsetTop || 0) + 8;
        const width = (view?.width || document.documentElement.clientWidth) - 16;
        const bottom = y + (view?.height || window.innerHeight) - 16;
        const rect = box.getBoundingClientRect();
        list.style.setProperty('--ag-list-width', width + 'px');
        list.style.setProperty('--ag-list-min', Math.min(width, rect.width) + 'px');
        const above = Math.max(0, rect.top - y - 4), below = Math.max(0, bottom - rect.bottom - 4);
        const desired = Math.min(list.scrollHeight + 2, 340);
        const down = below >= desired || below >= above;
        list.style.setProperty('--ag-list-height', Math.min(340, down ? below : above) + 'px');
        const menu = list.getBoundingClientRect();
        list.style.setProperty('--ag-list-left', Math.max(x, Math.min(rect.left, x + width - menu.width)) + 'px');
        list.style.setProperty('--ag-list-top', (down ? rect.bottom + 4 : rect.top - 4 - menu.height) + 'px');
    }
    function schedule() { if (active && !frame) frame = requestAnimationFrame(place); }
    const resize = new ResizeObserver(schedule);
    function release() {
        if (!active) return;
        const { list } = active;
        active = null;
        resize.disconnect();
        if (list.matches(':popover-open')) list.hidePopover();
        list.removeAttribute('popover');
        list.classList.remove('ag-choice-popup');
        for (const prop of ['width', 'min', 'height', 'left', 'top']) list.style.removeProperty('--ag-list-' + prop);
    }
    function show(box, list) {
        if (active?.list !== list) {
            release();
            active = { box, list };
            list.classList.add('ag-choice-popup');
            list.setAttribute('popover', 'manual');
            list.showPopover();
            resize.observe(box);
            resize.observe(list);
        }
        place();
    }
    new MutationObserver(changes => {
        for (const { target: box } of changes) {
            if (!box.matches('.cbi-dropdown')) continue;
            if (!box.hasAttribute('open')) { if (active?.box === box) release(); continue; }
            const list = box.querySelector(':scope > ul.dropdown');
            if (!list || active?.list === list || !list.isConnected) continue;
            if (supportsPopover) show(box, list);
            // LuCI normally focuses the first choice after a CSS transition.
            // The glass menu opens immediately, including under reduced motion.
            if (!list.contains(document.activeElement)) {
                const first = list.querySelector('li[selected][tabindex]') || list.querySelector('li[tabindex]');
                first?.focus({ preventScroll: true });
            }
        }
    }).observe(document.body, { attributes: true, attributeFilter: ['open'], subtree: true });
    window.addEventListener('scroll', schedule, { capture: true, passive: true });
    window.addEventListener('resize', schedule);
    window.visualViewport?.addEventListener('resize', schedule);
    window.visualViewport?.addEventListener('scroll', schedule);

    // A datalist is an editable suggestion field (for example a Docker volume).
    // Keep its original input, free text, option values and input/change events.
    if (!supportsPopover) return;
    let sequence = 0;
    document.addEventListener('focusin', ({ target: input }) => {
        if (!input.matches('input[list]:not([readonly], [disabled], [multiple], [role])') ||
            !['text', 'search', 'url'].includes(input.type) || !input.list?.options.length) return;
        const source = input.list, list = document.createElement('ul'), events = new AbortController();
        const saved = new Map(['list', 'role', 'aria-controls', 'aria-autocomplete', 'aria-expanded', 'aria-activedescendant']
            .map(name => [name, input.getAttribute(name)]));
        list.id = 'ag-suggestions-' + (++sequence);
        list.className = 'ag-suggestions';
        list.setAttribute('role', 'listbox');
        input.after(list);
        input.removeAttribute('list');
        input.setAttribute('role', 'combobox');
        input.setAttribute('aria-autocomplete', 'list');
        input.setAttribute('aria-controls', list.id);
        let index = -1;
        function hide() {
            if (active?.list === list) release();
            list.hidden = true;
            input.setAttribute('aria-expanded', 'false');
            input.removeAttribute('aria-activedescendant');
            index = -1;
        }
        function populate() {
            const query = input.value.trim().toLowerCase();
            list.replaceChildren();
            for (const option of source.options) {
                if (option.disabled || !option.value || ![option.value, option.label].some(s => s.toLowerCase().includes(query))) continue;
                const row = document.createElement('li');
                row.id = list.id + '-' + list.childElementCount;
                row.dataset.value = option.value;
                row.setAttribute('role', 'option');
                row.textContent = option.label && option.label !== option.value ? option.value + ' · ' + option.label : option.value;
                list.append(row);
            }
            index = -1;
            input.removeAttribute('aria-activedescendant');
            if (!list.childElementCount) { hide(); return; }
            list.hidden = false;
            input.setAttribute('aria-expanded', 'true');
            show(input, list);
        }
        function choose(row) {
            input.value = row.dataset.value;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
            hide();
        }
        function listen(node, type, fn) { node.addEventListener(type, fn, { signal: events.signal }); }
        listen(input, 'input', populate);
        listen(input, 'click', () => { if (list.hidden) populate(); });
        listen(input, 'keydown', e => {
            if (e.isComposing) return;
            if (e.key === 'Escape' && !list.hidden) { e.preventDefault(); e.stopPropagation(); hide(); return; }
            if (e.key === 'Enter' && index >= 0) { e.preventDefault(); choose(list.children[index]); return; }
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
            if (list.hidden) populate();
            if (!list.childElementCount) return;
            e.preventDefault();
            const count = list.childElementCount;
            list.children[index]?.removeAttribute('aria-selected');
            index = (index < 0 ? (e.key === 'ArrowDown' ? 0 : count - 1) : (index + (e.key === 'ArrowDown' ? 1 : -1) + count) % count);
            const row = list.children[index];
            row.setAttribute('aria-selected', 'true');
            input.setAttribute('aria-activedescendant', row.id);
            row.scrollIntoView({ block: 'nearest' });
        });
        listen(list, 'pointerdown', e => e.preventDefault());
        listen(list, 'click', e => { const row = e.target.closest('[role=option]'); if (row) choose(row); });
        listen(input, 'blur', () => {
            hide();
            events.abort();
            list.remove();
            for (const [name, value] of saved) {
                if (value == null) input.removeAttribute(name); else input.setAttribute(name, value);
            }
        });
        populate();
    });
})();
