# 饮品配方生成

一个 API 生成式的手机 PWA：每行填写一个「关键词 + 补充」（设备、材料、风味、颜色、场景或任何提示词，可附商品图片），由 DeepSeek 生成主配方与次要配方，AI 起名、可改，分开保存到本机；历史记录支持按名称与配方内容模糊搜索。

- 线上地址：<https://quanyangyang.github.io/coffee-recipes/>
- 技术形态：原生 HTML/CSS/JS，无框架、无 CDN、无后端；构建与测试只依赖 Node。
- 数据：配方、图片、设置全部保存在本机浏览器（IndexedDB + localStorage）。
- 生成：浏览器直连 DeepSeek OpenAI 兼容接口，默认 `deepseek-flash`（DeepSeek V4.1 Flash，推理等级 high），可切 `deepseek-v4-pro`；**不配置 API Key 不会生成**，没有本地模板兜底。

## 功能

- **条件就是提示词**：顶部不再有单独的“想喝什么”；每行两个输入，第一个是关键词，第二个是补充。关键词可以是设备、材料、风味、颜色、动作、场景或任何要求，AI 按原文理解，不会用隐藏规则改写或限制。
- **主配方 + 次要配方**：主配方严格使用全部条件并补全细节；次要配方从已有条件中取至少 2 条，给出另一杯建议，并标出用了哪几条。两份配方分开保存、分别改名、分别生成长图。
- **未指定饮品也能生成**：不填条件或只填条件时，AI 推荐一杯最适合当前条件的饮品，并说明推荐理由；条件少于 2 条时不会硬凑次要配方。
- **AI 起名、可改**：保存前名称可直接编辑；已保存的配方改名 500ms 防抖回写。
- **机器参数写到能照做**：设备条件会列出所有影响这杯的参数（温度、粉量、水量、时间、档位、研磨度、奶泡温度等），不影响的可不列；每条参数都有具体值与「为什么这么设」，禁止“按机器预设/适量/自行调整”。
- **材料特点与用法**：豆、奶、糖浆等材料会写主要特点（产地/处理法/烘焙/脂肪/甜感）与使用建议（研磨、温度、比例、替代）。
- **常用条件缓存前缀**：条件行可点「☆ 常用」，把常用条件固定序列化到 system 之后的第一条消息；后续请求的前缀字节稳定，便于服务端命中前缀缓存；常用条件仍可点 chip 填入，不限制本次条件。
- **历史补充下拉**：某个关键词以前填过不同补充时，补充框右侧的「▾」会列出历史记录中的补充，点一下即可填入，避免重复输入。
- **已录入信息**：输入 Nespresso、V60、C40、耶加雪菲、燕麦奶等常见设备/豆/奶后，条件行会出现「已录入信息」按钮，可查看并一键带入额定参数（23 条本地资料库），生成时随条件发给 AI。
- **条件图片**：每个条件最多 3 张，自动压缩为最长边 1280 的 JPEG；图片只在本机展示，不把二进制发给 AI，只发图片备注文字。
- **手动保存**：生成成功不会自动入库；点主/次卡上的「保存」分别写入历史；可换一版、编辑条件、删除。
- **模糊搜索**：名称、别名（latte/拿铁、澳白/flat white…）、机器设置、参数、步骤、排错、条件、已录入参数与图片备注都可命中；结果高亮。
- **一键长图**：把条件、已录入参数、配方、机器设置、操作手法、排错生成为 750px 宽的 PNG，可直接保存/分享。
- **数据迁移**：导出全部为 ZIP（`data.json` + 图片），导入支持合并或覆盖；单条可复制文本或导出 `.txt`。
- **离线壳**：Service Worker 预缓存应用；生成本身需要联网调用 API。

## 本地运行

```bash
cd 咖啡配方生成器
node tools/serve.js 8080
# 打开 http://localhost:8080/，到「设置」填 API Key
```

> 手机通过局域网 IP 访问时没有 HTTPS，Service Worker 不生效，只能当普通网页用；离线壳与安装请用线上 HTTPS 地址。

## 测试

