import * as fs from 'fs';
import { cursor } from 'uci';

export const builtin = 'neumorphism';
export const names = { neumorphism: 'Neumorphism', dream: '梦幻', 'liquid-glass': 'Liquid Glass', glassmorphism: 'Glassmorphism' };
export const base = '/www/luci-static/apioai-wrt-ui/styles/';

export function installed(id) {
    if (!exists(names, id) || id == builtin) return null;
    let revision = trim(fs.readfile(base + id + '/current', 80) || '');
    if (!match(revision, /^[0-9a-f]{64}$/)) return null;
    let dir = base + id + '/' + revision + '/';
    if (!fs.access(dir + 'theme.css') ||
        (id != 'dream' && !fs.access(dir + 'optical-glass.webp')) ||
        (id == 'liquid-glass' && !fs.access(dir + 'optics.js'))) return null;
    return revision;
};

export function active() {
    let id = cursor().get('apioai_style', 'main', 'active') || builtin;
    let revision = installed(id);
    if (!revision) return { id: builtin, name: names[builtin], design: 'apioai-' + builtin };
    return { id, name: names[id], design: id == 'dream' ? 'apioai-wrt-ui' : 'apioai-' + id, path: 'styles/' + id + '/' + revision,
        material: id == 'liquid-glass' && fs.access(base + id + '/' + revision + '/material.js'),
        landscape: id == 'liquid-glass' && fs.access(base + id + '/' + revision + '/alpine-lake.webp') };
};
