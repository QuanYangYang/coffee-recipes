# 咖啡配方生成器

一个离线优先的手机 PWA：填入咖啡机、磨豆机、咖啡豆、牛奶等条件（可给每个条件附商品图片），生成一杯可执行的咖啡配方，命名后保存；历史记录支持按名称与配方内容模糊搜索。

- 线上地址：<https://quanyangyang.github.io/coffee-recipes/>
- 技术形态：原生 HTML/CSS/JS，无框架、无 CDN、无后端；构建与测试只依赖 Node。
- 数据：配方、图片、设置全部保存在本机浏览器（IndexedDB + localStorage），不上传服务器。

## 功能

- **条件生成**：自由文本 + 可增删的条件行（咖啡机 / 磨豆机 / 咖啡豆 / 牛奶 / 糖浆 / 杯量 / 冰热 / 浓度…）。
- **商品图片**：每个条件最多 3 张，自动压缩为最长边 1280 的 JPEG；只作备注展示，不做识别。
- **本地规则引擎**：25 个饮品模板（意式、拿铁、卡布、澳白、摩卡、V60、冷萃、摩卡壶、法压、爱乐压、胶囊等），按设备能力、烘焙度、奶种、冰热与浓度给出参数、步骤、提示与告警。
- **命名与保存**：生成后可直接改名称再保存；保存后进入历史。
- **模糊搜索**：名称、别名（latte/拿铁、澳白/flat white…）、参数、步骤、提示、条件与图片备注都可命中；结果高亮。
- **编辑与删除**：历史详情可回填条件与图片继续改，或删除单条。
- **可选 AI 润色**：OpenAI 兼容接口（默认 DeepSeek），本地结果始终先可用；未配置或失败不影响保存。
- **数据迁移**：导出全部为 ZIP（`data.json` + 图片），导入支持合并或覆盖；也支持单条复制为文本。
- **离线 PWA**：Service Worker 预缓存应用壳，可添加到手机主屏。

## 本地运行

```bash
cd 咖啡配方生成器
node tools/serve.js 8080
# 打开 http://localhost:8080/
```

> 手机通过局域网 IP 访问时没有 HTTPS，Service Worker 不生效，只能当普通网页用；离线与安装请用线上 HTTPS 地址。

## 测试

```bash
node tests/engine.test.js      # 规则引擎 20 例
node tests/search.test.js      # 搜索 11 例
node tests/storage.test.js     # 存储 10 例
node tests/ai.test.js          # AI 合并与错误 10 例
node tests/browser_smoke.js    # Edge headless 冒烟 24 项（含图片、ZIP 往返与截图）
```

浏览器冒烟会自起静态服务器并调用本机 Edge：
`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`。截图输出在 `tests/artifacts/`。

## 构建与发布

```bash
node tools/build.js    # mobile/ -> deploy/github-pages/，给 SW 缓存与页面版本打构建号
node tools/deploy.js   # 用 gh api 创建/更新 QuanYangYang/coffee-recipes 并开启 Pages
```

- 构建产物包含 `version.json` 与 `.nojekyll`；`sw.js` 的缓存名会变成 `coffee-<构建号>`，确保新版本不被旧缓存卡住。
- 部署走 GitHub API（本机 `git push` 在该环境可能卡住），要求 `gh` 已登录且有 repo 权限。
- Pages 首次构建后地址为 <https://quanyangyang.github.io/coffee-recipes/>。

## 目录

```
mobile/                 前端源（直接部署）
  index.html            四视图单页：新建 / 历史 / 详情 / 设置
  styles.css            移动优先样式
  app.js                交互、草稿、图片压缩、ZIP 导入导出、SW 注册
  engine.js             条件解析、模板匹配、配方生成、文本输出
  search.js             归一化、别名、评分、搜索高亮
  storage.js            IndexedDB 封装（无 IndexedDB 时内存兜底）
  ai.js                 OpenAI 兼容润色与连接测试
  sw.js / manifest.webmanifest
  vendor/fflate.umd.js  仅用于 ZIP 导入导出（MIT）
  icons/                192 / 512 图标
tests/                  单元测试、浏览器冒烟、截图
tools/                  构建、部署、本地服务器、图标生成
deploy/github-pages/    构建产物（可随时重建）
```

## 隐私与限制

- API Key 只存本机 `localStorage`，**不加密**；共用手机建议用完清除。
- 图片默认只存本机，不参与 AI；只有在设置里打开“把图片一起发给 AI”才会随请求发送。
- 配方由本地规则生成，参数是起点而非绝对标准；不同机器、豆子与奶需要按流速和口味微调。
- 胶囊机通常没有蒸汽棒，奶泡步骤会给出替代方案；砍刀磨、代磨粉、植物奶等情况会显式告警。
- AI 功能依赖目标服务允许浏览器跨域请求；不支持 CORS 的端点会提示配置失败，本地生成不受影响。

## 许可

前端代码为私有项目；`vendor/fflate.umd.js` 遵循其 MIT 许可（见 `vendor/FFLATE_LICENSE`）。
