include $(TOPDIR)/rules.mk

PKG_NAME:=luci-theme-apioai-wrt-ui
PKG_VERSION:=1.4.18
PKG_RELEASE:=1
PKG_LICENSE:=GPL-2.0-only
PKG_MAINTAINER:=mwyou

include $(INCLUDE_DIR)/package.mk

define Package/$(PKG_NAME)
  SECTION:=luci
  CATEGORY:=LuCI
  SUBMENU:=4. Themes
  TITLE:=APIOAI liquid glass theme
  URL:=https://github.com/mwyou/apioai-wrt-ui
  DEPENDS:=+luci-base +luci-mod-status +rpcd-mod-file +curl +ca-bundle
  PKGARCH:=all
endef

define Build/Compile
endef

define Package/$(PKG_NAME)/install
	$(INSTALL_DIR) $(1)
	$(CP) ./root/. $(1)/
	$(INSTALL_DIR) $(1)/etc/rc.d
	$(LN) ../init.d/apioai-traffic $(1)/etc/rc.d/S98apioai-traffic
	$(LN) ../init.d/apioai-accelerators $(1)/etc/rc.d/S98apioai-accelerators
	chmod 0755 $(1)/etc/init.d/apioai-* $(1)/usr/libexec/apioai-traffic $(1)/etc/uci-defaults/90-apioai-wrt-ui $(1)/usr/libexec/rpcd/apioai.*
endef

define Package/$(PKG_NAME)/postinst
#!/bin/sh
[ -z "$${IPKG_INSTROOT}" ] || exit 0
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
if [ "$$(uci -q get luci.main.mediaurlbase)" = /luci-static/apioai-wrt-ui ]; then
	for dir in /www/luci-static/bootstrap /www/luci-static/argon /www/luci-static/*; do
		name=$${dir##*/}
		[ "$$name" != apioai-wrt-ui ] && [ -f "/usr/share/ucode/luci/template/themes/$$name/header.ut" ] || continue
		uci set "luci.main.mediaurlbase=/luci-static/$$name"
		break
	done
fi
uci -q delete luci.themes.Apioai_Wrt_UI
uci commit luci
rm -f /tmp/luci-indexcache.*
exit 0
endef

$(eval $(call BuildPackage,$(PKG_NAME)))
