'use strict';
'require baseclass';
'require rpc';
'require apioai.updates as updates';

const getCounters = rpc.declare({
    object: 'luci', method: 'getRealtimeStats', params: ['mode', 'device'], expect: { result: [] }
});
const getHistory = rpc.declare({
    object: 'apioai.network', method: 'history', params: ['source'], expect: { rows: [] }
});
const preference = 'apioai.traffic.device';
const liveSeconds = 180;
const pollSeconds = 3;
const seconds = () => performance.now() / 1000;

// luci-bwc returns overlapping snapshots of [Unix time, RX bytes, RX packets, TX bytes, TX packets].
function liveSeries(startedAt) {
    let previous, clockOffset, available = false, rates = [];
    return {
        accept(rows, at) {
            const samples = (Array.isArray(rows) ? rows : []).filter(row =>
                Array.isArray(row) && Number.isInteger(row[0]) && row[0] > 0 &&
                [row[1], row[3]].every(value => Number.isFinite(value) && value >= 0));
            available = samples.length > 0;
            if (!available) return;
            const newest = samples[samples.length - 1][0];
            if (previous && newest < previous[0]) {
                previous = clockOffset = undefined;
                rates = [];
            }
            // Older procd versions omit unixtime. Wait for the collector to advance before
            // aligning its timestamps to the browser's monotonic clock, even after a cold start.
            if (previous && newest > previous[0] && (clockOffset == null || newest >= at + clockOffset - 2))
                clockOffset = newest - at;
            for (const sample of samples) {
                if (previous) {
                    const dt = sample[0] - previous[0];
                    if (dt <= 0) continue;
                    if (dt <= 2 && sample[1] >= previous[1] && sample[3] >= previous[3]) {
                        rates.push({ end: sample[0], dt, rx: (sample[1] - previous[1]) * 8 / dt,
                            tx: (sample[3] - previous[3]) * 8 / dt });
                    }
                }
                previous = sample;
            }
            rates = rates.filter(point => point.end > newest - liveSeconds);
        },
        read(at, routerOffset) {
            const offset = routerOffset ?? clockOffset;
            let end = offset == null ? 0 : Math.floor(at + offset);
            // The system snapshot and the bandwidth RPC can straddle a second boundary.
            if (previous && previous[0] > end && previous[0] <= end + 2) end = previous[0];
            const records = rates.filter(point => point.end > end - liveSeconds && point.end <= end &&
                point.end - point.dt >= Math.floor(startedAt + offset));
            const last = records[records.length - 1];
            const current = available && last && last.end === previous[0] && end - last.end <= pollSeconds + 1
                ? last : null;
            return { records, end, current };
        }
    };
}

function windowRates(records, end, span, count) {
    const start = end - span, step = span / count;
    const bins = Array.from({ length: count }, () => ({ t: 0, rx: 0, tx: 0 }));
    let rx = 0, tx = 0, covered = 0;
    for (const point of records) {
        const from = Math.max(start, point.end - point.dt), to = Math.min(end, point.end);
        if (to <= from) continue;
        const dt = to - from;
        rx += dt * point.rx;
        tx += dt * point.tx;
        covered += dt;
        for (let i = Math.floor((from - start) / step); i < count && start + i * step < to; i++) {
            const t = Math.min(to, start + (i + 1) * step) - Math.max(from, start + i * step);
            bins[i].t += t;
            bins[i].rx += t * point.rx;
            bins[i].tx += t * point.tx;
        }
    }
    return { bins, covered, mean: covered ? { rx: rx / covered, tx: tx / covered } : null };
}

// Bins are evenly spaced. Limit each tangent to both adjacent slopes, so the
// cubic passes through every plotted value without overshooting a peak or zero.
function strokeSamples(ctx, points) {
    if (!points.length) return;
    ctx.beginPath();
    if (points.length === 1) {
        ctx.arc(points[0].x, points[0].y, 1.8, 0, 2 * Math.PI);
        ctx.fill();
        return;
    }
    const slopes = points.map(({ y }, i) => {
        const before = i > 0 ? y - points[i - 1].y : points[1].y - y;
        const after = i + 1 < points.length ? points[i + 1].y - y : before;
        return before * after > 0 ? Math.sign(before) * Math.min(Math.abs(before), Math.abs(after)) : 0;
    });
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i], third = (b.x - a.x) / 3;
        ctx.bezierCurveTo(a.x + third, a.y + slopes[i - 1] / 3, b.x - third, b.y - slopes[i] / 3, b.x, b.y);
    }
    ctx.stroke();
}

