# Weekly V0.2.0 周报生成闭环设计

## 状态与边界

- 阶段：`V1.0_DESKTOP`
- 版本目标：`V0.2.0 周报生成闭环`
- 开发分支：`agent/weekly-report-loop`
- 本版本保持本地优先、无需登录、无网络可用。
- 不实现 AI 接口、云同步、历史周报页面、模板中心、PDF/DOCX、独立专注页、右侧抽屉、可拖拽分栏、多窗口或全屏编辑。
- 附件中的 React 描述与仓库实际技术栈冲突；遵循 `AGENTS.md`，继续使用 Vue 3 + Tauri 2 + TypeScript。

## 已考虑方案

### 方案 A：自适应双栏 + 独立 Application 用例层（采用）

标准窗口在现有工作台内同时显示记录和周报；1024-1199px 使用“工作记录 / 周报”分段切换。Domain 保存实体与纯规则，Application 编排生成、增量、重新生成和保存，Repository 负责原子持久化。

优点是符合现有右侧周报空态和产品文档，用户可对照来源编辑；业务规则不进入 Vue 组件，后续专注模式可复用编辑器。代价是需要增加一个小型 Application package，并拆分当前体积较大的 `App.vue`。

### 方案 B：独立周报编辑页

编辑空间充足，响应式实现简单，但用户无法同时核对来源记录，且与已确认的工作台内闭环不符，不采用。

### 方案 C：右侧抽屉

对现有页面改动较少，但长时间编辑、复制导出菜单和重新生成确认会拥挤，最小窗口体验较差，不采用。

## 分层与组件

```text
Vue UI
  Workbench / WorkEntryPane / WeeklyReportPane / WeeklyReportEditor
        |
Application use cases
  Generate / Increment / Regenerate / Update / Export / Clipboard
        |
Domain
  WeeklyReport / ReportSection / Revision / generator rules / serializers
        |
Repository contracts
  WorkEntryRepository / WeeklyReportRepository
        |
Memory adapters                 SQLite adapters
```

- `packages/domain`：增加周报实体、栏目、修订快照、来源引用、校验、排序与纯格式化规则；不依赖 Vue、Tauri 或 SQLite。
- `packages/application`：新增最小 package，编排首次生成、增量补充、重新生成、自动保存与来源变化判断。它只依赖 Domain 和 Repository contracts。
- `packages/repository-contracts`：增加 `WeeklyReportRepository`、Memory 实现和共享契约测试。
- `packages/local-sqlite`：增加 Schema V2、SQLite 周报 Repository 与原子聚合保存。
- `packages/editor`：复用现有 Markdown 派生边界，扩展纯文本、Markdown、受控 HTML 序列化；不接入完整 Tiptap。
- `apps/desktop`：保留运行环境自动选择，在同一 Repository context 中注入 WorkEntry 与 WeeklyReport repositories。UI 不执行 SQL。
- 导出和剪贴板通过接口注入。浏览器使用 Clipboard/Blob 下载；Tauri 导出使用系统保存窗口。取消保存返回 `cancelled`，不是错误。

## 数据模型

### WeeklyReport

- `id`
- `weekId`（同一未删除周报按周唯一）
- `weekStart`
- `weekEnd`
- `title`
- `status: draft | completed`
- `generatedAt`
- `createdAt`
- `updatedAt`
- `version`
- `deletedAt`
- `createdBy: string | null`
- `deviceId: string | null`

### ReportSection

- `id`
- `reportId`
- `sectionType: completed | in_progress | risk | next_plan`
- `title`
- `content`（基础 Markdown 文本）
- `sortOrder`
- `createdAt`
- `updatedAt`
- `version`
- `deletedAt`

### WeeklyReportSource

- `reportId`
- `workEntryId`
- `sourceEntityVersion`
- `includedAt`

来源关系只记录明确参与生成的 `includeInReport=true` 记录。`sourceEntityVersion` 用于识别来源更新；不把 SQL 结构泄漏为 UI 规则。

### WeeklyReportRevision

- `id`
- `reportId`
- `snapshot`（完整周报聚合 JSON）
- `reason: before_regenerate`
- `createdAt`

本版本保存重新生成前快照，但不提供历史快照查看入口。

## WorkEntry 兼容规则

