include $(TOPDIR)/rules.mk

PKG_NAME:=luci-theme-apioai-wrt-ui
PKG_VERSION:=1.4.20
PKG_RELEASE:=1
PKG_LICENSE:=GPL-2.0-only
PKG_MAINTAINER:=mwyou

include $(INCLUDE_DIR)/package.mk

define Package/$(PKG_NAME)
  SECTION:=luci
  CATEGORY:=LuCI
  SUBMENU:=4. Themes
  TITLE:=APIOAI LuCI themes
  URL:=https://github.com/mwyou/apioai-wrt-ui
  DEPENDS:=+luci-base +luci-mod-status +rpcd-mod-file +curl +ca-bundle
  PKGARCH:=all
endef

define Build/Compile
endef

define Package/$(PKG_NAME)/install
	$(INSTALL_DIR) $(1)
	$(CP) ./root/. $(1)/
	$(foreach design,apioai-liquid-glass apioai-glassmorphism apioai-neumorphism, \
		$(INSTALL_DIR) $(1)/usr/share/ucode/luci/template/themes/$(design); \
		$(foreach tpl,header footer sysauth, \
			$(LN) ../apioai-wrt-ui/$(tpl).ut $(1)/usr/share/ucode/luci/template/themes/$(design)/$(tpl).ut;))
	$(INSTALL_DIR) $(1)/etc/rc.d
	$(LN) ../init.d/apioai-traffic $(1)/etc/rc.d/S98apioai-traffic
	$(LN) ../init.d/apioai-accelerators $(1)/etc/rc.d/S98apioai-accelerators
	chmod 0755 $(1)/etc/init.d/apioai-* $(1)/usr/libexec/apioai-traffic $(1)/etc/uci-defaults/90-apioai-wrt-ui $(1)/usr/libexec/rpcd/apioai.*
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
