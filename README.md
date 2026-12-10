# dsh-task

一个任务横跨多个会话，并由一个**独立的管家会话**在每轮结束后把证据合并进任务文档。
被管理的业务会话完全不知道这个插件存在：不注入提示词、不注册工具、不要求任何额外输出。

```
侧栏「任务」→ 任务详情 → 在任务下开会话 → 正常聊天
                                    ↓ turn/end
                         证据入队 → 攒够一批 → 管家子会话 → .dsh-task/*.md
```

## 它解决什么

DSH 的组织层级是「工作区 → 会话」。真实任务通常散在多个会话里：调研一个、实现一个、验证一个。
会话本身没有任务身份，做完就沉进列表；跨会话的结论、决策、影响范围、待确认事项没人维护。

这个插件补的是中间那一层：

| 概念 | 说明 |
|---|---|
| **任务** | 跨多个会话的容器，带状态：进行中 / 待确认 / 已归档。一个会话只能属于一个任务。 |
| **任务文档** | 任务项目目录下 `.dsh-task/` 里的 6 个 markdown + 证据流水，可 `git diff`、可手改、任何工具都能读。 |
| **证据** | 一轮对话的可核验部分：用户输入、工具名、最终回复、结束原因。不是整段历史。 |
| **管家** | 独立子会话，读证据、改文档。业务对话不参与，也不知道它存在。 |

## 设计原则

1. **业务会话零污染**
   不往系统提示里塞东西、不注册模型工具、不要求 agent 写文档、不在对话里插卡片。
   绑定由面板动作建立；证据由 Host 从 `session/event` 读取；写文档的是另一个会话。

2. **文档是仓库里的一等公民**
   不存进插件私有数据库，而是项目目录下的 markdown：能 `git diff`、能 code review、能人工修订、
   能换一个工具继续维护。插件的状态（任务、队列、游标）不进你的仓库。

3. **管家可失败、可重试、可暂停**
   归档失败不影响任何会话；队列与游标落盘，重启后继续；同一批证据最多重试 3 次后丢弃，
   不会因为一条坏证据把队列堵死。

4. **只提升归纳过的内容**
   结论合并去重，不把逐轮流水灌进文档；推测进「待确认」，只有用户确认过或证据验证过的事实
   才能进「关键结论」；已确认 / 已实现 / 已验证分开标注。

## 它不做什么

- 不做看板拖拽、日历、甘特、时间线——那是项目管理工具的事。
- 不自动建任务、不自动猜归属——任务与会话的关系由人建立。
- 不读会话历史文件——只消费 `session/event` 事件流。
- 不修改项目源码，管家只写 `.dsh-task/` 目录。

## 架构

```
┌──────────────┐   session/event    ┌───────────────────────────────┐
│ 业务会话 A/B │ ─────────────────► │ Host 插件                     │
└──────────────┘  turn/start        │  ├ 按绑定关系过滤（未绑定=零成本）│
                  user/message       │  ├ 累积当轮证据               │
                  tool/call          │  └ turn/end 收口入队          │
                  assistant/message  │                               │
                  turn/end           │  每 30s 扫一次：≥6 轮或空闲 90s│
                                     │        │                      │
┌──────────────┐   HTTP 同源         │        ▼                      │
│ Client 面板  │ ◄─────────────────► │  subagents.startActivation    │
│  列表/详情   │  /api/dsh-task/*    │  （spawn，空上下文，独立 cwd）│
└──────────────┘                     └───────────────┬───────────────┘
                                                     ▼
                                          管家会话：读证据 → 改 .dsh-task/*.md
```

Host 与 Client 各占一半：

- **Host**（`index.js`）注册两条 HTTP 路由、订阅 `session/event`、维护队列、派发子会话。
- **Client**（`client.js`）在侧栏注册一行、在 `main` 槽注册面板，用同源 fetch 取数据，5 秒轮询。

## 安装

插件以 bundle 形式装载，安装后重启或重载 DSH 生效。

**方式一：界面安装**
插件 → 添加插件 → 选择本地目录 → 指向本仓库根目录。

**方式二：命令行**
```powershell
# 任意能调用 plugin_manager 的会话
plugin_manager({ action: "install_bundle", target: "C:\\path\\to\\dsh-task" })
```

安装后 profile 的 `package.json` 会多出：

```json
{ "dependencies": { "@local/dsh-task": "link:C:/path/to/dsh-task" },
  "dsh": { "profile": { "bundles": ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app", "@local/dsh-task"] } } }
```

**卸载**：插件页移除该 bundle，或从 profile 的 `bundles` 里删掉 `@local/dsh-task`。
任务文档留在项目目录里不受影响。

**重载 Host 侧改动**：不需要重启整个应用——在插件页关掉再打开本插件即可
（entryId 形如 `include:dsh-task`）。Client 侧改动刷新页面即可。