- 现有 `category` 已完整表达四种记录类型，直接复用，不增加 `entryType` 重复字段。
- 新建记录默认分类从 `in_progress` 调整为 `completed`。
- `includeInReport` 新建默认 `true`。
- 读取历史异常数据时，`include_in_report = null` 按 `true` 解释，明确的 `0/false` 保持不变。
- Schema V1 已有 `category`；V2 迁移只对空值或非法值回填 `completed`，不覆盖四种合法分类。

## Schema V2

V2 在单一事务中：

1. 修复历史异常的 `category` 和 `include_in_report` 默认值。
2. 创建 `weekly_reports`。
3. 创建 `report_sections`。
4. 创建 `weekly_report_sources`，以 `(report_id, work_entry_id)` 唯一约束防止重复来源。
5. 创建 `weekly_report_revisions`。
6. 创建按周查询、栏目排序和修订查询索引。
7. 仅在全部语句成功后写入 `schema_migrations(version=2)` 并提交。

失败时回滚整个 V2；重复启动先检查迁移版本，不重复建表或插入数据。Memory Repository 不执行迁移。原生阶段验证的期望 Schema 版本同步改为 2，日志只记录版本和脱敏状态。

## 生成与更新规则

### 首次生成

1. 使用当前选中 `weekId` 查询该周未软删除记录。
2. 过滤 `includeInReport=true`。
3. 若该周完全没有记录，提示“本周还没有工作记录，请先添加记录后再生成周报。”
4. 若有记录但纳入数量为 0，提示“本周暂无需要纳入周报的记录，请先勾选相关工作记录。”
5. 按 `category` 分为四栏。
6. 栏内优先按 `sortOrder`，相同时按 `recordDate` 倒序，再以 `createdAt/id` 稳定排序。
7. 有项目标签时按首个标签形成轻量项目分组；无标签直接输出条目。
8. 空栏目不生成；非空栏目使用固定中文标题。
9. 周报、栏目和来源关系在一个 Repository 事务中写入，失败不留下半成品。

标题格式为 `第 XX 周工作周报`，输出周期为 `YYYY-MM-DD ～ YYYY-MM-DD`。

### 增量补充

- 仅考虑当前周、未软删除、当前 `includeInReport=true` 且来源关系中不存在的记录。
- 按同一分组与排序规则把新内容追加到对应栏目，不覆盖用户已经编辑的文本。
- 新来源关系与内容更新原子保存。
- 曾经生成但后来改为 `false` 的来源不自动移除，其已有文字不变。
- 没有新增来源时给出明确反馈，不执行无效保存。

### 重新生成

- 显示应用内二次确认，不使用原生 `alert`。
- 先把当前完整聚合保存为 `before_regenerate` 修订，再按当前 `includeInReport=true` 记录重新生成。
- 快照、替换后的栏目与当前来源关系在一个事务中提交。
- 生成或保存失败时保留原周报和原来源关系。
- 当前已改为 `false` 的记录只在重新生成时从来源关系和生成结果中移除。

### 来源变化

将当前纳入记录的 ID 和 `entityVersion` 与来源关系比较。新增、编辑、删除、分类变化或纳入状态变化时，只显示“工作记录已更新，可增量补充周报。”，不自动改写周报。

## 编辑与自动保存

- `WeeklyReportEditor` 编辑标题及四个栏目；空栏目允许存在于编辑状态。
- 编辑内容使用受控 Markdown 文本，不在 V0.2.0 引入完整 Tiptap 工具栏。
- 停止输入 650ms 后保存。
- 保存状态：`已保存`、`保存中…`、`保存失败，请重试`。
- 自动保存以串行队列和单调递增的本地 revision token 保护；旧请求完成不能覆盖新草稿或把新草稿误标为已保存。
- Repository 使用 `expectedVersion` 做乐观版本检查；发生版本不匹配时保留本地草稿并进入可重试失败状态。
- 组件卸载和页面离开前刷新最后一次待保存；分段切换不卸载编辑状态，不触发重复保存。
- 保存失败保留输入，并提供“重试保存”。

## 自适应双栏

### 1200px 及以上

- 保留 220px 全局导航。
- 主工作区左栏约 38%，最小 320px；右栏约 62%，最小 560px。
- 两栏之间使用 1px 分隔线，不提供拖拽调宽。
- 左栏展示“本周共 X 条记录，其中 Y 条纳入周报”、筛选、快速新增和分组列表。
- 已进入当前周报来源关系的记录显示轻量“已引用”标识。
- 右栏独立纵向滚动；周报工具栏 sticky，标题、周期、保存状态、更新、复制、导出保持可见。

### 1024-1199px

