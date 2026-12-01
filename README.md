# 饮品配方生成

一个 API 生成式的手机 PWA：每行填一个「条件」（关键词 + 补充），DeepSeek 返回**一张配方表**（设备参数 / 加工标准 / 加工流程），可保存到本机、生成表格长图。

- 线上地址：<https://quanyangyang.github.io/coffee-recipes/>
- 技术形态：原生 HTML/CSS/JS，无框架、无 CDN、无后端；构建与测试只依赖 Node。
- 数据：配方与设置保存在本机浏览器（IndexedDB + localStorage），不上传。
- 生成：默认浏览器直连 DeepSeek OpenAI 兼容接口，模型 `deepseek-flash`（V4.1 Flash，`reasoning_effort: high`）；也可改走 Qwen Token Plan 的 Worker 代理，模型 `qwen3.8-flash` / `qwen3.8-max` / `qwen4-max`，并可勾选「联网搜索」。API 地址与 Key 由用户自己填。**不配 Key 不会生成**，没有本地模板兜底。

## 功能（v5.2）

- **条件卡片**：每张卡片两个输入——关键词（设备/材料/风味/冰热/杯量…）与补充（型号、具体值）。设备天天不变，星标为「常用」后，新建配方时自动带入，不用每次重填。
- **常用条件**：点卡片上的 ☆ 收藏（最多 20 条，本机持久化）；再次新建时星标卡片自动出现，取消星标即从常用中移除。
- **提示词相同的自动补全**：填关键词时，从已保存记录和常用卡片里找同关键词的补充；只有一个候选就自动填入，多个候选在补充框下弹出候选条点选。
- **一张表输出**：模型只输出 `## 饮品名` + 四列表格（环节 / 项目 / 设置 / 说明），环节固定为设备参数 → 加工标准 → 加工流程；每行要有具体数值/档位/时间与原因或观察标准，禁止“适量”“按机器预设”“自行调整”。
- **保存与历史**：结果可改名后保存；历史按更新时间倒序，点开看同一张表；可删除、复制文本。旧版（v4 双配方）记录只读兼容，仍能看、复制与生成长图。
- **表格长图**：把标题、条件与整张表画成 900px 宽 PNG（2x 像素密度），手机直接保存/分享。
- **干净界面**：没有解释性长文、没有资料库入口、没有条件拍照；首屏只有卡片、添加与生成三个动作。
- **联网搜索（可选）**：设置里勾「联网搜索」后，Qwen 模型会带 `enable_search` 查实时信息（如当天天气），再生成表格；关掉则完全离线于模型的已有知识。每次联网约多耗 4–5K 输入 token。
- **离线壳**：Service Worker 预缓存应用文件；生成仍需联网。

## 本地运行

```bash
cd 咖啡配方生成器
node tools/serve.js 8080
# 打开 http://localhost:8080/，到「设置」填 API Key 和地址
```

> 手机通过局域网 IP 访问时没有 HTTPS，Service Worker 不生效，只能当普通网页用；安装与离线请用线上 HTTPS 地址。

## 测试

```bash
node tests/table.test.js       # 提示词、条件消息、Markdown 表格解析 16 例
node tests/ai.test.js          # 请求体、模型参数、联网开关、空返回重试、降额回退 28 例
node tests/common.test.js      # 常用条件存取、去重、排序、上限、持久化 17 例
node tests/storage.test.js     # 记录归一、旧记录兼容、设置迁移与模型白名单 19 例
node tests/recipe.test.js      # v4 配方契约回归 17 例
node tests/engine.test.js      # v1 旧引擎回归 20 例（legacy/，不随应用发布）
node tests/library.test.js     # 旧资料库模块回归 13 例（模块不再加载）
node tests/search.test.js      # 旧搜索模块回归 11 例（模块不再加载）
node tests/browser_smoke.js    # Edge headless 端到端 52 项
```

浏览器冒烟会自起静态服务器并调用本机 Edge：
`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`。截图输出在 `tests/artifacts/`（`smoke-v51-*.png`）。
冒烟用 `Page.addScriptToEvaluateOnNewDocument` 注入 mock `fetch`，只拦截 `http://mock.local`，不会消耗真实 API 额度。

## 接入 Qwen 套餐（可选，含联网搜索）

