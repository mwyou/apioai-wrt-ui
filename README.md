# apioai-wrt-ui

适用于使用 ucode LuCI 的 OpenWrt 和 ImmortalWrt。主包默认使用新拟物 **Neumorphism**，离线即可使用。三套可选风格在「系统 → 主题设置」按需下载和启用。各套界面共用网络接口、状态总览、插件功能和 APIOAI 标识。侧栏列出当前账号可访问的分组和二级入口，插件子页在右侧页签中切换。手机使用顶部导航。

## 界面预览

四张桌面图使用相同的演示数据，可以直接比较面板、文字和流量曲线。截图使用 v1.8.2，点击可查看原图。非商业转载按 CC BY-NC 4.0 署名，商品配图和广告使用须先取得书面授权。[图库使用说明](docs/screenshots/README.md)

| Neumorphism · 内置新拟物 | 梦幻 · 樱花蜜桃粉 |
| --- | --- |
| [![新拟物桌面总览，灰蓝浮雕卡片和紫色流量曲线](docs/screenshots/neumorphism-desktop.webp)](docs/screenshots/neumorphism-desktop.webp) | [![梦幻桌面总览，浅粉渐变和柔和的卡片阴影](docs/screenshots/dream-desktop.webp)](docs/screenshots/dream-desktop.webp) |
| **Liquid Glass · 液态玻璃** | **Glassmorphism · 玻璃拟态** |
| [![液态玻璃桌面总览，雪山湖泊壁纸透过磨砂卡片](docs/screenshots/liquid-glass-desktop.webp)](docs/screenshots/liquid-glass-desktop.webp) | [![玻璃拟态桌面总览，深墨蓝面板搭配香槟金曲线](docs/screenshots/glassmorphism-desktop.webp)](docs/screenshots/glassmorphism-desktop.webp) |

<details>
<summary>手机竖屏 · 四款风格</summary>

手机预览使用 390 像素宽的触控视口。向下滑动正文可以查看流量曲线和分组的网络接口。

| Neumorphism · 设备资源 | 梦幻 · 网络接口 |
| --- | --- |
| <a href="docs/screenshots/neumorphism-mobile.webp"><img src="docs/screenshots/neumorphism-mobile.webp" width="238" alt="新拟物手机总览中的设备信息、存储寿命和资源占用"></a> | <a href="docs/screenshots/dream-mobile.webp"><img src="docs/screenshots/dream-mobile.webp" width="238" alt="梦幻手机界面中纵向排列的网络接口"></a> |
| **Liquid Glass · 实时流量** | **Glassmorphism · 网络接口** |
| <a href="docs/screenshots/liquid-glass-mobile.webp"><img src="docs/screenshots/liquid-glass-mobile.webp" width="238" alt="液态玻璃手机界面的实时上下行曲线"></a> | <a href="docs/screenshots/glassmorphism-mobile.webp"><img src="docs/screenshots/glassmorphism-mobile.webp" width="238" alt="玻璃拟态手机界面的上游网关、DNS 和下游 DHCP 状态"></a> |

</details>

<details>
<summary>登录页 · 四款风格</summary>

| Neumorphism | 梦幻 |
| --- | --- |
| [![新拟物登录页，凸起的面板和内凹的输入框](docs/screenshots/neumorphism-login.webp)](docs/screenshots/neumorphism-login.webp) | [![梦幻登录页，粉色渐变背景与居中表单](docs/screenshots/dream-login.webp)](docs/screenshots/dream-login.webp) |
| **Liquid Glass** | **Glassmorphism** |
| [![液态玻璃登录页，湖面上的磨砂表单](docs/screenshots/liquid-glass-login.webp)](docs/screenshots/liquid-glass-login.webp) | [![玻璃拟态登录页，设备标识和金色登录按钮并排显示](docs/screenshots/glassmorphism-login.webp)](docs/screenshots/glassmorphism-login.webp) |

</details>

<details>
<summary>水滴动效、分层材质、主题设置和深色模式</summary>