## 上手

1. 侧栏点 **任务** → **新建任务**，填名称、选项目目录。
   插件会在该目录生成 `.dsh-task/` 骨架（6 个 markdown + `events.jsonl` + `AGENTS.md`）。
   目录已有任务文档时会提示，可选择「接管」而不是覆盖。
2. 进入任务详情 → **在任务下开会话**。
   插件确保该目录已注册为工作区（没有就建），连接出一个新会话，绑定到任务，然后跳进去。
3. 正常聊天。每轮结束证据自动入队，攒够 6 轮或空闲 90 秒后管家开始合并。
4. 已有会话想归档进来：详情页下方 **挂载** 里选一个（列出未绑定的 live 与历史会话）。
5. 想立刻看效果：点 **立即归档**。想读管家原文：点 **打开管家会话**。

## 面板

**列表页**：任务卡片显示状态、会话数、最后活动时间、待归档轮次；有归档失败的会直接标红。

**详情页**：

| 区域 | 内容 |
|---|---|
| 头部 | 返回、标题、在任务下开会话、状态徽章 |
| 操作 | 标记待确认 / 恢复进行中、归档 / 取消归档、打开目录 |
| 会话 | 每个会话一行：标题、运行中标记、最后活动、打开 |
| 挂载 | 下拉列出未绑定会话 → 挂载 |
| 文档 | 6 个文件的行数 / 暂无内容；点开可只读预览原始 Markdown |
| 管家 | 状态（空闲 / 正在归档 / 上次归档时间 / 失败原因）、待归档轮次、立即归档、打开管家会话、上次结果摘要 |

会话标题会回写进任务状态：DSH 给会话命名后，面板里的「未命名会话」会自动更新。

## 归档机制

**证据怎么来**

Host 只对**已绑定**的会话累积证据；未绑定会话的事件直接丢弃，零成本。

| 事件 | 取什么 |
|---|---|
| `turn/start` | 开一轮，清空累积器 |
| `user/message` | 用户输入（截断 1200 字） |
| `tool/call` | 工具名（最多 40 个） |
| `assistant/message` | 最终回复（截断 4000 字，取本轮最后一条） |
| `turn/end` | 结束原因：completed / aborted / error / max-tokens / interrupted / blocked / forked |

空证据（无输入、无回复、无工具）直接丢弃，不写进文档。

**什么时候派发**

- 队列 ≥ 6 条，立刻派发；
- 或最新一条放置满 90 秒，扫到就派发；
- 单批最多 12 条，避免一次塞进过多证据；
- 也可以手动点「立即归档」。

**管家做什么**

拿到任务标题、项目目录、文档目录和一批证据，先读文档现状，再合并：

- 结论去重合并，标注来源与时间；
- 冲突以更新的证据为准，并在 `decisions.md` 标注“已被替代”；
- 推测、证据不足的判断只能进 `review.md` 的待确认表；
- 没有新信息时什么都不改，直接说明「本轮无新增」。

**失败与重试**

成功：清队列、推进游标、记录 `lastRunAt` 与结果摘要。
失败：队列保留、记录 `lastError`，同一条证据重试到 3 次后丢弃；归档失败不影响任何会话。

## 数据模型

**`$DSH_HOME/profiles/<profile>/dsh-task/state.json`**（插件私有，不进仓库）

```jsonc
{
  "version": 1,
  "tasks": [{
    "id": "task_mxfvpmzj_azk0uo",
    "title": "测试任务",
    "projectPath": "D:\\dsh\\test_task",
    "docsPath": "D:\\dsh\\test_task\\.dsh-task",
    "status": "active",              // active | review | archived
    "createdAt": "…", "updatedAt": "…",
    "sessions": [{ "id": "session-…", "title": "…", "boundAt": "…", "lastTurnAt": "…" }],
    "steward": {
      "cursor": 8,                   // 已归档批次数
      "queue": [{ "id": "…", "sessionId": "…", "turnId": "…", "at": "…",
                  "status": "completed", "user": ["…"], "final": "…",
                  "tools": ["read"], "files": [], "attempts": 0 }],
      "lastRunAt": "…", "lastError": "", "lastOutput": "…", "lastStopReason": "completed",
      "sessionId": "02b4a866-…",     // 最近一次管家子会话，面板据此提供跳转
      "sessionName": "…"
    }
  }]
}
```

**`<项目目录>/.dsh-task/`**（跟着项目走，建议提交）

