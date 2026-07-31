# 周简 Weekly

周简是一个本地优先的轻量周报桌面应用。当前版本为 `V0.2.0`，支持首次引导、自然周切换、工作记录闭环、按勾选记录生成结构化周报、自动保存、增量补充、重新生成快照、复制和 Markdown/TXT 导出。

## 环境

- Node.js 20+
- pnpm 10.14+
- Rust stable（运行或构建 Tauri 桌面壳时需要）
- macOS 构建需要 Xcode Command Line Tools；Windows 构建需要 Microsoft C++ Build Tools 和 WebView2
- 端到端交互验收使用本机 Google Chrome，不额外下载浏览器

## 开始

```bash
pnpm install
pnpm dev
```

浏览器开发模式自动使用内存 Repository，便于验证界面。通过 `pnpm tauri dev` 启动桌面壳时，应用自动使用 Tauri SQL 插件写入应用配置目录中的 SQLite；不提供手动切换入口。

## 验证

```bash
pnpm format:check
pnpm typecheck
pnpm test
pnpm test:e2e
pnpm build
pnpm tauri:build -- --debug --no-bundle
pnpm tauri dev
```

`pnpm test:e2e` 会启动临时 Vite 服务，并验证周报生成、自动保存、增量补充、重新生成、复制、导出和自适应布局。

Tauri 开发环境会运行脱敏的阶段 0 自检。连续启动时依次验证 WorkEntry 创建、重启读取、更新、软删除及墓碑保留，并通过 macOS Keychain 验证凭据写入、读取和删除。自检结果只包含状态、Schema版本和数据库文件名，不包含凭据、工作记录正文或完整路径。

## 当前边界

当前使用 SQLite Schema V2 保存工作记录、周报、栏目、来源关系和重新生成快照。浏览器模式继续使用内存 Repository。V0.2.0 不接入真实 AI、云同步、登录、后台、Web/PWA、移动端、PDF 或 DOCX。
