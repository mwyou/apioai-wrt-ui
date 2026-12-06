import * as fs from 'fs';
import { active, installed, base } from 'apioai.styles';

const directory = '/etc/apioai-wallpapers/';
const styles = ['dream', 'liquid-glass', 'glassmorphism'];
const manifest = directory + 'library.json';
const imageId = /^[0-9a-f]{64}$/;

function state() {
    const raw = fs.readfile(manifest);
    if (raw == null && !fs.access(manifest)) return { items: {}, selected: {} };
    const data = json(raw);
    if (type(data.items) != 'object' || type(data.selected) != 'object') die('壁纸库索引读取失败。');
    return data;
};

function presets() {
    let items = {};
    const dream = '/www/luci-static/apioai-wrt-ui/login-background.png';
    if (fs.access(dream)) items['dream-image'] = { name: '赤沙方碑', path: dream, mime: 'image/png' };
    const liquid = installed('liquid-glass'), glass = installed('glassmorphism');
    if (liquid && fs.access(base + 'liquid-glass/' + liquid + '/alpine-lake.webp'))
        items['alpine-image'] = { name: '雪山湖泊', path: base + 'liquid-glass/' + liquid + '/alpine-lake.webp' };
    if (liquid || glass)
        items['optical-image'] = { name: '光学纹理', path: base + (liquid ? 'liquid-glass/' + liquid : 'glassmorphism/' + glass) + '/optical-glass.webp' };
    return items;
};
function asset(data, id) {
    if (type(id) != 'string') return null;
    if (!match(id, imageId)) return presets()[id];
    if (exists(data.items, id)) return { name: data.items[id], path: directory + id + '.webp' };
    return null;
};
function validMode(style, id) {
    return id == 'gradient' || (style != 'dream' && id == 'optical') || (style == 'liquid-glass' && id == 'alpine');
};
export function selection(style) {
    if (index(styles, style) < 0) return {};
    try {
        const data = state(), id = data.selected[style];
        if (validMode(style, id)) return { choice: id };
        const image = id && asset(data, id);
        if (image) return { choice: id, image: true,
            media: match(id, imageId) ? null : substr(image.path, length('/www/luci-static/apioai-wrt-ui/')) };
    } catch (e) {}
    return {};
};
function listing(data) {
    const items = [];
    for (let id, info in presets()) push(items, { id, name: info.name, builtin: true });
    for (let id, name in data.items) push(items, { id, name });
    return { items, selected: data.selected };
};
function reply(http, value, code) {
    http.status(code || 200);
    http.prepare_content('application/json');
    http.header('Cache-Control', 'no-store');
    http.write_json(value);
};
export function list(env) { reply(env.http, listing(state())); };

function sendImage(http, image, cache, etag) {
    const file = image && fs.open(image.path, 'r');
    if (!file) { http.status(404, 'Not Found'); http.close(); return; }
    http.header('Cache-Control', cache);
    if (etag) {
        http.header('ETag', etag);
        if (index(split(http.getenv('HTTP_IF_NONE_MATCH') || '', /\s*,\s*/), etag) >= 0) {
            file.close(); http.status(304, 'Not Modified'); http.close(); return;
        }
    }
    http.prepare_content(image.mime || 'image/webp');
    let chunk;
    while (length(chunk = file.read(65536))) http.write(chunk);
    file.close();
};
export function thumbnail(env) { sendImage(env.http, asset(state(), env.http.formvalue('id')), 'private, max-age=3600'); };
// Login is public. Serve only the wallpaper actually displayed by the active style.
export function current(env) {
    const style = active().id, data = state(), id = env.http.formvalue('id');
    const image = id && index(styles, style) >= 0 && data.selected[style] == id ? asset(data, id) : null;
    // Check the current selection even when the browser already has the image.
    const uploaded = image && match(id, imageId);
    sendImage(env.http, image, uploaded ? 'private, max-age=300' : 'private, no-cache', uploaded ? '"' + id + '"' : null);
};

function receive(http, data) {
    const fd = http.formvalue('image')?.fd;
    if (!fd || !fd.seek(0, 2) || fd.tell() > 8 * 1024 * 1024) die('请选择转换后小于 8 MiB 的图片。');
    fd.seek(0);
    const blob = fd.read('all');
    const bytes = length(blob);
    if (bytes < 20 || substr(blob, 0, 4) != 'RIFF' || substr(blob, 8, 4) != 'WEBP' ||
        index(['VP8 ', 'VP8L', 'VP8X'], substr(blob, 12, 4)) < 0 ||
        ord(blob, 4) + 256 * ord(blob, 5) + 65536 * ord(blob, 6) + 16777216 * ord(blob, 7) != bytes - 8)
        die('无法读取这张 WebP 图片。');
    const label = http.formvalue('name');
    if (type(label) != 'string' || !length(trim(label)) || length(label) > 255) die('壁纸名称无效。');
    const staged = directory + '.image.new';
    if (fs.writefile(staged, blob) != bytes) { fs.unlink(staged); die('保存壁纸失败，请检查可用空间。'); }
    const hash = fs.popen('sha256sum /etc/apioai-wallpapers/.image.new', 'r');
    const id = hash ? split(hash.read('line') || '', ' ')[0] : '';
    if (!hash || hash.close() != 0 || !match(id, imageId)) { fs.unlink(staged); die('壁纸校验失败。'); }
    if (fs.access(directory + id + '.webp')) fs.unlink(staged);
    else if (!fs.rename(staged, directory + id + '.webp')) { fs.unlink(staged); die('保存图片失败。'); }
    data.items[id] ??= trim(label);
    return id;
};
export function change(env) {
    const http = env.http;
    if (!env.ubus.call('session', 'access', { ubus_rpc_session: env.ctx.authsession, scope: 'apioai-wallpapers',
        object: 'library', function: 'manage' })?.access) {
        reply(http, {error: '当前账号没有管理壁纸的权限。'}, 403); return;
    }
    const lock = fs.open('/var/lock/apioai-wallpapers.lock', 'a');
    if (!lock || !lock.lock('x')) { reply(http, {error: '无法打开壁纸库。'}, 503); return; }
    let data, id = http.formvalue('id'), op = http.formvalue('operation'), style = http.formvalue('style');
    try {
        if (index(styles, style) < 0) die('这个风格不使用壁纸。');
        if (!fs.access(directory) && !fs.mkdir(directory, 0700)) die('无法创建壁纸目录。');
        data = state();
        if (op == 'upload' || op == 'import') {
            id = receive(http, data);
            if (op == 'import' && http.formvalue('used') == '1' && !exists(data.selected, style)) data.selected[style] = id;
        } else if (op == 'select') {
            if (!validMode(style, id) && !asset(data, id)) die('所选壁纸已不存在。');
            data.selected[style] = id;
        } else if (op == 'reset') {
            delete data.selected[style];
        } else if (op == 'remove') {
            if (type(id) != 'string' || !match(id, imageId) || !exists(data.items, id)) die('这张壁纸无法删除。');
            for (let s in styles) if (data.selected[s] == id) die('请先为使用这张壁纸的风格选择其他背景。');
            delete data.items[id];
        } else die('未知操作。');
        const encoded = sprintf('%J', data), temp = manifest + '.new';
        if (fs.writefile(temp, encoded) != length(encoded) || !fs.rename(temp, manifest)) {
            fs.unlink(temp); die('壁纸设置未能保存，请检查可用空间。');
        }
        if (op == 'remove') fs.unlink(directory + id + '.webp');
        reply(http, listing(data));
    } catch (e) { reply(http, {error: e.message || '壁纸操作失败。'}, 400); }
    lock.close();
};