```bash
node tests/recipe.test.js      # v3 双配方契约与校验 17 例
node tests/ai.test.js          # 请求、重试、推理模型参数 12 例
node tests/common.test.js      # 常用条件前缀 8 例
node tests/library.test.js     # 已录入资料库 13 例
node tests/search.test.js      # 搜索 11 例
node tests/storage.test.js     # 存储 10 例
node tests/engine.test.js      # v1 旧引擎回归 20 例（legacy/，不随应用发布）
node tests/browser_smoke.js    # Edge headless 冒烟 43 项（mock API、双配方、常用前缀、下拉、分开保存、长图、图片、ZIP）
```

浏览器冒烟会自起静态服务器并调用本机 Edge：
`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`。截图与长图样例输出在 `tests/artifacts/`。
冒烟用 `Page.addScriptToEvaluateOnNewDocument` 注入 mock `fetch`，不会消耗真实 API 额度；也可以在末尾传线上地址跑冒烟（会调用真实接口，不建议）。

## 构建与发布

```bash
node tools/build.js    # mobile/ -> deploy/github-pages/，给 SW 缓存与页面版本打构建号
node tools/deploy.js   # 用 gh api 创建/更新 QuanYangYang/coffee-recipes 并开启 Pages
```

- 构建产物包含 `version.json` 与 `.nojekyll`；`sw.js` 的缓存名会变成 `coffee-<构建号>`。
- 部署走 GitHub API（本机 `git push` 在该环境可能卡住），要求 `gh` 已登录且有 repo 权限。
- Pages 首次构建后地址为 <https://quanyangyang.github.io/coffee-recipes/>。

## 目录

```
mobile/                 前端源（直接部署）
  index.html            四视图单页：新建 / 历史 / 详情 / 设置
  styles.css            移动优先样式
  app.js                交互、双输入条件、主/次卡、历史补充下拉、分开保存、ZIP、长图入口
  recipe.js             配方 v3 双配方契约、字段校验、命名与文本输出
  common.js             常用条件（缓存前缀）存取与稳定序列化
  library.js            常见设备/豆/奶的已录入参数库（23 条）
  share.js              Canvas 长图渲染与下载/分享
  search.js             归一化、别名、评分、搜索高亮
  storage.js            IndexedDB 封装（无 IndexedDB 时内存兜底）
  ai.js                 OpenAI 兼容生成、结构重试、连接测试
  sw.js / manifest.webmanifest
  vendor/fflate.umd.js  仅用于 ZIP 导入导出（MIT）
  icons/                192 / 512 图标
legacy/                  v1 本地模板引擎（仅回归测试，不发布）
tests/                  单元测试、浏览器冒烟、截图
tools/                  构建、部署、本地服务器、图标生成
deploy/github-pages/    构建产物（可随时重建）
```

## 隐私与限制

- API Key 只存本机 `localStorage`，**不加密**；设置页提供「清除」按钮，共用手机建议用完即清。每次生成都按你的账户计费。
- 默认 `deepseek-flash`（V4.1 Flash，`reasoning_effort: high`）；可切 `deepseek-v4-pro`。推理模型耗时会明显长于普通模型。
- DeepSeek 官方模型 ID 是 `deepseek-flash` / `deepseek-v4-pro`；`deepseek-v4.1-flash` 是模型名，不是 API 参数。
- 图片二进制只存本机，不参与 AI；只有图片备注文字会随条件发送。
- 配方由 AI 生成，参数是起点而非绝对标准；不同机器、豆子与奶需要按流速和口味微调。
- DeepSeek 默认不支持视觉，本项目不宣称能“看”商品图；要读图需换成支持视觉的模型并改造请求。
- 浏览器直连要求 DeepSeek 允许跨域；若企业网络/代理阻断，会提示“API 不可达”。
- `proxy/` 是早期 Cloudflare Worker 方案，当前前端不使用，保留作可选参考。
- v1 老配方仍可查看、复制、导出，但 v1 的本地生成入口已移除；v1 配方只读兼容。

## 许可

前端代码为私有项目；`vendor/fflate.umd.js` 遵循其 MIT 许可（见 `vendor/FFLATE_LICENSE`）。
