# apioai-wrt-ui

适用于使用 ucode LuCI 的 OpenWrt 和 ImmortalWrt。一个安装包提供四套可分别选择的 LuCI 界面。各套界面共用网络接口、状态总览、插件功能和 APIOAI 标识。侧栏列出当前账号可访问的分组和二级入口，插件子页在右侧页签中切换。手机使用顶部导航。

| 界面风格 | 默认外观 |
| --- | --- |
| **甜梦 · Sweet Dream** | 原版樱花蜜桃粉、柔和渐变和玻璃卡片，沿用已有壁纸和浏览器偏好。 |
| **Liquid Glass** | 海青与鼠尾草色、半透明导航与胶囊控件。曲面边缘折射背景，数字、表格和正文使用稳定纸面。 |
| **Glassmorphism** | 深墨蓝背景、香槟金柔光、中性玻璃面板与高光边缘。桌面登录页将设备标识和表单并排。 |
| **Neumorphism** | 灰蓝同色基底、左上柔光和紫罗兰强调色。卡片和按钮凸起，输入框与按下的控件内凹。 |

## 安装

从 [Releases](https://github.com/mwyou/apioai-wrt-ui/releases) 下载与你的包管理器对应的文件，并用同一版本的 `SHA256SUMS` 校验。APK 面向 25.12，IPK 面向使用 opkg 的 24.10。安装包为架构无关的 LuCI 资源。设备应已配置本发行版的软件源，以便安装缺少的 LuCI 依赖。

将下载的文件放到路由器 `/tmp`，在相应系统执行其中一行。

```sh
apk add --allow-untrusted /tmp/luci-theme-apioai-wrt-ui-*.apk
opkg install /tmp/luci-theme-apioai-wrt-ui_*.ipk
```

在「系统 → 主题设置 → 界面风格」选择 **甜梦**、**Liquid Glass**、**Glassmorphism** 或 **Neumorphism**，再点「保存并应用」。LuCI 原生的「系统 → 系统 → 语言和界面」使用注册名 `Sweet_Dream`、`Liquid_Glass`、`Glassmorphism`、`Neumorphism`。甜梦沿用原有目录、登录壁纸和浏览器偏好。下面的命令选择甜梦。

```sh
uci set luci.main.mediaurlbase='/luci-static/apioai-wrt-ui'
uci commit luci
```

## 外观和数据

「系统 → 主题设置」支持跟随系统、浅色、深色和自定义配色。每套外观分别保存其浏览器偏好。点「恢复默认」可恢复当前风格的强调色。Liquid Glass 和 Glassmorphism 可在「页面背景」切换内置光学纹理与柔和渐变，分别记住选择。Liquid Glass 在支持的 Chromium 浏览器里用 SVG 位移滤镜折射控件下方的背景，其他浏览器使用轻磨砂效果。两者均支持降低透明度。甜梦可以使用 `/www/luci-static/apioai-wrt-ui/login-background.png` 作为登录壁纸。

总览的存储寿命条随已用耐久度从绿渐变到黄、红。eMMC 的 A、B 两条分别显示芯片报告的磨损区间，实色到区间下限，斜纹延伸到上限。备用块单独显示正常、预警或紧急。支持 SMART 耐久度的硬盘按同一方向显示，厂商给出剩余百分比时也会保留原始读数。点击「检测」可重新读取，装有 mmc-utils 时会直接查询 eMMC 的 EXT_CSD。设备均无有效寿命读数时，整个区域和按钮自动隐藏。

总览的「设备资源」在 CPU、内存和系统存储下方显示硬件加速状态，每 3 秒更新。NPU 显示 RKNPU 各核心的平均使用率，GPU 读取驱动的忙碌率。Rockchip MPP 分别显示最忙的解码和编码引擎。启动服务会为尚未开启统计的 MPP 设置 1 秒采样窗口，保留已有设置。只有中断计数时显示近期活动。缺少读数的项目自动隐藏。

总览的「网络流量」默认显示当前上游的下载和上传速率，也可以选择局域网桥、USB 网卡等接口，查看该接口的接收 RX 和发送 TX。用有线电脑经手机共享上网时，电脑下载对应手机上游的 RX 和有线物理口的 TX。网桥 `br-lan` 显示内核在网桥自身统计到的流量。启用流量卸载时，部分转发可能绕过网桥，测速可查看实际收发数据的物理接口。当前浏览器会记住所选接口。

实时曲线显示最近 3 分钟，每 3 秒更新一次。1、6、24 小时视图显示所选接口的分钟历史和按采样时间加权的平均速率。历史保存在 `/tmp/apioai-traffic`，重启后重新统计。升级到支持接口选择的版本后开始积累各接口历史，原有上游历史仍可在「自动上游」查看。

总览的网络接口分为 WAN、LAN 和其他服务口三列。WAN 列显示出口运营商、上游网关和 DNS，LAN 列显示下游 DHCP 状态。Docker 网桥和 TUN 等服务接口随设备出现或移除，点击接口可查看实际设备名和 IPv4、IPv6 地址。OECWRT 还会显示主路由／旁路由状态及有线旁路上联。总览保留设备与固件、内存、存储、物理端口、DHCP 租约和已安装插件的状态。主题界面使用简体中文，原生菜单和插件保留 LuCI 当前的界面语言。

打开总览后，路由器通过 HTTPS 向 IP.SB 查询本次连接的公网出口。检测到默认上联切换或重连时自动重查。页面持续打开且上联稳定时，成功结果保留 15 分钟，查询失败显示「暂未识别」，约 2 分钟后重试。没有活动默认路由时显示「无上联」。使用手机共享时可以识别手机的公网出口，查询经过代理或 VPN 时可能显示代理出口所属网络。[IP.SB 接口说明](https://ip.sb/api/)

「实时信息」的负载、带宽和连接图使用 LuCI 原生采样。曲线和统计项使用相同的颜色，调整窗口大小后可继续查看完整的时间范围。

表单的单选、多选、分组操作按钮和可编辑建议列表支持键盘与触屏。原生选择框在支持自定义选项面板的浏览器中使用主题配色。OpenClash 默认配色和 EasyTier 的状态、配置、日志及弹窗随 LuCI 外观切换。

桌面总览将设备与存储、内存与物理端口、上游网络与 UPnP 分别并排显示。「物理端口」结合 LuCI 的内置端口和内核已识别的 USB 以太网设备，手机启用 USB 共享后可看到对应网卡。物理端口和上游接口在卡片内居中，超过宽度时可左右滑动。UPnP 映射可上下滚动，DHCP 租约独占一行。窄屏按相同的明细顺序显示单列。

顶栏沿用页面的背景渐变。桌面页签与左侧页名同高，居中显示。系统设置、状态路由的 IPv4／IPv6、DHCP 的页面级标签和 Docker 子页均可从顶栏切换。包含多个独立设置区的页面和弹窗在各自区域内切换选项。手机空间较小时，页签在顶栏第二行居中并支持横向滑动。

## 加入固件

在 OpenWrt 或 ImmortalWrt 源码／SDK 中，将仓库克隆到 `package/luci-theme-apioai-wrt-ui`，准备好 LuCI feed 后编译。

```sh
git clone https://github.com/mwyou/apioai-wrt-ui package/luci-theme-apioai-wrt-ui
make menuconfig
make package/luci-theme-apioai-wrt-ui/compile V=s
```

在 `LuCI → Themes` 中选择主题。发布工作流使用官方 OpenWrt SDK 构建 IPK 和 APK，根据与 Makefile 版本一致的 Git 标签发布安装包与校验清单。

代码采用 GPL-2.0-only。图标字体保留 Bootstrap Icons 的 MIT 许可。APIOAI 标识作为项目品牌素材提供。