| 拖动小水滴，使它与主水滴相连再分开 | 调整玻璃图层、折射宽度和底面起伏 |
| --- | --- |
| [![液态玻璃动图，小水滴随拖动靠近主水滴并再次分离](docs/screenshots/liquid-glass-droplets.webp)](docs/screenshots/liquid-glass-droplets.webp) | [![液态玻璃材质设置，左侧试样与右侧参数控件](docs/screenshots/liquid-glass-material.webp)](docs/screenshots/liquid-glass-material.webp) |
| **在同一处切换四款风格** | **新拟物的深色外观** |
| [![主题设置页上的四款风格、启用按钮和配色选项](docs/screenshots/theme-settings.webp)](docs/screenshots/theme-settings.webp) | [![深色新拟物总览，深灰浮雕卡片和浅紫流量曲线](docs/screenshots/neumorphism-dark.webp)](docs/screenshots/neumorphism-dark.webp) |

</details>

## 风格与导航

「服务」集中列出服务插件、VPN、管控、NAS 和终端入口。路由器按当前账号权限把菜单和插件页签随页面一起发送。总览退到后台后暂停主题的定时查询，回到前台按原周期恢复。

从侧栏或顶栏切页时，当前正文会保留到目标页面就绪，侧栏、顶栏、壁纸和玻璃外框持续显示。EasyTier、磁盘管理等拥有独立脚本的页面在右侧内容区使用自己的文档。离开页面会释放其轮询和事件监听，浏览器的前进和后退可恢复正文滚动位置。登录、退出和提交配置沿用 LuCI 的原生流程。

| 界面风格 | 默认外观 |
| --- | --- |
| **梦幻** | 原版樱花蜜桃粉、柔和渐变和玻璃卡片，沿用已有壁纸和浏览器偏好。 |
| **Liquid Glass** | 海青色透明面板，壁纸纹理的折射范围可从窄边扩展到整块卡片。按住并拖动时，接触点附近的轮廓和高光随手势弯曲，释放后逐渐回弹。 |
| **Glassmorphism** | 深墨蓝背景、香槟金柔光、中性玻璃面板与高光边缘。桌面登录页将设备标识和表单并排。 |
| **Neumorphism（内置）** | 灰蓝同色基底、左上柔光和紫罗兰强调色。卡片和按钮凸起，输入框与按下的控件内凹。 |

## 安装

