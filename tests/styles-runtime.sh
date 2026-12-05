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
rpc() { printf '{"id":"%s"}' "${2:-dream}" | chroot "$guest" ucode /usr/libexec/rpcd/apioai.styles call "$1"; }
chroot "$guest" ucode /usr/libexec/rpcd/apioai.network list | jq -e 'has("carrier")'
chroot "$guest" ucode /usr/libexec/rpcd/apioai.network call carrier | jq -e '. == {}'
rpc list | jq -e '.current=="dream" and ([.items[]|select(.installed)|.id]==["dream"])'
rpc activate liquid-glass | jq -e '.error'
rpc install missing | jq -e '.error'
for id in liquid-glass glassmorphism neumorphism; do
    rpc install "$id" | jq -e --arg id "$id" '.items[]|select(.id==$id).installed'
    rpc activate "$id" | jq -e --arg id "$id" '.current==$id'
    rpc remove "$id" | jq -e '.error'
    rpc activate dream | jq -e '.current=="dream"'
    rpc remove "$id" | jq -e --arg id "$id" '.items[]|select(.id==$id)|.installed==false'
done
printf x | dd of="$guest/tmp/styles/apioai-liquid-glass.tar" bs=1 seek=600 conv=notrunc status=none
rpc install liquid-glass | jq -e '.error'
rpc list | jq -e '[.items[]|select(.installed)|.id]==["dream"]'
