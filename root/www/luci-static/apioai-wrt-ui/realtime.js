(() => {
    'use strict';
    const view = document.getElementById('view');
    if (!view) return;
    const ns = 'http://www.w3.org/2000/svg';
    const series = {
        load01: ['rose', 'lb_load01_cur'], load05: ['violet', 'lb_load05_cur'], load15: ['teal', 'lb_load15_cur'],
        rx: ['rose', 'rx_bw_cur'], tx: ['teal', 'tx_bw_cur'],
        tcp: ['rose', 'lb_tcp_cur'], udp: ['violet', 'lb_udp_cur'], other: ['teal', 'lb_otr_cur']
    };
    let sequence = 0;
    function element(tag, attrs) {
        const node = document.createElementNS(ns, tag);
        for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
        return node;
    }
    function enhance(svg, lines) {
        const plot = svg.parentElement, panel = plot.parentElement;
        const table = panel.querySelector(':scope > table.table');
        const uid = 'ag-rt-' + (++sequence);
        const defs = element('defs', {}), curves = element('g', { class: 'ag-rt-curves' });
        const levels = [], minutes = [], traces = [];
        const bandwidth = lines.some(line => line.id === 'rx');
        // Keep the native nodes and IDs: LuCI updates their points, text and table values on every poll.
        for (const grid of svg.querySelectorAll(':scope > line')) {
            const label = grid.nextElementSibling;
            if (label?.localName !== 'text') continue;
            if (grid.getAttribute('x1') === grid.getAttribute('x2')) {
                minutes.push({ grid, label, at: Number(grid.getAttribute('x1')) });
                grid.classList.add('ag-rt-minute');
            } else {
                const detail = bandwidth ? element('title', {}) : null;
                if (detail) label.append(detail);
                levels.push({ grid, label, detail, at: parseFloat(grid.getAttribute('y1')) / 100 });
            }
        }
        svg.prepend(defs, curves);
        const labels = [];
        for (const line of lines) {
            const [ink, field] = series[line.id], id = uid + '-' + ink;
            const gradient = element('linearGradient', { id, x1: 0, x2: 0, y1: 0, y2: 1, 'data-ink': ink });
            gradient.append(element('stop', { offset: 0, 'stop-opacity': .22 }), element('stop', { offset: 1, 'stop-opacity': .025 }));
            defs.append(gradient);
            line.setAttribute('data-ink', ink);
            line.classList.add('ag-rt-area');
            line.style.fill = 'url(#' + id + ')';
            curves.append(line);
            traces.push(element('polyline', { class: 'ag-rt-trace', 'data-ink': ink, 'aria-hidden': 'true' }));
            const row = table?.querySelector('[id="' + field + '"]')?.closest('tr');
            if (row) {
                row.dataset.ink = ink;
                labels.push(row.cells[0].textContent.trim());
            }
        }
        curves.append(...traces);
        plot.classList.add('ag-rt-plot');
        panel.classList.add('ag-rt-panel');
        table?.classList.add('ag-rt-stats');
        svg.setAttribute('role', 'img');
        svg.setAttribute('aria-label', [panel.dataset.tabTitle, ...labels].filter(Boolean).join(' · '));
        const now = element('text', { 'text-anchor': 'end' });
        now.textContent = '0m';
        svg.append(now);
        let frame = 0;
        function layout() {
            frame = 0;
            const width = svg.clientWidth, height = svg.clientHeight;
            if (!width || !height) return;
            const points = lines[0].points;
            // Native views sample in a fixed coordinate system. Fit that whole interval, including
            // its newest point, into the visible card without stretching axis text on resize.
            const end = points.numberOfItems ? points.getItem(points.numberOfItems - 1) : null;
            const sourceWidth = end?.x || view.offsetWidth - 2;
            const sourceHeight = end?.y || parseFloat(plot.style.height) - 2;
            if (!(sourceWidth > 0 && sourceHeight > 0)) return;
            for (const { label, detail } of levels) {
                if (!detail) continue;
                const text = label.firstChild, raw = text?.data;
                if (typeof raw !== 'string') continue;
                const divider = raw.indexOf('(');
                if (divider >= 0) {
                    detail.textContent = raw;
                    text.data = raw.slice(0, divider).trim().replace(/[.,]0+(?=\s)/, '');
                }
            }
            const left = Math.min(width / 2, Math.max(32, ...levels.map(tick => tick.label.getComputedTextLength() + 14)));
            const top = 14, right = width - 12, bottom = height - 26;
            const sx = (right - left) / sourceWidth, sy = (bottom - top) / sourceHeight;
            curves.setAttribute('transform', 'translate(' + left + ' ' + top + ') scale(' + sx + ' ' + sy + ')');
            // The first and last vertices close the filled area. They are not measured samples.
            for (const [index, line] of lines.entries()) {
                const area = line.getAttribute('points')?.trim() || '';
                const start = area.indexOf(' '), end = area.lastIndexOf(' ');
                traces[index].setAttribute('points', end > start ? area.slice(start + 1, end) : '');
            }
            for (const { grid, label, at } of levels) {
                const y = top + (bottom - top) * at;
                grid.setAttribute('x1', left); grid.setAttribute('x2', right);
                grid.setAttribute('y1', y); grid.setAttribute('y2', y);
                label.setAttribute('text-anchor', 'end');
                label.setAttribute('x', left - 8); label.setAttribute('y', y + 4);
            }
            let last = -Infinity;
            for (const { grid, label, at } of minutes) {
                const x = left + at * sx;
                grid.setAttribute('x1', x); grid.setAttribute('x2', x);
                grid.setAttribute('y1', top); grid.setAttribute('y2', bottom);
                label.setAttribute('x', x); label.setAttribute('y', height - 8);
                label.setAttribute('text-anchor', 'middle');
                const show = x - last >= 37 && right - x >= 35;
                label.style.display = show ? '' : 'none';
                if (show) last = x;
            }
            now.setAttribute('x', right); now.setAttribute('y', height - 8);
        }
        function schedule() { if (!frame) frame = requestAnimationFrame(layout); }
        const size = new ResizeObserver(schedule);
        size.observe(plot);
        const data = new MutationObserver(schedule);
        data.observe(lines[0], { attributes: true, attributeFilter: ['points'] });
        schedule();
        return () => { size.disconnect(); data.disconnect(); cancelAnimationFrame(frame); };
    }
    const charts = new Map();
    function scan() {
        for (const [svg, stop] of charts) {
            if (!view.contains(svg)) { stop(); charts.delete(svg); }
        }
        for (const svg of view.querySelectorAll('.cbi-section > div > svg')) {
            if (charts.has(svg)) continue;
            const lines = [...svg.querySelectorAll(':scope > polyline')].filter(line => Object.hasOwn(series, line.id));
            if (lines.length) charts.set(svg, enhance(svg, lines));
        }
    }
    new MutationObserver(scan).observe(view, { childList: true });
    scan();
})();
