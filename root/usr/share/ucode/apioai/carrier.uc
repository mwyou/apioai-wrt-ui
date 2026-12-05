import * as fs from 'fs';
import { connect } from 'ubus';

let sock;

// Choose the lowest-metric main-table default on a real uplink. netifd also
// reports bridges, VLANs and PPPoE, which need their L3 device for binding.
function uplink() {
    let net = connect()?.call('network.interface', 'dump')?.interface || [];
    let best = [null, null];
    for (let iface in net) {
        let dev = iface.l3_device || iface.device;
        if (!iface.up || !match(dev || '', /^[A-Za-z0-9_.-]{1,15}$/)) continue;
        let path = '/sys/class/net/' + dev;
        let kind = trim(fs.readfile(path + '/type') || '');
        if ((kind != '1' && !(kind == '512' && iface.proto == 'pppoe')) || fs.stat(path + '/tun_flags')) continue;
        for (let route in (iface.route || [])) {
            let family = route.target == '0.0.0.0' ? 0 : route.target == '::' ? 1 : -1;
            if (family < 0 || +route.mask != 0 || !(route.table in [null, 0, '0', 254, '254', 'main'])) continue;
            let metric = int(route.metric ?? iface.metric ?? 0);
            if (!best[family] || metric < best[family].metric)
                best[family] = { dev, metric, v6: family == 1 };
        }
    }
    return best[0] || best[1];
}

function address(text) {
    let bytes = type(text) == 'string' ? iptoarr(text) : null;
    return bytes ? arrtoip(bytes) : null;
}

// A proxy can return a valid TLS response through a different connection.
// Observe only the SYN-ACK for our own source port on the chosen WAN.
// The kernel copies just the IP header; payloads are never delivered.
function handshake(link, peer, port) {
    let rules = [];
    // Classic socket-filter instructions, operating on a datagram's IP header.
    const loadByte = 0x30, loadWord = 0x20, loadAtX = 0x40, equal = 0x15, ret = 0x06;
    function expect(op, offset, value) {
        push(rules, [op, 0, 0, offset], [equal, 1, 0, value], [ret, 0, 0, 0]);
    }
    expect(loadWord, 0xfffff004, sock.PACKET_HOST); // Linux SKF_AD_PKTTYPE
    expect(loadByte, link.v6 ? 6 : 9, 6); // next header / protocol is TCP
    let bytes = iptoarr(peer);
    for (let i = 0; i < length(bytes); i += 4) {
        let word = bytes[i] * 16777216 + bytes[i+1] * 65536 + bytes[i+2] * 256 + bytes[i+3];
        expect(loadWord, (link.v6 ? 8 : 12) + i, word);
    }
    // X points to TCP: fixed IPv6 header, or the actual IPv4 header length.
    push(rules, link.v6 ? [0x01, 0, 0, 40] : [0xb1, 0, 0, 0]);
    expect(loadAtX, 0, 443 * 65536 + port);
    push(rules, [0x50, 0, 0, 13], [0x54, 0, 0, 0x17], [equal, 1, 0, 0x12], [ret, 0, 0, 0],
        [ret, 0, 0, link.v6 ? 40 : 20]);

    let listener = sock.create(sock.AF_PACKET, sock.SOCK_DGRAM, 0);
    if (!listener) return null;
    // Protocol zero prevents the socket receiving anything before the filter is installed.
    if (!listener.setopt(sock.SOL_SOCKET, sock.SO_ATTACH_FILTER, { filter: rules }) ||
        !listener.bind({ family: sock.AF_PACKET, interface: link.dev, protocol: link.v6 ? 0x86dd : 0x0800, address: '' })) {
        listener.close();
        return null;
    }
    return listener;
}

