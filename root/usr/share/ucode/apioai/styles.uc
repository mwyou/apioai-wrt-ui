import * as fs from 'fs';
import { cursor } from 'uci';

export const names = { dream: '梦幻', 'liquid-glass': 'Liquid Glass', glassmorphism: 'Glassmorphism', neumorphism: 'Neumorphism' };
export const base = '/www/luci-static/apioai-wrt-ui/styles/';

export function installed(id) {
    if (!exists(names, id) || id == 'dream') return null;
    let revision = trim(fs.readfile(base + id + '/current', 80) || '');
    if (!match(revision, /^[0-9a-f]{64}$/)) return null;
    let dir = base + id + '/' + revision + '/';
    if (!fs.access(dir + 'theme.css') ||
        (id != 'neumorphism' && !fs.access(dir + 'optical-glass.webp')) ||
        (id == 'liquid-glass' && !fs.access(dir + 'optics.js'))) return null;
    return revision;
};

export function active() {
    let id = cursor().get('apioai_style', 'main', 'active') || 'dream';
    let revision = installed(id);
    if (!revision) return { id: 'dream', name: names.dream, design: 'apioai-wrt-ui' };
    return { id, name: names[id], design: 'apioai-' + id, path: 'styles/' + id + '/' + revision,
        material: id == 'liquid-glass' && fs.access(base + id + '/' + revision + '/material.js'),
        landscape: id == 'liquid-glass' && fs.access(base + id + '/' + revision + '/alpine-lake.webp') };
};