从 [Releases](https://github.com/mwyou/apioai-wrt-ui/releases) 下载与你的包管理器对应的文件，并用同一版本的 `SHA256SUMS` 校验。APK 面向 25.12，IPK 面向使用 opkg 的 24.10。安装包为架构无关的 LuCI 资源。设备应已配置本发行版的软件源，以便安装缺少的 LuCI 依赖。

将下载的文件放到路由器 `/tmp`，在相应系统执行其中一行。

```sh
apk add --allow-untrusted /tmp/luci-theme-apioai-wrt-ui-*.apk
opkg install /tmp/luci-theme-apioai-wrt-ui_*.ipk
```

在 LuCI 原生的「系统 → 系统 → 语言和界面」选择 `apioai_wrt_ui`。项目内的风格统一在 **系统 → 主题设置 → apioai-wrt-ui** 管理。全新安装时只带 Neumorphism。点击其他风格的「下载」后，路由器从本项目对应版本的 GitHub Release 获取资源并校验 SHA-256。再点「启用」即可应用到管理后台和登录页。切换到另一套后可以卸载已下载的风格。主题切换和壁纸选择对整台路由器生效。配色、字体和深浅偏好保存在各浏览器。

从以梦幻为内置风格的按需下载版升级时，安装程序将原有梦幻配色保存在设备上，保留已选风格。已有的新拟物改用随主包更新的版本。所选下载包缺失时，登录页和管理后台会使用内置的新拟物。

## 外观和数据

「系统 → 主题设置」可调面板透明度（0–100%）、配色和浅深模式。梦幻、Liquid Glass 和 Glassmorphism 共用路由器壁纸库。点击「上传壁纸」可一次选择多张 JPG、PNG、WebP 或 AVIF，上传后点缩略图为当前风格应用。每款风格分别记住壁纸，手机、电脑和该风格的登录页使用同一选择。Neumorphism 使用基底色。可以随时切回内置背景，Liquid Glass 和 Glassmorphism 还可选择光学纹理或柔和渐变。「使用实色面板」优先于透明度滑块。Liquid Glass 在支持的 Chromium 浏览器里用 SVG 位移滤镜折射卡片和悬浮控件背后的画面。梦幻的默认登录壁纸位于 `/www/luci-static/apioai-wrt-ui/login-background.png`。

上传的图片由浏览器等比缩放至最长边 2560 像素，以 WebP 存入路由器的 `/etc/apioai-wallpapers/`。后台可从图库删除未被风格选用的图片。旧版存在浏览器内的壁纸会在管理员使用原浏览器打开主题设置时导入。该目录已列入 OpenWrt 保留配置升级的备份范围。

总览的存储寿命条随已用耐久度从绿渐变到黄、红。eMMC 的 A、B 两条分别显示芯片报告的磨损区间，实色到区间下限，斜纹延伸到上限。备用块单独显示正常、预警或紧急。支持 SMART 耐久度的硬盘按同一方向显示，厂商给出剩余百分比时也会保留原始读数。点击「检测」可重新读取，装有 mmc-utils 时会直接查询 eMMC 的 EXT_CSD。设备均无有效寿命读数时，整个区域和按钮自动隐藏。

总览的「设备资源」在 CPU、内存和系统存储下方显示硬件加速状态，每 3 秒更新。NPU 显示 RKNPU 各核心的平均使用率，GPU 读取驱动的忙碌率。Rockchip MPP 分别显示最忙的解码和编码引擎。启动服务会为尚未开启统计的 MPP 设置 1 秒采样窗口，保留已有设置。只有中断计数时显示近期活动。缺少读数的项目自动隐藏。

总览的「网络流量」默认显示当前上游的下载和上传速率，也可以选择局域网桥、USB 网卡等接口，查看该接口的接收 RX 和发送 TX。用有线电脑经手机共享上网时，电脑下载对应手机上游的 RX 和有线物理口的 TX。网桥 `br-lan` 显示内核在网桥自身统计到的流量。启用流量卸载时，部分转发可能绕过网桥，测速可查看实际收发数据的物理接口。当前浏览器会记住所选接口。

实时曲线显示最近 3 分钟，每 3 秒更新一次。1、6、24 小时视图显示所选接口的分钟历史和按采样时间加权的平均速率。历史保存在 `/tmp/apioai-traffic`，重启后重新统计。升级到支持接口选择的版本后开始积累各接口历史，原有上游历史仍可在「自动上游」查看。

总览的网络接口分为 WAN、LAN 和其他服务口三列。WAN 列显示出口运营商、上游网关和 DNS，LAN 列显示下游 DHCP 状态。Docker 网桥和 TUN 等服务接口随设备出现或移除，点击接口可查看实际设备名和 IPv4、IPv6 地址。OECWRT 还会显示主路由／旁路由状态及有线旁路上联。总览保留设备与固件、内存、存储、物理端口、DHCP 租约和已安装插件的状态。主题界面使用简体中文，原生菜单和插件保留 LuCI 当前的界面语言。

打开总览后，路由器绑定当前 WAN，直连阿里公共 DNS 和 IPIP 的出口查询服务，必要时再直连 IP.SB。仅在上联网卡收到该次 HTTPS 连接的握手回复后才采用结果。直连失败或无法核对时显示「暂未识别」。换上联或重连后立即重新检测。稳定连接下，成功结果缓存 15 分钟，失败约 2 分钟后重试。移动、联通、电信和广电的标识随主题安装，其他网络显示通用地球图标。[IPIP](https://www.ipip.net/myip.html) · [IP.SB](https://ip.sb/api/)

「实时信息」的负载、带宽和连接图使用 LuCI 原生采样。曲线和统计项使用相同的颜色，调整窗口大小后可继续查看完整的时间范围。

表单的单选、多选、分组操作按钮和可编辑建议列表支持键盘与触屏。原生选择框在支持自定义选项面板的浏览器中使用主题配色。EasyTier 的状态、配置、日志及弹窗随 LuCI 外观切换。

桌面总览将设备与存储、内存与物理端口、上游网络与 UPnP 分别并排显示。「物理端口」结合 LuCI 的内置端口和内核已识别的 USB 以太网设备，手机启用 USB 共享后可看到对应网卡。物理端口和上游接口在卡片内居中，超过宽度时可左右滑动。UPnP 映射可上下滚动，DHCP 租约独占一行。窄屏按相同的明细顺序显示单列。

四款风格的右侧共用一个圆角外框。顶栏和边框连成一体，页签居中，正文在内侧圆角区域独立滚动。新拟物用内凹阴影勾勒开口，Liquid Glass 为边框和内侧基板分别绘制折射。系统设置、状态路由的 IPv4／IPv6、DHCP 的页面级标签和 Docker 子页均可从顶栏切换。包含多个独立设置区的页面和弹窗在各自区域内切换选项。手机空间较小时，页签在顶栏第二行居中并支持横向滑动。

启用 Liquid Glass 后，「系统 → 主题设置 → 水滴玻璃」可试按和拖动圆形、胶囊或面板。拖近小水滴，两滴共用一条连续的外轮廓。拉开时中间逐渐收细，最终形成两滴。拖动边缘只拉伸接触处，松手后沿屏幕平面回弹。清透与磨砂、折射强度、折射宽度、回弹力度、圆角、背景对比和文字清晰度均可调。导航、按钮、卡片和滑块可分别启用效果。设置保存在当前浏览器。系统启用「减弱动态效果」时，控件保持静止。交互参考 [StyleKit 的 Liquid Glass 演示](https://www.stylekit.top/styles/liquid-glass/showcase)。

Liquid Glass 的默认壁纸「雪山湖泊」随风格包下载。「清透」的浅色默认透明度为 96%，深色为 92%。面板透明度调到 100% 时，壁纸原色透过面板，边缘保留高光。折射强度可调 0–300%，默认 85%。折射宽度默认 20%，调到 100% 时覆盖整块玻璃。「底面起伏」从 0% 的平滑底面逐渐过渡到 100% 的压花效果，同一条背景线会随各处坡度向不同方向弯折。文字和图标在玻璃表面绘制。磨砂随拖出的边缘延展。总览的流量时段支持横向拖动，移出轨道可以继续拖，松手选择最近的时段。

Liquid Glass 的右侧顶栏和四周边框由同一层玻璃绘制，侧栏沿用这层材质。右侧基板填满框内的圆角开口，正文在开口内独立滚动。「水滴玻璃 → 调整图层」可分别设置右侧基板、边框与顶栏及侧栏、导航按钮（顶栏与侧栏）、右侧内容卡片、内容区浮动控件、弹窗与弹出菜单。选择「按层级」时，基板默认清透，往前各层的磨砂半径依次为 4、8、12、16、22 px。各层可自行选择清透或磨砂，调整透明度、磨砂半径（0–32 px）、折射和底面起伏。「恢复本层默认」会恢复该层随全局设置变化的默认值。防火墙规则、原生表单等内容区块沿用内容卡片的材质。

四款风格均可在「系统 → 主题设置 → 界面字体」选用系统字体、指定本机字体，或导入 WOFF2、WOFF、TTF、OTF。「字体颜色」提供取色器与十六进制输入，浅色和深色模式可分别设定，点击「恢复默认」即可重新使用当前风格的文字配色。「字体粗细」可选跟随主题、常规（400）或加粗（700）。每款风格分别在当前浏览器保存这些偏好。Neumorphism 的基底色控制背景、浮雕卡片和阴影，浅色与深色模式可分别保存。强调色单独控制按钮和选中态。

四款风格默认使用内置思源黑体简体中文版。浏览器从路由器读取 Adobe 2.005 版的原始可变 WOFF2（7.35 MiB），字体许可证随包提供。也可以选择「苹方（本机优先）」调用浏览设备已有的苹方。[Adobe 思源黑体](https://github.com/adobe-fonts/source-han-sans/releases/tag/2.005R) · [随包字体许可证](root/www/luci-static/apioai-wrt-ui/fonts/Source-Han-Sans-LICENSE.txt)

「水滴玻璃 → 增强文字清晰度」默认开启。跟随主题时，菜单和辅助文字使用 550 字重。在支持 SVG 背景滤镜的 Chromium 中，导航与总览卡片按背后每个像素的亮度调整明暗，其他浏览器使用半透明衬底。自选字体颜色只着色于文字字形。将透明度从 96% 升到 100% 时，衬底逐渐淡出，文字靠字缘阴影保持可读。窄高光和暗边沿着圆角分布。[Meet Liquid Glass](https://developer.apple.com/videos/play/wwdc2025/219/)

<details><summary>雪山湖泊壁纸的生成记录</summary>

项目使用内置 ImageGen 生成 [alpine-lake.webp](styles/liquid-glass/alpine-lake.webp)，提示词如下。

> Photorealistic-natural. Wide 16:9 desktop wallpaper, a clear alpine glacial lake in early morning. Jagged pale limestone and a few snow ribbons reflected in crisp, fine teal ripples, diagonal shoreline, clear blue sky. Natural daylight, medium-light exposure, subtle cyan and jade with deep slate accents. Fine spatial detail in the middle for transparent glass UI to refract. Edge-to-edge landscape photograph with no people, text, frames, graphics or UI.

</details>

## 加入固件

在 OpenWrt 或 ImmortalWrt 源码／SDK 中，将仓库克隆到 `package/luci-theme-apioai-wrt-ui`，准备好 LuCI feed 后编译。

```sh
git clone https://github.com/mwyou/apioai-wrt-ui package/luci-theme-apioai-wrt-ui
make menuconfig
make package/luci-theme-apioai-wrt-ui/compile V=s
```

在 `LuCI → Themes` 中选择主题。发布工作流使用官方 OpenWrt SDK 构建 IPK 和 APK，根据与 Makefile 版本一致的 Git 标签发布安装包与校验清单。

## 商业使用与授权

从 v1.9.0 起，四款风格中标注非商业许可的外观代码可供个人和社区免费使用、修改和分享。商家预装到待售路由器、捆绑收费固件、随付费刷机服务交付，即使主题单独标价为零，也须事先取得书面授权。[外观代码许可](LICENSES/LicenseRef-APIOAI-NC-1.0.txt) · [申请商业授权](https://github.com/mwyou/apioai-wrt-ui/issues/new)

图库截图和动图用于商品或广告，以及使用 APIOAI 标识为店铺、产品或服务做宣传，须另获书面授权。社区评测可以如实提及项目名。[图库使用说明](docs/screenshots/README.md) · [品牌规则与文件授权范围](LICENSE)

v1.9.0 更新了授权和打包。这五个样式表的外观实现已随 v1.8.2 发布，任何人仍可按原 GPL 许可使用已有实现，包括商业预装。后续新增且仅按非商业许可发布的外观代码，商用须另获授权。LuCI 集成代码使用 GPL-2.0-only，Bootstrap Icons 使用 MIT，思源黑体使用 OFL-1.1。[v1.8.2 原始许可](https://github.com/mwyou/apioai-wrt-ui/blob/v1.8.2/LICENSE) · [GPL-2.0-only 全文](LICENSES/GPL-2.0-only.txt)

运营商标识取自各自官网的站点图标，仅用于标识查询结果。[中国移动](https://www.10086.cn/favicon.ico) · [中国联通](https://www.10010.com/favicon.ico) · [中国电信](https://www.189.cn/favicon.ico) · [中国广电](https://www.10099.com.cn/favicon.ico)
