# 周简 Weekly

周简是一个本地优先的轻量周报桌面应用。当前仓库处于 `V1.0_DESKTOP` 的阶段 1工作记录闭环，支持首次引导、自然周切换、快速记录、分类与标签、筛选排序、软删除撤销和 SQLite 持久化。

## 环境

- Node.js 20+
- pnpm 10.14+
- Rust stable（运行或构建 Tauri 桌面壳时需要）
- macOS 构建需要 Xcode Command Line Tools；Windows 构建需要 Microsoft C++ Build Tools 和 WebView2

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
pnpm build
pnpm tauri:build -- --debug --no-bundle
pnpm tauri dev
```

Tauri 开发环境会运行脱敏的阶段 0 自检。连续启动时依次验证 WorkEntry 创建、重启读取、更新、软删除及墓碑保留，并通过 macOS Keychain 验证凭据写入、读取和删除。自检结果只包含状态、Schema版本和数据库文件名，不包含凭据、工作记录正文或完整路径。

## 当前边界

阶段 0 已验证 Domain 隔离、Repository 契约、SQLite Schema V1 与迁移、数据库备份恢复、Mock AI 四类结果、Mock Sync 幂等/断网/冲突、Tiptap JSON 到 Markdown 派生和安全凭据边界。阶段 1只实现工作记录闭环，不开发完整周报编辑器、AI生成、历史周报、云同步、登录、后台、Web/PWA或移动端入口。