function plot(canvas, bins, axisLabel) {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const css = getComputedStyle(document.documentElement), ink = key => css.getPropertyValue(key).trim();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const pixelWidth = Math.round(width * ratio), pixelHeight = Math.round(height * ratio);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    const c = canvas.getContext('2d');
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.clearRect(0, 0, width, height);
    const left = 38, right = width - 5, top = 8, bottom = height - 21;
    const peak = Math.max(1, ...bins.filter(b => b.t).map(b => Math.max(b.rx, b.tx) / b.t / 1e6));
    const magnitude = 10 ** Math.floor(Math.log10(peak)), ceil = Math.ceil(peak / magnitude) * magnitude;
    c.font = '10px sans-serif';
    c.textAlign = 'left';
    c.lineWidth = 1;
    c.fillStyle = ink('--muted');
    c.strokeStyle = ink('--chart-grid');
    c.setLineDash([2, 4]);
    for (const part of height >= 190 ? [0, .25, .5, .75, 1] : [0, .5, 1]) {
        const y = bottom - (bottom - top) * part;
        c.beginPath();
        c.moveTo(left, y);
        c.lineTo(right, y);
        c.stroke();
        c.fillText(String(ceil * part), 0, y + 3);
    }
    c.setLineDash([]);
    c.fillText(axisLabel, left, height - 4);
    c.textAlign = 'right';
    c.fillText('现在', right, height - 4);
    for (const [field, color] of [['rx', '--key'], ['tx', '--lilac']]) {
        const run = [];
        c.strokeStyle = c.fillStyle = ink(color);
        c.lineWidth = 2;
        bins.forEach((bin, i) => {
            if (!bin.t) {
                if (run.length) { strokeSamples(c, run); run.length = 0; }
                return;
            }
            const x = left + ((i + 0.5) / bins.length) * (right - left);
            const y = bottom - (bin[field] / bin.t / 1e6 / ceil) * (bottom - top);
            run.push({ x, y });
        });
        strokeSamples(c, run);
    }
}

