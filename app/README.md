# 在路上 · iPhone app 原型

用户自己的旅行页：用和 Ran 网站同一套版式（写下的 / 看见的 / 去过的 / 关于），内容是用户自己的。

- 打开就是「我的页面」（mine.html），右下角 + 进入编辑（make.html）：从相册加照片、写一段、录一段声音
- 照片在手机上压成 640px / 1600px 两档 JPEG，读 EXIF 时间和 GPS，GPS 对到最近的城市（places.json，Natural Earth）
- 小人只做和用户内容有关的事：按去过的城市、季节、颜色、海拔挑场景（lib/mine.js 的 scenesFor）
- 可选栏目：「听见的」（录音），默认不显示，用户在编辑页勾选
- 不登录时全部存在本机；填了 lib/cloud-config.js 后可用邮箱验证码登录、同步到云，网站用 mine.html?u=页面地址 读取（cloud/schema.sql 建表）
- www 只有约 1.9 MB；Ran 网站的 index.html 被去掉数据后拷成 template.html 当版式

## 在自己的 iPhone 上跑起来（免费，不用付 99 美元）

需要：Mac 上装 Xcode（App Store 免费）、Node.js 24+、一根数据线。

```bash
cd app
npm install
npm run sync        # 把网站最新的 index.html 等拷进 app
npm run open        # 用 Xcode 打开工程
```

在 Xcode 里：左上选 App → Signing & Capabilities → Team 选你的 Apple ID（Personal Team）→ 顶部设备选你的 iPhone → ▶ 运行。
第一次要在 iPhone 的 设置 → 通用 → VPN 与设备管理 里信任自己。免费签名 7 天后需要重新运行一次。

## 网站更新后

`npm run sync` 再在 Xcode 里运行一次即可（只有文字/地图/版式改动才需要；照片自动跟着网站走）。

## 上架 App Store 前还差的

- Apple Developer Program（99 美元/年，需本人注册）
- 加一点网页做不到的功能，避免被 4.2「只是网站套壳」拒：比如离线收藏地点、系统分享、相册存图、新内容推送
- 隐私说明（不收集数据）、截图、审核备注
- 中国大陆区上架需要 App 备案（ICP），否则先只上大陆以外地区