function directJSON(link, host, ip, path, timeout) {
    if (timeout < 1) return null;
    // A connected datagram socket asks Linux for a usable source without sending a packet.
    let route = sock.create(link.v6 ? sock.AF_INET6 : sock.AF_INET, sock.SOCK_DGRAM, 0);
    if (!route) return null;
    let local = route.setopt(sock.SOL_SOCKET, sock.SO_BINDTODEVICE, link.dev) &&
        route.connect({ address: ip, port: 443 }) && route.sockname();
    route.close();
    let source = address(local?.address), port = local?.port;
    if (!source || !port) return null;
    let listener = handshake(link, ip, port);
    if (!listener) return null;
    // host and path are constants, dev is allow-listed above and ip has been
    // normalized with inet_pton/ntop. No DNS, proxy environment or curlrc is used.
    let target = link.v6 ? '[' + ip + ']' : ip;
    let cmd = "/sbin/start-stop-daemon -S -p /dev/null -c 65534:65534 -x /usr/bin/curl -- -qfs --noproxy '*' " +
        (link.v6 ? '-6 ' : '-4 ') + "--local-port " + port + " --interface 'ifhost!" + link.dev + "!" + source + "' --resolve '" + host + ":443:" + target +
        "' --proto '=https' --connect-timeout 2 --max-time " + timeout + " --max-filesize 8192 " +
        "-A apioai-wrt-ui -w '\\n%{local_ip} %{local_port} %{remote_ip}' 'https://" + host + path + "' 2>/dev/null";
    let pipe = fs.popen(cmd, 'r');
    let raw = pipe?.read(8500);
    let status = pipe?.close();
    let header = listener.recv(40, sock.MSG_DONTWAIT);
    listener.close();
    if (status != 0 || !header || !raw || length(raw) >= 8500) return null;
    let lines = split(raw, '\n'), tuple = split(pop(lines), ' ');
    let dest = [];
    for (let i = link.v6 ? 24 : 16; i < length(header); i++) push(dest, ord(header, i));
    if (length(tuple) != 3 || int(tuple[1]) != port || address(tuple[0]) != arrtoip(dest) || address(tuple[2]) != ip) return null;
    try { return json(join('\n', lines)); } catch (e) { return null; }
}

function serviceAddress(text, v6) {
    let a = type(text) == 'string' ? iptoarr(text) : null;
    if (!a || length(a) != (v6 ? 16 : 4)) return null;
    if (v6) return (a[0] & 0xe0) == 0x20 ? arrtoip(a) : null;
    if (a[0] == 0 || a[0] == 10 || a[0] == 127 || a[0] >= 224 ||
        (a[0] == 169 && a[1] == 254) || (a[0] == 172 && a[1] >= 16 && a[1] <= 31) ||
        (a[0] == 192 && a[1] == 168) || (a[0] == 100 && a[1] >= 64 && a[1] <= 127) ||
        (a[0] == 198 && (a[1] == 18 || a[1] == 19))) return null;
    return arrtoip(a);
}

export function lookup() {
    let link = uplink();
    if (!link) return {};
    sock = require('socket');
    let deadline = time() + 7;
    for (let host in ['myip.ipip.net', 'api.ip.sb']) {
        let dns = directJSON(link, 'dns.alidns.com', link.v6 ? '2400:3200::1' : '223.5.5.5',
            '/resolve?name=' + host + '&type=' + (link.v6 ? 'AAAA' : 'A'), min(3, deadline - time()));
        if (dns?.Status !== 0) return {};
        let ip;
        for (let rr in (dns.Answer || [])) {
            if (rr.type == (link.v6 ? 28 : 1)) ip = serviceAddress(rr.data, link.v6);
            if (ip) break;
        }
        if (!ip) continue;
        let primary = host == 'myip.ipip.net';
        let data = directJSON(link, host, ip, primary ? '/json' : '/geoip', min(3, deadline - time()));
        if (!data) continue;
        let names = primary ? [data.ret == 'ok' ? data.data?.location?.[4] : null] :
            [data.isp, data.asn_organization, data.organization];
        let result = {};
        for (let name in names) {
            if (type(name) == 'string' && length(name) <= 200 && length(trim(name))) {
                result.organization = trim(name);
                break;
            }
        }
        if (!primary && type(data.asn) == 'int' && data.asn > 0 && data.asn <= 4294967295) result.asn = data.asn;
        if (length(result)) return result;
    }
    return {};
};