| 文件 | 内容 |
|---|---|
| `spec.md` | 目标、验收标准、非目标 |
| `decisions.md` | 关键结论、设计与协作原则、已被替代的结论 |
| `impact.md` | 影响项、模块、状态、证据 |
| `progress.md` | 已完成、进行中、下一步 |
| `review.md` | 待确认事项表 |
| `overview.md` | 平台介绍、端到端流程、关键链路、依赖边界 |
| `events.jsonl` | 每轮证据一行 JSON，只追加 |
| `AGENTS.md` | 目录使用约束（只读说明，不注入业务会话） |

## HTTP 接口

面板用的两条同源路由，也可用于调试或写脚本：

```http
GET /api/dsh-task/state
→ { ok, statePath, tasks[], unboundSessions[], diagnostics{ sessionQuery, agents, subagents, sessions } }
```

```http
POST /api/dsh-task/action
{ "action": "create",  "title": "…", "projectPath": "…", "adopt": false }
{ "action": "status",  "taskId": "…", "status": "active|review|archived" }
{ "action": "rename",  "taskId": "…", "title": "…" }
{ "action": "bind",    "taskId": "…", "sessionId": "…" }
{ "action": "unbind",  "taskId": "…", "sessionId": "…" }
{ "action": "openDocs","taskId": "…" }
{ "action": "readDoc", "taskId": "…", "doc": "spec" }
{ "action": "steward", "taskId": "…" }   // 立即归档
```

## 排障

| 现象 | 原因 | 处理 |
|---|---|---|
| 面板显示「任务服务不可达」 | 同源 HTTP 通路不可用（Electron 走 file:// 时会发生） | 确认 GUI 是 `http://127.0.0.1:<port>`；否则数据层需改 Typert RPC |
| 「挂载」列表是空的 | `diagnostics.sessionQuery=false`，没挂 session-query 后端 | 退回到 live 会话；装 `dsh-session-query-sqlite` 后可得历史会话 |
| 管家一直不跑 | 队列没满 6 条且未过 90 秒；或没有可用父会话 | 点「立即归档」；确认绑定的会话仍是活的 |
| 「上次归档失败：inactive context」 | 插件重载后旧定时器仍在跑（已修复于 0.1.1） | 更新到最新版本；启动时会自动清掉这类遗留错误 |
| 改了 `index.js` 没生效 | Host 侧代码在插件激活时加载 | 插件页关掉再打开本插件 |
| 改了 `client.js` 没生效 | 客户端 bundle 需要重新加载 | 刷新页面（有 `pnpm run dev:web` 时才会热更新） |

## 已知限制

- **证据不含文件变更**：`workspace/changes` 未接入，`files` 字段目前恒为空。
- **管家会话不在侧栏**：子会话被 DSH 隐藏，只能从任务详情里的「打开管家会话」进入。
- **最后活动时间靠内存**：进程重启后回退为会话创建时间。
- **5 秒轮询**：没有 SSE，多标签页之间不实时同步。
- **任务状态不随项目提交**：`state.json` 在 profile 下；换机器需要重新登记任务（文档仍随仓库走）。
- **单进程假设**：没有跨进程写锁，两个 DSH 实例同时跑会互相覆盖 `state.json`。

## 开发

纯 ESM，无构建步骤。

| 文件 | 职责 |
|---|---|
| `index.js` | Host：HTTP 路由、`session/event` 采集、队列、管家派发、生命周期清理 |
| `client.js` | Client：侧栏图标 + 面板（`React.createElement`，无 JSX） |
| `store.js` | 任务状态读写：串行写入 + 临时文件替换；队列、游标、绑定 |
| `docs.js` | 文档骨架生成、空文档判定、概览、证据追加入盘 |
| `steward.js` | 证据裁剪与管家提示词构造 |
| `templates.js` | 6 份文档模板 + 管家约束 |
| `docs/DETAIL.md` | 插件详情页文案 |

约束：

- 不 `require` 任何 `@deepseek-ai/dsh-client-*` 包（宿主会在升级时改内部 API），只用 `react` 与原生元素。
- 颜色只用主题 token（`--dsw-alias-*`），不写死色值。
- 可见文案全部走 `ctx.locale`，`client.js` 顶部 `DICT` 中英同步。
- Host 侧定时器、监听器一律包进 `ctx.effect`，插件重载时要能干净退出。

自检：

```powershell
node --check index.js
node --check client.js
```

行为验证的推荐顺序：新建任务 → 生成骨架 → 在任务下开会话 → 说一句话 → 「立即归档」→ 检查
`.dsh-task/*.md` 是否被合理填充 → 点「打开管家会话」看它是否按证据而不是猜测写。

## 路线图

- 接入 `workspace/changes`，把本轮改动的文件带进证据。
- 管家批次可配置（批大小、空闲窗口、重试次数）走插件 `Config`。
- 任务依赖与排序；会话行的任务徽标（`sidebar.session.row.trailing`）。
- 文档 diff 预览：面板里直接看本轮的变更，而不是全文。
