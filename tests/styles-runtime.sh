#!/usr/bin/env bash
# Exercise the installed ucode interpreter and RPC on a disposable native rootfs.
set -euo pipefail
packs=$1
guest=$(mktemp -d)
trap 'rm -rf "$guest"' EXIT
archive="$guest/rootfs.tar.gz"
curl -fsSL --retry 3 'https://downloads.immortalwrt.org/releases/25.12.2/targets/x86/64/immortalwrt-25.12.2-x86-64-generic-targz-rootfs.tar.gz' -o "$archive"
echo "3d3d29a0aff900dd868ee3b7c8387a07bf309506704b2e14b908d4869a1c9013  $archive" | sha256sum -c
tar -xzf "$archive" -C "$guest"
cp -a root/. "$guest/"
chmod 755 "$guest/usr/libexec/apioai-style-install"
mkdir -p "$guest/tmp/lock" "$guest/tmp/.uci" "$guest/tmp/styles" "$guest/dev"
test -e "$guest/dev/null" || mknod -m 666 "$guest/dev/null" c 1 3
cp "$packs"/*.tar "$guest/tmp/styles/"
# Supply the release files locally. The OEC network suite exercises the HTTPS transfer.
cat > "$guest/usr/bin/curl" <<'MOCK'
#!/bin/sh
while [ "$1" != "-o" ]; do shift; done
cp "/tmp/styles/${3##*/}" "$2"
MOCK
chmod 755 "$guest/usr/bin/curl"
for file in root/usr/share/ucode/luci/template/themes/apioai-wrt-ui/*.ut root/usr/share/ucode/luci/template/apioai/*.ut; do
    chroot "$guest" ucode -T -c -o /tmp/template.ucb "/${file#root/}"
done
chroot "$guest" ucode -e '
    import { navigation, route_view, page_view } from "apioai.navigation";
    function page(title, action) { return { title, action, satisfied: true }; }
    function group(title, children) { return { title, children, action: { type: "firstchild" }, satisfied: true }; }
    const admin = group("Admin", {
        system: group("System", { ttyd: group("Terminal", { config: page("Config", { type: "view", path: "ttyd/config" }) }), reboot: page("Reboot") }),
        nas: group("NAS", { samba4: page("Samba", { type: "view", path: "samba4" }) }),
        vpn: group("VPN", { secret: { title: "Hidden", satisfied: false } }),
        services: group("Services", { dockerman: page("Docker") })
    });
    const nav = navigation({ children: { admin } }, ["admin", "system", "ttyd", "config"], x => x);
    const services = filter(nav.groups, g => g.name == "services")[0];
    assert(services.selected && length(nav.groups) == 2);
    assert(join(",", sort(map(services.items, i => i.path))) == "admin/nas/samba4,admin/services/dockerman,admin/system/ttyd");
    assert(nav.tabs[0].path == "admin/system/ttyd/config" && nav.tabs[0].current == "page");
    assert(nav.tabs[0].partial && length(filter(services.items, i => i.partial)) == 2);
    delete admin.children.services;
    assert(length(filter(navigation({ children: { admin } }, [], x => x).groups, g => g.name == "services")) == 1);

    // The sidebar links to logs, while the dispatcher renders logs/syslog.
    const logs = page("System Log", { type: "alias", path: "admin/status/logs/syslog" });
    logs.children = {
        syslog: page("System Log", { type: "view", path: "status/syslog" }),
        dmesg: page("Kernel Log", { type: "view", path: "status/dmesg" })
    };
    admin.children.status = group("Status", { logs });
    const lognav = navigation({ children: { admin } }, ["admin", "status", "logs", "syslog"], x => x);
    const link = filter(lognav.groups, g => g.name == "status")[0].items[0];
    assert(link.path == "admin/status/logs" && link.partial);
    assert(length(lognav.tabs) == 2 && length(filter(lognav.tabs, t => t.partial)) == 2);
    assert(link.partial == "view");
    const form = page("Plugin", { type: "call", module: "luci.dispatcher", function: "invoke_cbi_action", parameters: ["plugin/config"] });
    const plug = group("Plugin", { config: form });
    admin.children.vpn.children.plug = plug;
    const pluginNav = navigation({ children: { admin } }, ["admin","vpn","plug","config"], x => x);
    const merged = filter(pluginNav.groups, g => g.name == "services")[0];
    assert(length(filter(merged.items, i => i.name == "plug" && i.partial == "document")) == 1);
    assert(pluginNav.tabs[0].partial == "document");
    assert(page_view({type: "view", path: "vendor/new-view"}) == "document:vendor/new-view");
    assert(!page_view({type: "function", function: "action_logout"}));
    assert(!page_view({type: "call", module: "other", function: "invoke_cbi_action"}));
    form.satisfied = false;
    assert(!route_view({children:{admin}}, plug, 0));
'
rpc() { printf '{"id":"%s"}' "${2:-neumorphism}" | chroot "$guest" ucode /usr/libexec/rpcd/apioai.styles call "$1"; }
chroot "$guest" ucode /usr/libexec/rpcd/apioai.network list | jq -e 'has("carrier")'
chroot "$guest" ucode /usr/libexec/rpcd/apioai.network call carrier | jq -e '. == {}'
rpc list | jq -e '.current=="neumorphism" and ([.items[]|select(.installed)|.id]==["neumorphism"])'
test -s "$guest/www/luci-static/apioai-wrt-ui/neumorphism.css"
rpc list | jq -e '[.items[]|select(.builtin)|.id]==["neumorphism"]'
rpc remove neumorphism | jq -e '.error'
rpc activate liquid-glass | jq -e '.error'
rpc install missing | jq -e '.error'
for id in dream liquid-glass glassmorphism; do
    rpc install "$id" | jq -e --arg id "$id" '.items[]|select(.id==$id).installed'
    rpc activate "$id" | jq -e --arg id "$id" '.current==$id'
    rpc remove "$id" | jq -e '.error'
    rpc activate neumorphism | jq -e '.current=="neumorphism"'
    rpc remove "$id" | jq -e --arg id "$id" '.items[]|select(.id==$id)|.installed==false'
done
# A missing downloaded style still renders the built-in offline.
rpc install dream >/dev/null
rpc activate dream | jq -e '.current=="dream"'
rm -f "$guest/www/luci-static/apioai-wrt-ui/styles/dream/current"
rpc list | jq -e '.current=="neumorphism"'
chroot "$guest" uci set apioai_style.main.active=invalid
chroot "$guest" uci commit apioai_style
rpc list | jq -e '.current=="neumorphism"'
printf x | dd of="$guest/tmp/styles/apioai-liquid-glass.tar" bs=1 seek=600 conv=notrunc status=none
rpc install liquid-glass | jq -e '.error'
rpc list | jq -e '[.items[]|select(.installed)|.id]==["neumorphism"]'