- 内容区顶部显示带文本和选中状态的 `工作记录 / 周报` 分段控件。
- 默认选择工作记录；首次生成成功后自动切到周报。
- 两个 pane 保持挂载，通过 CSS 可见性切换，避免重建编辑器状态。
- 切换周次同步刷新两个 pane；切换分段本身不查询、不生成、不保存。
- 恢复宽屏时自动显示双栏，但保留焦点目标、滚动位置、草稿和保存状态。

“查看周报”在当前工作台切换到周报分段（如需要）并聚焦右侧周报标题或首个栏目，不跳转页面。

## 复制与导出

- 单一 serializer 从当前已保存聚合产生纯文本、Markdown 和受控 HTML，排除 ID、版本、时间戳等内部字段。
- 复制纯文本与 Markdown 使用文本剪贴板；富文本同时写入 `text/html` 和 `text/plain`，不支持时降级为纯文本并给出真实反馈。
- 成功提示“周报已复制到剪贴板”；失败提示“复制失败，请检查系统剪贴板权限后重试”。
- 导出 Markdown/TXT 都使用 UTF-8，内容与对应复制格式一致。
- 文件名：`周简_YYYY年第WW周_YYYYMMDD-YYYYMMDD.md|txt`。
- Tauri 使用系统保存窗口；浏览器使用 Blob 下载。用户取消保存不算错误，导出失败不修改周报。
- 复制或导出前先完成待保存；只有 Repository 确认保存成功才输出，避免导出未落盘版本。

## 错误处理

- Repository 初始化失败：保留现有全页加载失败状态，不回退到 Memory 伪装成功。
- 生成失败：不创建空聚合，保留记录与输入。
- 自动保存失败：保留草稿、显示重试，不误报已保存。
- 增量/重新生成失败：保留旧周报；重新生成的快照与替换必须同成同败。
- 复制失败：不改变保存状态。
- 导出取消：静默关闭菜单；导出失败显示具体可恢复提示。
- 日志不得包含记录正文、周报正文、剪贴板内容或完整导出/数据库路径。

## 测试设计

### Domain

- 自然周边界、跨月、跨年、时区与周起始日继续覆盖。
- 默认 `completed` 与 `includeInReport=true`。
- 当前周隔离、只纳入已勾选记录、四类分组、稳定排序、空栏目过滤。
- 无记录与有记录但零纳入的不同错误。
- 重复来源去重、增量补充、取消纳入不自动删文、重新生成来源重算。
- 纯文本、Markdown、HTML 与文件名序列化。

### Repository 契约（Memory/SQLite 共用）

- 创建、按周查询、更新标题与栏目、排序、软删除。
- 来源关系保存与唯一性。
- 修订快照保存。
- 乐观版本冲突。
- 原子生成和原子重新生成。

### Migration

- V1 升级 V2，工作记录不丢失。
- 合法分类与明确 `includeInReport=false` 不被覆盖。
- 异常空值按 `completed/true` 处理。
- 幂等重复迁移。
- 中途失败完整回滚。
- SQLite 关闭重开后周报、栏目、来源与快照仍存在。

### UI/Application

- 无记录、零纳入、有纳入三种生成状态。
- 成功生成后定位右栏/切换周报分段。
- 自动保存防抖、旧请求保护、失败与重试、离开前保存。
- 增量补充不重复；重新生成确认、快照和失败保护。
- 三种复制和两种导出，包括取消保存。
- 周次切换隔离记录与周报。
- 1024x680 分段、1200px 双栏、无横向溢出、键盘焦点与 Tab 顺序。

## 验证

每个垂直阶段先运行相关 Vitest；完成后运行：

```text
pnpm format:check
pnpm typecheck
pnpm test
pnpm build
cargo fmt --check
cargo test
pnpm tauri:build -- --debug --no-bundle
pnpm tauri dev
```

原生验证覆盖 V2 首次/重复迁移、旧记录保留、四类记录、首次生成、自动保存、重启持久化、增量去重、重新生成快照、复制三格式、导出两格式、Repository 自动选择和 1024x680 布局。

## 设计决策结论

V0.2.0 使用方案 A：周报编辑器留在本周工作台，宽屏自适应双栏、1024-1199px 分段切换。实体与生成规则保持环境无关，Application 编排事务用例，Memory/SQLite 遵循同一契约。所有生成路径只使用当前周 `includeInReport=true` 的记录；来源变化只提示，只有用户选择增量或二次确认重新生成时才更新周报。