套餐专属端点 `token-plan.maas.qianwenaiapi.com` 不返回 CORS 头，浏览器直连会被拦；用 `proxy/worker.js` 做一层中转，Key 只存在 Worker secret，前端拿到的只是代理口令。

```bash
cd proxy
npx wrangler login
npx wrangler secret put QWEN_API_KEY   # 粘 Token Plan 的 Key
npx wrangler secret put PROXY_TOKEN    # 自定义口令，App 里当 API Key 填
npx wrangler deploy
cd ..
cd proxy && node --test test/          # 21 项代理单测
```

不想装 wrangler：Cloudflare 控制台 → Workers & Pages → 创建 Worker（名字如 `drink-recipe-proxy`）→ 在线编辑器粘贴 `proxy/worker.js` → 设置里加变量 `QWEN_API_KEY`、`PROXY_TOKEN`（加密）、`QWEN_BASE_URL=https://token-plan.maas.qianwenaiapi.com/compatible-mode/v1`、`QWEN_DEFAULT_MODEL=qwen3.8-flash`、`ALLOWED_ORIGINS=https://quanyangyang.github.io,http://localhost:8080,http://127.0.0.1:8080`。

App 设置里：API 地址 `https://drink-recipe-proxy.<你的子域>.workers.dev/v1`，API Key 填 `PROXY_TOKEN`，模型 `qwen3.8-flash`（或 `qwen3.8-max`、`qwen4-max`），需要实时信息时勾「联网搜索」。

代理行为：模型白名单、`enable_search`/`search_options` 透传（端点若拒绝会自动去掉搜索字段重发一次并给 `X-Search-Fallback: 1`）、`temperature` 透传、每 IP 10 分钟 20 次限流、SSE 聚合。

## 构建与发布

```bash
node tools/build.js    # mobile/ -> deploy/github-pages/，给 SW 缓存与页面版本打构建号
node tools/deploy.js   # 用 gh api 更新 QuanYangYang/coffee-recipes 并开启 Pages
```

- 构建产物包含 `version.json` 与 `.nojekyll`；`sw.js` 的缓存名会变成 `coffee-<构建号>`，页面底部显示 `5.2.0+<构建号>`。
- 部署走 GitHub API（本机 `git push` 在该环境可能卡住），要求 `gh` 已登录且有 repo 权限。
- 线上地址：<https://quanyangyang.github.io/coffee-recipes/>。

## 目录

```
mobile/                 前端源（直接部署）
  index.html            四视图单页：新建 / 历史 / 详情 / 设置
  styles.css            移动优先样式
  app.js                卡片、常用、建议补全、生成、历史、详情、设置、ZIP
  table.js              提示词、条件消息拼装、Markdown 表格解析
  ai.js                 OpenAI 兼容请求（固定 deepseek-flash）
  share.js              Canvas 长图（新表格版 + 旧记录版）
  recipe.js             v4 配方契约（旧记录兼容）
  common.js             常用条件存取
  storage.js            IndexedDB 封装（无 IndexedDB 时内存兜底）
  sw.js / manifest.webmanifest
  vendor/fflate.umd.js  仅用于 ZIP 导入导出（MIT）
  icons/                192 / 512 图标
legacy/                  v1 本地模板引擎（仅回归测试，不发布）
tests/                  单元测试、浏览器冒烟、截图
tools/                  构建、部署、本地服务器、提示词导出
deploy/                 线上产物与历史备份（backup-v1/v2/v4）
```

## 隐私与限制

- API Key 只存本机 `localStorage`，**不加密**；设置页提供「清空数据」。每次生成都按你的账户计费。
- API 地址原样保存（只去尾部斜杠），官方、代理、自建都可以；模型固定 `deepseek-flash`，不跟随地址变化。
- 浏览器直连要求接口允许跨域；被企业网络/代理阻断时会提示“API 不可达”。
- 配方由 AI 生成，参数是起点而非绝对标准；不同机器、豆子与奶需要按流速和口味微调。
- 旧版 v4 的已录入资料库、条件图片、模糊搜索代码仍在仓库里，但不再加载、不参与生成。
- `proxy/` 是早期 Cloudflare Worker 方案，当前前端不使用，保留作可选参考。

## 许可

前端代码为私有项目；`vendor/fflate.umd.js` 遵循其 MIT 许可（见 `vendor/FFLATE_LICENSE`）。
