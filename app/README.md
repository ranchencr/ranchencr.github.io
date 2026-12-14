# 在路上 · iPhone app 原型

用 Capacitor 把网站包成 iOS app。网站的文字、地图、字体都打包在 app 里（约 1.6 MB），照片不打包，从网站的图床按需加载并留在手机缓存里。所以 app 很小，打开很快，更新照片不用重新发版。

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