return baseclass.extend({
    pollSeconds,
    chart(signal) {
        let hours = 0, choice = '', source = '', device = '', uptime = 0, history = [];
        let live = null, pending, historyRequest, routerOffset, linkStart, ifindex, hasBeenOnline = false;
        let upstream, system = {}, networks = [], inventory, optionKey;
        try { choice = window.localStorage.getItem(preference) || ''; } catch (_) {}
        const down = E('strong'), up = E('strong'), downLabel = E('span'), upLabel = E('span');
        const note = E('p', { class: 'ag-note' });
        const canvas = E('canvas', { role: 'img', 'aria-label': '所选接口的收发速率' });
        const picker = E('select', { 'aria-label': '流量接口', class: 'ag-traffic-device' });
        const ranges = E('div', { class: 'ag-segmented ag-periods', role: 'group', 'aria-label': '流量时间范围' });
        function metric(label, kind, value) {
            return E('div', {}, [E('small', {}, [E('b', { class: 'ag-key ag-' + kind }), label]),
                value, E('em', {}, ['Mbps'])]);
        }
        function draw() {
            const realtime = hours === 0;
            const data = realtime ? live?.read(seconds(), routerOffset) : null;
            const series = realtime ? windowRates(data?.records || [], data?.end || 0, liveSeconds, liveSeconds)
                : windowRates(history, uptime, hours * 3600, 60);
            const rate = realtime ? data?.current : series.mean;
            const period = realtime ? '当前' : '平均';
            updates.set(downLabel, 'textContent', period + (choice ? '接收 RX' : '下载'));
            updates.set(upLabel, 'textContent', period + (choice ? '发送 TX' : '上传'));
            updates.set(down, 'textContent', rate ? (rate.rx / 1e6).toFixed(2) : '—');
            updates.set(up, 'textContent', rate ? (rate.tx / 1e6).toFixed(2) : '—');
            if (realtime) {
                updates.set(note, 'textContent', device ? device + (rate ? ' · 每 3 秒更新' : ' · 等待实时采样') :
                    choice ? choice + ' · 未连接' : '上游接口未连接');
            } else {
                const t = series.covered;
                const label = choice ? choice + (device ? ' · ' : ' · 未连接 · ') : '';
                updates.set(note, 'textContent', label + (t ? '已采样 ' + (t < 60 ? Math.round(t) + ' 秒' : Math.round(t / 60) + ' 分钟') +
                    ' · 重启后重新累计' : '暂无历史样本'));
            }
            plot(canvas, series.bins, realtime ? '−3 分钟' : '−' + hours + ' 小时');
        }
        function refresh() {
            if (hours || !live) return;
            if (pending) return pending;
            const selected = live;
            pending = L.resolveDefault(getCounters('interface', device), []).then(rows => {
                if (live !== selected) return;
                pending = null;
                live.accept(rows, seconds());
                if (!hours) draw();
            });
            return pending;
        }
        function refreshHistory() {
            if (!hours || !source) return;
            if (historyRequest) return historyRequest;
            const task = L.resolveDefault(getHistory(source), null).then(rows => {
                if (historyRequest !== task) return;
                historyRequest = null;
                if (!Array.isArray(rows)) return;
                history = rows.filter(row => Array.isArray(row) && row.length === 4 && row.every(Number.isFinite) &&
                    row[1] > 0 && row[1] <= 125 && row[2] >= 0 && row[3] >= 0)
                    .map(([end, dt, rx, tx]) => ({ end, dt, rx, tx }));
                if (hours) draw();
            });
            historyRequest = task;
            return task;
        }
        function applySelection() {
            const at = seconds();
            const iface = choice ? networks.find(n => n.up && (n.l3_device || n.device) === choice) : upstream;
            const entry = inventory?.[choice];
            const dev = choice ? (entry && !['down', 'lowerlayerdown', 'notpresent'].includes(entry.state) ? choice : '') :
                (iface?.up && (iface.l3_device || iface.device) || '');
            const key = choice ? '@' + choice : (iface?.interface || '');
            const index = inventory?.[dev]?.ifindex;
            const start = Number.isFinite(iface?.uptime) ? at - iface.uptime : null;
            const rebooted = Number.isFinite(system.uptime) && system.uptime < uptime;
            const changed = dev !== device || key !== source || (ifindex != null && index != null && index !== ifindex) ||
                rebooted || (start != null && linkStart != null && start > linkStart + 3);
            const newHistory = key !== source || rebooted;
            device = dev;
            source = key;
            ifindex = index;
            linkStart = start;
            uptime = system.uptime || 0;
            if (newHistory) { historyRequest = null; history = []; }
            if (changed) {
                pending = null;
                live = dev ? liveSeries(hasBeenOnline ? at : start ?? -Infinity) : null;
                hasBeenOnline ||= !!dev;
            }
            // The live RPC draws every three seconds. An unchanged topology snapshot has no new samples.
            if (changed || hours || !live) draw();
            if (changed) refresh();
            if (newHistory) refreshHistory();
        }
        function updateOptions() {
            const labels = new Map();
            for (const net of networks) {
                const name = net.l3_device || net.device;
                if (net.up && name && !labels.has(name)) labels.set(name, net.interface);
            }
            const names = Object.keys(inventory).sort((a, b) =>
                Number(labels.has(b)) - Number(labels.has(a)) || a.localeCompare(b, undefined, { numeric: true }));
            const options = [['', '自动上游'], ...names.map(name =>
                [name, labels.has(name) ? name + ' · ' + labels.get(name).toUpperCase() : name])];
            if (choice && !Object.hasOwn(inventory, choice)) options.push([choice, choice + ' · 离线']);
            const signature = JSON.stringify(options);
            if (signature !== optionKey) {
                picker.replaceChildren(...options.map(([value, label]) => E('option', { value }, [label])));
                optionKey = signature;
            }
            updates.set(picker, 'value', choice);
        }
        picker.addEventListener('change', () => {
            choice = picker.value;
            try { window.localStorage.setItem(preference, choice); } catch (_) {}
            updateOptions();
            applySelection();
        });
        for (const h of [0, 1, 6, 24]) {
            const button = E('button', { type: 'button', 'data-hours': String(h), 'aria-pressed': String(h === hours) }, [h ? h + ' 小时' : '实时']);
            button.addEventListener('click', () => {
                if (hours === h) return;
                for (const item of ranges.children) item.setAttribute('aria-pressed', String(item === button));
                hours = h;
                draw();
                if (h) refreshHistory(); else refresh();
            });
            ranges.append(button);
        }
        const node = E('section', { class: 'ag-panel ag-glass ag-traffic' }, [
            E('div', { class: 'ag-card-head' }, [E('h2', {}, ['网络流量']), picker, ranges]),
            E('div', { class: 'ag-rates' }, [metric(downLabel, 'down', down), metric(upLabel, 'up', up)]),
            E('div', { class: 'ag-plot' }, [canvas]), note
        ]);
        const resize = new ResizeObserver(draw);
        resize.observe(canvas.parentElement);
        signal?.addEventListener('abort', () => resize.disconnect(), { once: true });
        window.addEventListener('apioai-appearance', draw, { signal });
        return {
            node, refresh, refreshHistory,
            select(iface, info, interfaces, devices) {
                upstream = iface;
                system = info;
                networks = interfaces;
                inventory = devices ?? inventory ?? Object.fromEntries(interfaces.filter(n => n.up && (n.l3_device || n.device))
                    .map(n => [n.l3_device || n.device, {}]));
                if (Number.isFinite(info.unixtime)) routerOffset = info.unixtime - seconds();
                updateOptions();
                applySelection();
            }
        };
    }
});
