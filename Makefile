include $(TOPDIR)/rules.mk

PKG_NAME:=luci-theme-apioai-wrt-ui
PKG_VERSION:=1.9.0
PKG_RELEASE:=1
PKG_LICENSE:=GPL-2.0-only LicenseRef-APIOAI-NC-1.0 LicenseRef-APIOAI-Brand MIT OFL-1.1
PKG_MAINTAINER:=mwyou

include $(INCLUDE_DIR)/package.mk

define Package/$(PKG_NAME)
  SECTION:=luci
  CATEGORY:=LuCI
  SUBMENU:=4. Themes
  TITLE:=APIOAI LuCI themes
  URL:=https://github.com/mwyou/apioai-wrt-ui
  DEPENDS:=+luci-base +luci-mod-status +rpcd-mod-file +ucode-mod-socket +curl +ca-bundle
  PKGARCH:=all
endef

define Build/Compile
endef

define Package/$(PKG_NAME)/conffiles
/etc/config/apioai_style
endef

define Package/$(PKG_NAME)/install
	$(INSTALL_DIR) $(1)
	$(CP) ./root/. $(1)/
	$(INSTALL_DIR) $(1)/usr/share/doc/$(PKG_NAME)/LICENSES
	$(INSTALL_DATA) ./LICENSE $(1)/usr/share/doc/$(PKG_NAME)/LICENSE
	$(INSTALL_DATA) ./LICENSES/*.txt $(1)/usr/share/doc/$(PKG_NAME)/LICENSES/
	$(INSTALL_DIR) $(1)/etc/rc.d
	$(LN) ../init.d/apioai-traffic $(1)/etc/rc.d/S98apioai-traffic
	$(LN) ../init.d/apioai-accelerators $(1)/etc/rc.d/S98apioai-accelerators
	chmod 0755 $(1)/etc/init.d/apioai-* $(1)/usr/libexec/apioai-traffic $(1)/usr/libexec/apioai-style-install $(1)/etc/uci-defaults/90-apioai-wrt-ui $(1)/usr/libexec/rpcd/apioai.*
endef

# Retain the former built-in palette before the package manager replaces it.
define Package/$(PKG_NAME)/preinst
#!/bin/sh
[ -z "$$IPKG_INSTROOT" ] || exit 0
catalog=/usr/share/apioai-wrt-ui/styles.json
media=/www/luci-static/apioai-wrt-ui
[ -r "$$catalog" ] && grep -q '"neumorphism":' "$$catalog" && [ -s "$$media/glass.css" ] || exit 0
set -e
parent="$$media/styles/dream"
mkdir -p "$$parent"
stage=$$(mktemp -d "$$parent/.upgrade.XXXXXX")
trap 'rm -f "$$stage/theme.css" "$$stage/current"; rmdir "$$stage"' EXIT
sed -n '/^:root {/,/^}/p; /^:root\[data-theme=.dark.\] {/,/^}/p' "$$media/glass.css" > "$$stage/theme.css"
grep -q -- '--page-background:' "$$stage/theme.css"
revision=$$(sha256sum "$$stage/theme.css" | cut -d' ' -f1)
mkdir -p "$$parent/$$revision"
mv -f "$$stage/theme.css" "$$parent/$$revision/theme.css"
printf '%s\n' "$$revision" > "$$stage/current"
mv -f "$$stage/current" "$$parent/current"
if [ "$$(uci -q get apioai_style.main.active)" = dream ]; then touch "$$parent/.keep-active"; fi
endef

define Package/$(PKG_NAME)/postinst
#!/bin/sh
[ -z "$${IPKG_INSTROOT}" ] || exit 0
[ ! -f /etc/uci-defaults/90-apioai-wrt-ui ] || /bin/sh /etc/uci-defaults/90-apioai-wrt-ui
rm -f /tmp/luci-indexcache.*
/etc/init.d/rpcd reload >/dev/null 2>&1 || true
/etc/init.d/apioai-traffic restart >/dev/null 2>&1 || true
/etc/init.d/apioai-accelerators start >/dev/null 2>&1 || true
exit 0
endef

define Package/$(PKG_NAME)/prerm
#!/bin/sh
[ -z "$${IPKG_INSTROOT}" ] && [ "$${PKG_UPGRADE}" != 1 ] || exit 0
/etc/init.d/apioai-traffic stop >/dev/null 2>&1 || true
/etc/init.d/apioai-accelerators stop >/dev/null 2>&1 || true
case "$$(uci -q get luci.main.mediaurlbase)" in
/luci-static/apioai-wrt-ui|/luci-static/apioai-liquid-glass|/luci-static/apioai-glassmorphism|/luci-static/apioai-neumorphism)
	for dir in /www/luci-static/bootstrap /www/luci-static/argon /www/luci-static/*; do
		name=$${dir##*/}
		case "$$name" in apioai-wrt-ui|apioai-liquid-glass|apioai-glassmorphism|apioai-neumorphism) continue;; esac
		[ -f "/usr/share/ucode/luci/template/themes/$$name/header.ut" ] || continue
		uci set "luci.main.mediaurlbase=/luci-static/$$name"
		break
	done
	;;
esac
uci -q delete luci.themes.apioai_wrt_ui
uci -q delete luci.themes.Apioai_Wrt_UI
uci -q delete luci.themes.Sweet_Dream
uci -q delete luci.themes.Liquid_Glass
uci -q delete luci.themes.Glassmorphism
uci -q delete luci.themes.Neumorphism
uci commit luci
rm -f /tmp/luci-indexcache.*
exit 0
endef

$(eval $(call BuildPackage,$(PKG_NAME)))
