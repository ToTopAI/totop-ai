# MCP 插件与公开指南维护

[README](README.md) 同时面向创作者和 Agent。它由源模板生成，并作为网站 `/mcp.md` 发布。插件只负责连接平台、准备材料和执行获准的操作。网站、API、游戏版本各有自己的发布流程。

## 文件归属

| 需要修改 | 权威来源及同步范围 |
| --- | --- |
| 公开指引、安装步骤 | 修改 [指南模板](shared/guide.md) 和 [客户端说明](shared/client-guides.mjs)，执行 `node scripts/generate-docs.mjs`。它重写根 README，并在相邻网站仓库存在时写入 `totop-ai-website/public/mcp.md` |
| 客户端引导与授权文案 | [同步脚本](scripts/sync-guides.mjs) 写入网站引导、图标和平台授权文案。仅更新网站时传 `--website-only`。修改普通 Markdown 无需执行此脚本 |
| 插件包 | 从 `shared/`、`adapters/` 与 [版本配置](distribution.json) 构建。勿只修改生成的 `plugins/`、`dist/` 或嵌入式副本 |
| 游戏 SDK | `shared/game-assets/` 由相邻 `totop-platform` 的 SDK 构建同步。单独核对来源 SHA、SDK 版本与分发差异，避免把旁路生成文件带入文档变更 |

## 运行和发布

1. 使用 Node.js 22，执行 `npm ci --ignore-scripts`。文档修改先跑 `node --test tests/agent-guides.test.mjs`。在网站仓库存在时另用 `cmp README.md ../totop-ai-website/public/mcp.md` 核对内容。
2. [验证流程](.github/workflows/validate.yml) 在 push 和 PR 上执行 `npm test`、`npm run build`、`npm run validate`，覆盖 Linux、macOS、Windows。构建会改写生成文件。隔离构建后核对目标仓库的差异。
3. 只有授权发布固定版本时才创建与 `distribution.json` 对应的 `v<version>` 标签。[发布流程](.github/workflows/release.yml) 额外生成桌面发布清单，上传 ZIP、TGZ、桌面 JSON、`SHA256SUMS` 和 `FILE-MANIFEST.json`。检查 GitHub Release 的标签、文件清单、校验值和真实安装。
4. 公开 Markdown 由网站仓库上的 Pages 部署。发布后比较 `https://totop.ai/mcp.md` 与生成产物。更新插件或文档都不会批准、部署或公开任何游戏。

## 账号和发布约束

- 新入口使用 `https://totop.ai/me/agents` 与 `https://totop.ai/me/releases`。保留历史客户端对旧创作域名的兼容性。MCP 使用 `https://api.totop.ai/mcp`，OAuth 使用 `https://auth.totop.ai`。
- 先确认工具、授权账号、游戏和提交要求。只有在用户确认版本、服务与公开意图后才提交网页游戏。重试复用对应的幂等标识。买断制 Windows 游戏走创作中心上传。
- 不记录令牌、授权码、Cookie、签名 URL 或用户包内容。只有审核通过且该版本实际部署成功后才能交付公开详情链接。把工具发现、包校验、真实提交和可玩验证分别记录。
