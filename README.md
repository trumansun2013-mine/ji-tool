# JI Tool — 在线图片与音频工具箱

纯前端工具站，所有处理都在浏览器本地完成，文件不上传服务器。通过页面广告变现，功能全部免费。

## 功能

| 工具 | 说明 |
| --- | --- |
| 图片压缩 | 画质可调、限制最大宽度、输出格式可选 |
| 格式互转 | PNG / JPEG / WebP / AVIF |
| 图片裁剪 | 拖拽框选、四角调整、预设比例、三分线 |
| 批量加水印 | 文字 / Logo、位置、透明度、旋转、平铺 |
| 纯色背景 | 预设尺寸、色板、随机色、渐变 |
| 音频播放 | 播放列表、倍速、A-B 循环 |

限制：单文件 200 MB，一次最多 50 个文件。

## 目录结构

```
index.html              入口页面（顶栏、导航、广告位、挂载点）
assets/styles.css       全部样式（深色主题、响应式）
js/app.js               hash 路由 + 页面渲染 + 广告挂载
js/ads.js               广告位配置与加载（Adsterra）
js/utils.js             DOM / 图片 / 下载 / Toast 等通用函数
js/premium.js           文件数量与体积限制（广告模式下全部放行）
js/imagebatch.js        批量处理、结果列表、ZIP 打包下载
js/zip.js               零依赖 ZIP 写入（存储模式）
js/tools/home.js        首页工具卡片
js/tools/compress.js    图片压缩
js/tools/convert.js     格式互转
js/tools/crop.js        图片裁剪
js/tools/watermark.js   批量加水印
js/tools/background.js  纯色 / 渐变背景生成
js/tools/audio.js       音频播放器
js/tools/about.js       关于页
src/worker.js           后端 API（授权校验 / 支付，当前未启用）
schema.sql              D1 授权码表（当前未启用）
wrangler.jsonc          Workers 配置
.assetsignore           不随站点发布的文件
```

## 本地运行

没有构建步骤，任意静态服务器即可（ES Module 需要 http 协议，不能直接双击打开）：

```bash
npx serve .
# 或
python3 -m http.server 8080
```

## 部署

推到 GitHub 后由 Workers Builds 自动部署，或本地执行：

```bash
npx wrangler deploy
```

`wrangler.jsonc` 已配置 `assets.directory = "."`、`run_worker_first: ["/api/*"]` 和 SPA 兜底路由。

## 接广告（Adsterra）

1. 在 Adsterra 后台添加站点 `jitool.stream`，等待审核通过
2. 创建广告单元：
   - **Banner** → 复制 key（32 位字符串）
   - **Social Bar** → 复制 `<script src="...">` 里的地址
3. 打开 `js/ads.js`，把 key / 地址填进 `AD_CONFIG`：

```js
export const AD_CONFIG = {
  enabled: true,
  socialBar: '//pl12345678.profitablecpmrate.com/aa/bb/cc/aabbcc.js',
  popunder: '',
  banners: {
    top:    { key: '你的728x90的key', width: 728, height: 90 },
    bottom: { key: '你的300x250的key', width: 300, height: 250 },
  },
};
```

留空的位置不会显示，也不会报错。

**说明：**

- 每个 banner 用独立 iframe 承载，避免多个广告单元互相覆盖 `atOptions` 全局变量
- 窄屏（< 768px）下 728×90 会自动降级为 300×250
- Popunder 格式比较激进，建议先只开 Social Bar 和 Banner，观察跳出率再决定
- 广告位容器在 `index.html` 的 `<div data-ad="top">` / `<div data-ad="bottom">`，想加更多位置复制一个 div 并在 `AD_CONFIG.banners` 里加同名配置即可

## 关于 `src/worker.js` 和 `schema.sql`

这两个文件是之前做的**付费授权系统**（D1 存授权码 + Stripe 回调 + `/api/license/verify` 校验），现在改成广告模式后前端已经不再调用，属于保留代码。

- 不影响站点运行，`/api/*` 路由仍然可用
- 如果以后想恢复付费（比如「付费去广告」），前端把 `js/premium.js` 换回校验逻辑、加回定价页即可
- 不想保留的话，删掉 `src/`、`schema.sql`，并把 `wrangler.jsonc` 里的 `main`、`d1_databases`、`run_worker_first` 去掉

## 浏览器兼容

- 依赖 Canvas 2D、ES Module、`toBlob`，现代浏览器均支持
- AVIF 导出依赖浏览器支持，不支持时下拉项会自动置灰
- 音频格式取决于浏览器的解码能力
