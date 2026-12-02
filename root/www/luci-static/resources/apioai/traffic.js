'use strict';
'require baseclass';
'require rpc';

const getCounters = rpc.declare({
    object: 'luci', method: 'getRealtimeStats', params: ['mode', 'device'], expect: { result: [] }
});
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

function plot(canvas, bins, axisLabel) {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const css = getComputedStyle(document.documentElement), ink = key => css.getPropertyValue(key).trim();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const c = canvas.getContext('2d');
    c.scale(ratio, ratio);
    const left = 38, right = width - 5, top = 8, bottom = height - 21;
    const peak = Math.max(1, ...bins.filter(b => b.t).map(b => Math.max(b.rx, b.tx) / b.t / 1e6));
    const magnitude = 10 ** Math.floor(Math.log10(peak)), ceil = Math.ceil(peak / magnitude) * magnitude;
    c.font = '10px sans-serif';
    c.fillStyle = ink('--muted');
    c.strokeStyle = ink('--chart-grid');
    c.setLineDash([2, 4]);
    for (const part of [0, 0.5, 1]) {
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
        let prev = null;
        c.strokeStyle = c.fillStyle = ink(color);
        c.lineWidth = 2;
        bins.forEach((bin, i) => {
            if (!bin.t) { prev = null; return; }
            const x = left + ((i + 0.5) / bins.length) * (right - left);
            const y = bottom - (bin[field] / bin.t / 1e6 / ceil) * (bottom - top);
            c.beginPath();
            if (prev) {
                c.moveTo(prev[0], prev[1]);
                c.lineTo(x, y);
                c.stroke();
            } else {
                c.arc(x, y, 1.8, 0, 2 * Math.PI);
                c.fill();
            }
            prev = [x, y];
        });
    }
}

return baseclass.extend({
    pollSeconds,
    chart() {
        let hours = 0, role = '', device = '', uptime = 0, history = [];
        let live = null, pending, routerOffset, linkStart, hasBeenOnline = false;
        const down = E('strong'), up = E('strong'), downLabel = E('span'), upLabel = E('span');
        const note = E('p', { class: 'ag-note' });
        const canvas = E('canvas', { role: 'img', 'aria-label': '当前上游接口的收发速率' });
        const ranges = E('div', { class: 'ag-segmented ag-periods', role: 'group', 'aria-label': '流量时间范围' });
        function metric(label, kind, value) {
            return E('div', {}, [E('small', {}, [E('b', { class: 'ag-key ag-' + kind }), label]),
                value, E('em', {}, ['Mbps'])]);
        }
        function draw() {
            const realtime = hours === 0;
            const data = realtime ? live?.read(seconds(), routerOffset) : null;
            const series = realtime ? windowRates(data?.records || [], data?.end || 0, liveSeconds, liveSeconds)
                : windowRates(history.filter(r => r.source === role), uptime, hours * 3600, 60);
            const rate = realtime ? data?.current : series.mean;
            downLabel.textContent = realtime ? '当前下载' : '平均下载';
            upLabel.textContent = realtime ? '当前上传' : '平均上传';
            down.textContent = rate ? (rate.rx / 1e6).toFixed(2) : '—';
            up.textContent = rate ? (rate.tx / 1e6).toFixed(2) : '—';
            if (realtime) {
                note.textContent = device ? device + (rate ? ' · 每 3 秒更新' : ' · 等待实时采样') : '上游接口未连接';
            } else {
                const t = series.covered;
                note.textContent = t ? '已采样 ' + (t < 60 ? Math.round(t) + ' 秒' : Math.round(t / 60) + ' 分钟') +
                    ' · 重启后重新累计' : '等待上游接口采样';
            }
            for (const button of ranges.children)
                button.setAttribute('aria-pressed', String(Number(button.dataset.hours) === hours));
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
        for (const h of [0, 1, 6, 24]) {
            const button = E('button', { type: 'button', 'data-hours': String(h) }, [h ? h + ' 小时' : '实时']);
            button.addEventListener('click', () => { hours = h; draw(); if (!h) refresh(); });
            ranges.append(button);
        }
        const node = E('section', { class: 'ag-panel ag-glass ag-traffic' }, [
            E('div', { class: 'ag-card-head' }, [E('h2', {}, ['网络流量']), ranges]),
            E('div', { class: 'ag-rates' }, [metric(downLabel, 'down', down), metric(upLabel, 'up', up)]),
            E('div', { class: 'ag-plot' }, [canvas]), note
        ]);
        new ResizeObserver(draw).observe(canvas.parentElement);
        window.addEventListener('apioai-appearance', draw);
        return {
            node, refresh,
            select(iface, info) {
                const at = seconds(), name = iface?.interface || '', dev = iface?.up && (iface.l3_device || iface.device) || '';
                const start = Number.isFinite(iface?.uptime) ? at - iface.uptime : null;
                if (Number.isFinite(info.unixtime)) routerOffset = info.unixtime - at;
                const changed = dev !== device || name !== role || (Number.isFinite(info.uptime) && info.uptime < uptime) ||
                    (start != null && linkStart != null && start > linkStart + 3);
                if (changed) {
                    pending = null;
                    live = dev ? liveSeries(hasBeenOnline ? at : start ?? -Infinity) : null;
                    hasBeenOnline ||= !!dev;
                }
                role = name;
                device = dev;
                linkStart = start;
                uptime = info.uptime || 0;
                draw();
                if (changed) refresh();
            },
            data(text) {
                history = String(text || '').trim().split('\n').map(line => {
                    const [end, dt, source, rx, tx] = line.trim().split(/\s+/);
                    return { end: Number(end), dt: Number(dt), source, rx: Number(rx), tx: Number(tx) };
                }).filter(r => r.source && Number.isFinite(r.end) && r.dt > 0 && r.dt <= 125 &&
                    r.rx >= 0 && r.tx >= 0 && Number.isFinite(r.rx + r.tx));
                if (hours) draw();
            }
        };
    }
});
