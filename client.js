/**
 * Client 侧：侧栏一行 + 任务面板。
 *
 * 数据层集中在 api 对象里：当前走同源 HTTP。若运行时不可达，面板会直接报出诊断，
 * 便于判断是否需要改走 Typert RPC。
 *
 * 样式全部走宿主主题 token（--dsw-alias-*），不引用任何 Harness Client 包。
 */

window.__ModuleLoader__.load({
  id: "@local/dsh-task",
  factory(require) {
    const React = require("react");
    const h = React.createElement;
    const { useState, useEffect, useCallback, useRef, Component } = React;

    const PANEL_ID = "dsh-task";
    const NS = "dsh-task";
    const POLL_MS = 5000;

    const DICT = {
      zh: {
        panel: "任务",
        title: "任务",
        subtitle: "跨会话的任务文档，由管家在每轮结束后自动并入",
        newTask: "新建任务",
        loading: "正在读取任务…",
        loadFailed: "读取任务失败",
        retry: "重试",
        dismiss: "关闭",
        empty: "还没有任务",
        emptyHint: "建一个任务，把相关会话挂到它下面。每轮结束后由管家会话把证据并进任务文档，业务对话不受影响。",
        sessionsCount: "{count} 个会话",

        createName: "任务名称",
        createNamePlaceholder: "例如：分屏对话浏览器探索",
        createProject: "项目目录",
        createProjectPlaceholder: "选择或输入项目目录",
        pickDirectory: "选择…",
        createSubmit: "创建任务",
        cancel: "取消",
        createBusy: "正在创建…",
        createAdopt: "该目录已存在任务文档，仍要新建任务",
        createHint: "目录需要已存在，任务文档会生成在其中的 .dsh-task/ 里",

        statusActive: "进行中",
        statusReview: "待确认",
        statusArchived: "已归档",
        markReview: "标记待确认",
        markActive: "恢复进行中",
        archive: "归档",
        unarchive: "取消归档",
        back: "返回",

        sessions: "会话",
        sessionsEmpty: "还没有会话。点右上角「在任务下开会话」，或从下面选一个已有会话挂进来。",
        startSession: "在任务下开会话",
        starting: "正在创建会话…",
        open: "打开",
        bindLabel: "选择要挂载的会话",
        bind: "挂载",
        bindEmpty: "没有可挂载的会话",

        docs: "文档",
        docsHint: "管家只维护这些文件，业务会话不写文档",
        docsEmpty: "文档还没有生成",
        openDocs: "打开目录",
        docEmpty: "暂无内容",
        docMissing: "未生成",
        docLoading: "正在读取文档…",
        docLines: "{count} 行",

        steward: "管家",
        stewardRunning: "正在归档…",
        stewardFailed: "上次归档失败",
        stewardNever: "还没有归档过",
        stewardQueueEmpty: "暂无待归档轮次",
        stewardLastRun: "上次归档：{time}",
        stewardQueue: "待归档 {count} 轮",
        stewardSession: "管家会话",
        stewardOpen: "打开管家会话",
        stewardNoSession: "还没有管家会话",
        stewardOutput: "上次结果",
        runNow: "立即归档",

        sessionRunning: "运行中",
        timeJustNow: "刚刚",
        timeMinutes: "{count} 分钟前",
        timeHours: "{count} 小时前",
        timeDays: "{count} 天前",
        timeNever: "从未",

        fetchFailed: "任务服务不可达",
        fetchHint: "面板通过同源 HTTP 访问 Host 路由。如果持续出现这条提示，说明该通路在当前运行时不可用，数据层需要改走 Typert RPC。",
        actionFailed: "操作失败",
      },
      en: {
        panel: "Tasks",
        title: "Tasks",
        subtitle: "Task documents across sessions, merged by the steward after each turn",
        newTask: "New task",
        loading: "Loading tasks…",
        loadFailed: "Could not load tasks",
        retry: "Retry",
        dismiss: "Dismiss",
        empty: "No tasks yet",
        emptyHint: "Create a task and attach the sessions that belong to it. After each turn a steward session merges the evidence into the task documents; your working conversation is untouched.",
        sessionsCount: "{count} sessions",

        createName: "Task name",
        createNamePlaceholder: "For example: split-view browser exploration",
        createProject: "Project directory",
        createProjectPlaceholder: "Choose or type a project directory",
        pickDirectory: "Choose…",
        createSubmit: "Create task",
        cancel: "Cancel",
        createBusy: "Creating…",
        createAdopt: "This directory already has task documents; create a task anyway",
        createHint: "The directory must exist; task documents are created in its .dsh-task/ folder",

        statusActive: "In progress",
        statusReview: "Awaiting review",
        statusArchived: "Archived",
        markReview: "Mark for review",
        markActive: "Resume",
        archive: "Archive",
        unarchive: "Unarchive",
        back: "Back",

        sessions: "Sessions",
        sessionsEmpty: "No sessions yet. Use “Start a session under this task”, or attach an existing one below.",
        startSession: "Start a session under this task",
        starting: "Starting session…",
        open: "Open",
        bindLabel: "Pick a session to attach",
        bind: "Attach",
        bindEmpty: "No attachable sessions",

        docs: "Documents",
        docsHint: "The steward only maintains these files; working sessions never write docs",
        docsEmpty: "Documents have not been generated",
        openDocs: "Open directory",
        docEmpty: "no content",
        docMissing: "missing",
        docLoading: "Loading document…",
        docLines: "{count} lines",

        steward: "Steward",
        stewardRunning: "Archiving…",
        stewardFailed: "Last archive failed",
        stewardNever: "Not archived yet",
        stewardQueueEmpty: "Nothing queued yet",
        stewardLastRun: "Last archive: {time}",
        stewardQueue: "{count} turns queued",
        stewardSession: "Steward session",
        stewardOpen: "Open steward session",
        stewardNoSession: "No steward session yet",
        stewardOutput: "Last result",
        runNow: "Archive now",

        sessionRunning: "running",
        timeJustNow: "just now",
        timeMinutes: "{count} min ago",
        timeHours: "{count} h ago",
        timeDays: "{count} d ago",
        timeNever: "never",

        fetchFailed: "Task service unreachable",
        fetchHint: "The panel reaches the Host over same-origin HTTP. If this persists, that path is unavailable in this runtime, so the data layer must move to Typert RPC.",
        actionFailed: "Action failed",
      },
    };

    // ---------- 数据层 ----------

    const api = {
      async state() {
        const response = await fetch("/api/dsh-task/state", { headers: { accept: "application/json" } });
        const payload = await response.json().catch(() => null);
        if (!response.ok || !payload?.ok) throw new Error(payload?.error || `HTTP ${response.status}`);
        return payload;
      },
      async action(body) {
        const response = await fetch("/api/dsh-task/action", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        });
        const payload = await response.json().catch(() => null);
        if (!response.ok || !payload?.ok) {
          const error = new Error(payload?.error || `HTTP ${response.status}`);
          error.adoptRequired = Boolean(payload?.adoptRequired);
          throw error;
        }
        return payload;
      },
    };

    // ---------- 样式 ----------
    // 只用宿主主题 token；组件卸载时 <style> 随树一起移除。

    const CSS = `
.dt-page { height: 100%; min-height: 0; overflow: auto; box-sizing: border-box;
  background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary);
  font-family: var(--dsw-font-family); container-type: inline-size; }
.dt-inner { max-width: 880px; margin: 0 auto; padding: 0 20px 56px; }

.dt-header { position: sticky; top: 0; z-index: 2; display: flex; align-items: flex-start; gap: 16px;
  padding: 20px 0 14px; background: var(--dsw-alias-bg-base); }
.dt-header-main { flex: 1; min-width: 0; }
.dt-h1 { display: flex; align-items: center; gap: 8px; margin: 0; font-size: 16px; font-weight: 600;
  line-height: 1.4; letter-spacing: -0.01em; }
.dt-sub { margin: 4px 0 0; font-size: 12px; line-height: 1.55; color: var(--dsw-alias-label-caption); }
.dt-headline { flex: 1; min-width: 0; }
.dt-title { margin: 0; font-size: 16px; font-weight: 600; line-height: 1.4; word-break: break-word; }

.dt-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 30px;
  padding: 0 12px; border: 1px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-sm);
  background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px;
  line-height: 1; cursor: pointer; white-space: nowrap;
  transition: background .12s ease, border-color .12s ease, opacity .12s ease; }
.dt-btn:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
.dt-btn:active:not(:disabled) { background: var(--dsw-alias-interactive-bg-active); }
.dt-btn:focus-visible { outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color); outline-offset: 1px; }
.dt-btn:disabled { opacity: .45; cursor: default; }
.dt-btn-primary { border-color: transparent; background: var(--dsw-alias-button-primary-fill);
  color: var(--dsw-alias-label-primary-foreground); }
.dt-btn-primary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover); }
.dt-btn-danger:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover-danger); }
.dt-icon-btn { display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px;
  flex: none; border: 1px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-sm);
  background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 15px;
  line-height: 1; cursor: pointer; transition: background .12s ease, color .12s ease; }
.dt-icon-btn:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.dt-icon-btn:focus-visible { outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color); outline-offset: 1px; }

.dt-card { border: 0.5px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-card-fill); padding: 14px 16px; }

.dt-list { display: flex; flex-direction: column; gap: 8px; }
.dt-task { display: flex; align-items: flex-start; gap: 11px; width: 100%; box-sizing: border-box;
  padding: 13px 15px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-card-fill); color: inherit; font: inherit; text-align: left; cursor: pointer;
  transition: background .12s ease, border-color .12s ease; }
.dt-task:hover { background: var(--dsw-alias-card-fill-hover); border-color: var(--dsw-alias-border-l2); }
.dt-task:focus-visible { outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color); outline-offset: 1px; }
.dt-task-body { flex: 1; min-width: 0; }
.dt-task-title { display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 600;
  line-height: 1.4; word-break: break-word; }
.dt-task-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; margin-top: 5px;
  font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-caption); }
.dt-sep { color: var(--dsw-alias-label-caption); }
.dt-chevron { flex: none; align-self: center; color: var(--dsw-alias-label-caption); font-size: 15px;
  transition: color .12s ease, transform .12s ease; }
.dt-task:hover .dt-chevron { color: var(--dsw-alias-label-secondary); transform: translateX(1px); }

.dt-dot { width: 7px; height: 7px; flex: none; border-radius: 50%; margin-top: 6px;
  background: var(--dsw-alias-label-tertiary); }
.dt-dot-inline { margin-top: 0; }
.dt-dot-active { background: var(--dsw-alias-state-success-primary); }
.dt-dot-review { background: var(--dsw-alias-state-warn-primary); }
.dt-dot-error { background: var(--dsw-alias-state-error-primary); }
.dt-dot-idle { background: var(--dsw-alias-label-caption); }
.dt-dot-running { background: var(--dsw-alias-state-business-primary); animation: dt-pulse 1.6s ease-in-out infinite; }
@keyframes dt-pulse { 0%, 100% { opacity: 1; } 50% { opacity: .35; } }

.dt-chip { display: inline-flex; align-items: center; flex: none; height: 19px; padding: 0 7px;
  border-radius: var(--dsw-radius-sm); border: 1px solid transparent;
  background: var(--dsw-alias-button-ghost-active-fill); font-size: 11px; font-weight: 500;
  line-height: 1; color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.dt-chip-warn { background: var(--dsw-alias-state-warn-secondary); color: var(--dsw-alias-state-warn-label); }
.dt-chip-accent { background: transparent; border-color: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-brand-text); }
.dt-count { display: inline-flex; align-items: center; flex: none; height: 18px; min-width: 18px;
  padding: 0 6px; border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-button-ghost-active-fill);
  font-size: 11px; font-weight: 600; line-height: 1; color: var(--dsw-alias-label-secondary); }

.dt-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 2px 0 0; }

.dt-section { margin-top: 26px; }
.dt-section-head { display: flex; align-items: center; gap: 8px; margin-bottom: 9px; }
.dt-section-title { font-size: 12px; font-weight: 600; letter-spacing: .02em;
  color: var(--dsw-alias-label-caption); }
.dt-section-note { font-size: 12px; color: var(--dsw-alias-label-caption); }

.dt-row { display: flex; align-items: center; gap: 10px; padding: 10px 12px;
  border: 0.5px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-card-fill); transition: border-color .12s ease, background .12s ease; }
.dt-row + .dt-row { margin-top: 6px; }
.dt-row:hover { background: var(--dsw-alias-interactive-bg-hover); border-color: var(--dsw-alias-border-l2); }
.dt-row-main { flex: 1; min-width: 0; }
.dt-row-title { font-size: 13px; font-weight: 500; line-height: 1.4; overflow: hidden;
  text-overflow: ellipsis; white-space: nowrap; }
.dt-row-meta { margin-top: 2px; font-size: 12px; color: var(--dsw-alias-label-caption); }
.dt-avatar { display: flex; align-items: center; justify-content: center; width: 26px; height: 26px;
  flex: none; border-radius: var(--dsw-radius-sm); border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-button-ghost-active-fill); font-size: 12px; font-weight: 600;
  color: var(--dsw-alias-label-secondary); }

.dt-docs { display: grid; grid-template-columns: repeat(auto-fill, minmax(158px, 1fr)); gap: 8px; }
.dt-doc { display: flex; flex-direction: column; gap: 3px; padding: 11px 12px;
  border: 0.5px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-card-fill); }
.dt-doc-name { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px;
  line-height: 1.4; color: var(--dsw-alias-label-primary); overflow: hidden; text-overflow: ellipsis;
  white-space: nowrap; }
.dt-doc-meta { font-size: 11px; line-height: 1.4; color: var(--dsw-alias-label-caption); }

.dt-output { margin-top: 10px; max-height: 180px; overflow: auto; padding: 10px 12px;
  border: 0.5px solid var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-markdown-code-block); font-size: 12px; line-height: 1.65;
  color: var(--dsw-alias-label-secondary); white-space: pre-wrap; word-break: break-word; }

.dt-field { display: flex; flex-direction: column; gap: 5px; }
.dt-label { font-size: 12px; font-weight: 500; color: var(--dsw-alias-label-secondary); }
.dt-hint { font-size: 12px; line-height: 1.55; color: var(--dsw-alias-label-caption); }
.dt-input { width: 100%; height: 32px; box-sizing: border-box; padding: 0 10px;
  border-radius: var(--dsw-radius-sm); border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit;
  font-size: 13px; }
.dt-input:focus-visible { outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color); outline-offset: 0; }
.dt-pick { display: flex; align-items: center; gap: 8px; }
.dt-check { display: flex; align-items: center; gap: 7px; font-size: 12px;
  color: var(--dsw-alias-label-secondary); cursor: pointer; }
.dt-form-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 2px; }

.dt-banner { display: flex; align-items: flex-start; gap: 8px; margin-bottom: 14px; padding: 10px 12px;
  border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-card-fill); font-size: 12px; line-height: 1.6;
  color: var(--dsw-alias-state-error-primary); }
.dt-banner-text { flex: 1; min-width: 0; word-break: break-word; }
.dt-banner-close { flex: none; height: 20px; padding: 0 6px; border: 0; border-radius: var(--dsw-radius-sm);
  background: transparent; color: var(--dsw-alias-label-tertiary); font: inherit; font-size: 12px;
  line-height: 1; cursor: pointer; }
.dt-banner-close:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.dt-error { font-size: 12px; line-height: 1.6; color: var(--dsw-alias-state-error-primary); }
.dt-error-row { display: flex; align-items: flex-start; gap: 7px; margin-top: 7px; }

.dt-empty { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 6px;
  margin-top: 8px; padding: 44px 24px; border: 1px dashed var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md); background: var(--dsw-alias-card-fill); }
.dt-empty-icon { display: flex; align-items: center; justify-content: center; width: 36px; height: 36px;
  margin-bottom: 4px; border-radius: var(--dsw-radius-sm); border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-button-ghost-active-fill); color: var(--dsw-alias-label-tertiary); }
.dt-empty-title { font-size: 14px; font-weight: 600; }
.dt-empty-hint { max-width: 400px; font-size: 12px; line-height: 1.65;
  color: var(--dsw-alias-label-caption); }

.dt-loading { display: flex; align-items: center; gap: 8px; padding: 18px 0;
  font-size: 12px; color: var(--dsw-alias-label-caption); }

@container (max-width: 460px) {
  .dt-header { flex-wrap: wrap; }
  .dt-h1 { font-size: 15px; }
  .dt-inner { padding: 0 16px 48px; }
}

@media (prefers-reduced-motion: reduce) {
  .dt-dot-running { animation: none; }
  .dt-btn, .dt-icon-btn, .dt-task, .dt-row, .dt-chevron { transition: none; }
}
.dt-doc { cursor: pointer; text-align: left; font: inherit; color: inherit; }
.dt-doc:hover { background: var(--dsw-alias-card-fill-hover); border-color: var(--dsw-alias-border-l2); }
.dt-doc:focus-visible { outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color); outline-offset: 1px; }

.dt-overlay { position: fixed; inset: 0; z-index: 50; display: flex; align-items: center; justify-content: center;
  padding: 24px; background: var(--dsw-alias-bg-mask-2); }
.dt-modal { display: flex; flex-direction: column; width: min(720px, 100%); max-height: min(78vh, 640px);
  background: var(--dsw-alias-bg-layer-1); border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md); overflow: hidden; }
.dt-modal-head { display: flex; align-items: center; gap: 10px; padding: 10px 12px 10px 16px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l1); }
.dt-modal-title { flex: 1; min-width: 0; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dt-modal-body { margin: 0; padding: 16px; overflow: auto; white-space: pre-wrap; word-break: break-word;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; line-height: 1.7;
  color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); }
`;

    // ---------- 工具 ----------

    /** 渲染异常时不至于把整个槽位打空：兜住错误，给出可读提示。 */
    class PanelBoundary extends Component {
      constructor(props) {
        super(props);
        this.state = { error: null };
      }

      static getDerivedStateFromError(error) {
        return { error };
      }

      render() {
        const t = this.props.t;
        if (!this.state.error) return this.props.children;
        const message = String(this.state.error?.message || this.state.error);
        return h("div", { className: "dt-page" },
          h("style", null, CSS),
          h("div", { className: "dt-inner" },
            h("div", { className: "dt-banner", style: { marginTop: 24 } },
              h("span", { className: "dt-banner-text" }, `${t("loadFailed")}：${message}`),
              h("button", {
                type: "button",
                className: "dt-btn",
                onClick: () => this.setState({ error: null }),
              }, t("retry")))));
      }
    }

    function timeText(iso, t) {
      if (!iso) return t("timeNever");
      const stamp = new Date(iso).getTime();
      if (!Number.isFinite(stamp)) return t("timeNever");
      const minutes = Math.floor((Date.now() - stamp) / 60000);
      if (minutes < 1) return t("timeJustNow");
      if (minutes < 60) return t("timeMinutes", { count: minutes });
      const hours = Math.floor(minutes / 60);
      if (hours < 24) return t("timeHours", { count: hours });
      return t("timeDays", { count: Math.floor(hours / 24) });
    }

    function statusText(status, t) {
      if (status === "review") return t("statusReview");
      if (status === "archived") return t("statusArchived");
      return t("statusActive");
    }

    function statusDot(status) {
      if (status === "review") return "dt-dot dt-dot-review";
      if (status === "archived") return "dt-dot dt-dot-idle";
      return "dt-dot dt-dot-active";
    }

    function initials(name) {
      const text = String(name || "").trim();
      if (!text) return "·";
      const first = Array.from(text)[0] || "·";
      return first.toUpperCase();
    }

    function Meta({ t, sessionCount, queueCount, time }) {
      const parts = [];
      parts.push(t("sessionsCount", { count: sessionCount }));
      if (queueCount > 0) parts.push(t("stewardQueue", { count: queueCount }));
      parts.push(timeText(time, t));
      return h("div", { className: "dt-task-meta" },
        parts.map((text, index) => [
          index > 0 ? h("span", { key: `sep${index}`, className: "dt-sep" }, "·") : null,
          h("span", { key: `part${index}` }, text),
        ]));
    }

    // ---------- 组件 ----------

    function TaskIcon({ size }) {
      const edge = size || 16;
      return h(
        "svg",
        {
          width: edge,
          height: edge,
          viewBox: "0 0 24 24",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: 1.7,
          strokeLinecap: "round",
          strokeLinejoin: "round",
          "aria-hidden": true,
        },
        h("rect", { x: 3, y: 5, width: 13, height: 15, rx: 2.2, opacity: 0.55 }),
        h("path", { d: "M7.5 3h11a2 2 0 0 1 2 2v12" }),
        h("path", { d: "M6.6 12.4l2.3 2.3 4.2-4.6" }),
      );
    }

    function CreateForm({ onCreate, onCancel, onPickDirectory, t }) {
      const [title, setTitle] = useState("");
      const [projectPath, setProjectPath] = useState("");
      const [adopt, setAdopt] = useState(false);
      const [conflict, setConflict] = useState(false);
      const [error, setError] = useState("");
      const [busy, setBusy] = useState(false);

      const submit = useCallback(async () => {
        if (!title.trim() || !projectPath.trim()) {
          setError(t("createProject"));
          return;
        }
        setBusy(true);
        setError("");
        try {
          await onCreate({ title: title.trim(), projectPath: projectPath.trim(), adopt });
        } catch (err) {
          setError(String(err.message || err));
          setConflict(Boolean(err.adoptRequired));
        } finally {
          setBusy(false);
        }
      }, [title, projectPath, adopt, onCreate, t]);

      return h(
        "div",
        { className: "dt-card", style: { marginBottom: 10 } },
        h("div", { style: { display: "grid", gap: 12 } },
          h("div", { className: "dt-field" },
            h("label", { className: "dt-label", htmlFor: "dt-create-name" }, t("createName")),
            h("input", {
              id: "dt-create-name",
              className: "dt-input",
              value: title,
              placeholder: t("createNamePlaceholder"),
              onChange: (event) => setTitle(event.target.value),
            })),
          h("div", { className: "dt-field" },
            h("label", { className: "dt-label", htmlFor: "dt-create-path" }, t("createProject")),
            h("div", { className: "dt-pick" },
              h("input", {
                id: "dt-create-path",
                className: "dt-input",
                value: projectPath,
                placeholder: t("createProjectPlaceholder"),
                onChange: (event) => setProjectPath(event.target.value),
              }),
              h("button", {
                type: "button",
                className: "dt-btn",
                onClick: async () => {
                  try {
                    const picked = await onPickDirectory();
                    if (picked) setProjectPath(picked);
                  } catch (err) {
                    setError(String(err.message || err));
                  }
                },
              }, t("pickDirectory"))),
            h("div", { className: "dt-hint" }, t("createHint"))),
          conflict
            ? h("label", { className: "dt-check" },
                h("input", { type: "checkbox", checked: adopt, onChange: (event) => setAdopt(event.target.checked) }),
                t("createAdopt"))
            : null,
          error ? h("div", { className: "dt-error" }, error) : null,
          h("div", { className: "dt-form-actions" },
            h("button", { type: "button", className: "dt-btn", onClick: onCancel }, t("cancel")),
            h("button", { type: "button", className: "dt-btn dt-btn-primary", disabled: busy, onClick: submit },
              busy ? t("createBusy") : t("createSubmit"))),
        ),
      );
    }

    function StewardCard({ task, onOpenSession, onAction, t }) {
      const steward = task.steward;
      const [pending, setPending] = useState(false);
      const busy = steward.running || pending;
      const queued = steward.queue.length;
      const dot = busy
        ? "dt-dot dt-dot-running dt-dot-inline"
        : steward.lastError
          ? "dt-dot dt-dot-error dt-dot-inline"
          : steward.lastRunAt
            ? "dt-dot dt-dot-active dt-dot-inline"
            : "dt-dot dt-dot-idle dt-dot-inline";
      const status = busy
        ? t("stewardRunning")
        : steward.lastError
          ? t("stewardFailed")
          : steward.lastRunAt
            ? t("stewardLastRun", { time: timeText(steward.lastRunAt, t) })
            : t("stewardNever");

      return h("div", { className: "dt-card" },
        h("div", { style: { display: "flex", alignItems: "center", gap: 9, flexWrap: "wrap" } },
          h("span", { className: dot, "aria-hidden": true }),
          h("span", { style: { flex: 1, minWidth: 140, fontSize: 13, fontWeight: 500 } }, status),
          h("span", { className: "dt-chip" }, t("stewardQueue", { count: queued })),
          h("button", {
            type: "button",
            className: "dt-btn",
            disabled: busy || queued === 0,
            title: queued === 0 ? t("stewardQueueEmpty") : undefined,
            onClick: async () => {
              setPending(true);
              try {
                await onAction({ action: "steward", taskId: task.id });
              } finally {
                setPending(false);
              }
            },
          }, busy ? t("stewardRunning") : t("runNow"))),
        steward.lastError ? h("div", { className: "dt-error-row" }, h("span", { className: "dt-error" }, steward.lastError)) : null,
        h("div", { style: { display: "flex", alignItems: "center", gap: 10, marginTop: 12 } },
          h("span", { style: { flex: 1, fontSize: 12, color: "var(--dsw-alias-label-caption)" } }, t("stewardSession")),
          steward.sessionId
            ? h("button", { type: "button", className: "dt-btn", onClick: () => onOpenSession(steward.sessionId) }, t("stewardOpen"))
            : h("span", { className: "dt-hint" }, t("stewardNoSession"))),
        steward.lastOutput
          ? h("div", null,
              h("div", { className: "dt-section-note", style: { marginTop: 10 } }, t("stewardOutput")),
              h("div", { className: "dt-output" }, steward.lastOutput))
          : null,
      );
    }

    function DocGrid({ task, t, onOpen }) {
      if (!task.docs.exists) {
        return h("div", { className: "dt-hint" }, t("docsEmpty"));
      }
      return h("div", { className: "dt-docs" },
        task.docs.files.map((file) =>
          h("button", {
            key: file.name,
            type: "button",
            className: "dt-doc",
            title: file.name,
            onClick: () => onOpen(file),
          },
            h("div", { className: "dt-doc-name" }, file.name),
            h("div", { className: "dt-doc-meta" },
              !file.exists
                ? t("docMissing")
                : file.empty
                  ? t("docEmpty")
                  : t("docLines", { count: file.lines })))));
    }

    function Detail({ task, data, onAction, onBack, onOpenSession, onStart, onReadDoc, starting, t }) {
      const [bindId, setBindId] = useState("");
      const [preview, setPreview] = useState(null);
      const candidates = data.unboundSessions || [];
      const toggleStatus = task.status === "review" ? "active" : "review";
      const lastActivity = task.sessions[0]?.lastActivityAt || task.updatedAt;

      const closePreview = useCallback(() => setPreview(null), []);

      const openDoc = useCallback(async (file) => {
        setPreview({ name: file.name, content: "", error: "", loading: true });
        try {
          const content = await onReadDoc(task.id, file.name.replace(/\.md$/, ""));
          setPreview({ name: file.name, content, error: "", loading: false });
        } catch (err) {
          setPreview({ name: file.name, content: "", error: String(err.message || err), loading: false });
        }
      }, [onReadDoc, task.id]);

      useEffect(() => {
        if (!preview) return undefined;
        const onKey = (event) => {
          if (event.key === "Escape") closePreview();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
      }, [preview, closePreview]);

      return h("div", null,
        h("div", { className: "dt-header" },
          h("button", { type: "button", className: "dt-icon-btn", onClick: onBack, "aria-label": t("back"), title: t("back") }, "←"),
          h("div", { className: "dt-headline" },
            h("h1", { className: "dt-title" }, task.title),
            h("div", { className: "dt-task-meta", style: { marginTop: 4 } },
              h("span", { className: "dt-dot " + (task.status === "review" ? "dt-dot-review" : task.status === "archived" ? "dt-dot-idle" : "dt-dot-active"), style: { marginTop: 0 }, "aria-hidden": true }),
              h("span", null, statusText(task.status, t)),
              h("span", { className: "dt-sep" }, "·"),
              h("span", null, t("sessionsCount", { count: task.sessions.length })),
              h("span", { className: "dt-sep" }, "·"),
              h("span", null, timeText(lastActivity, t)))),
          h("button", {
            type: "button",
            className: "dt-btn dt-btn-primary",
            disabled: starting,
            onClick: () => onStart(task),
          }, starting ? t("starting") : t("startSession"))),

        h("div", { className: "dt-toolbar" },
          h("button", {
            type: "button",
            className: "dt-btn",
            onClick: () => onAction({ action: "status", taskId: task.id, status: toggleStatus }),
          }, task.status === "review" ? t("markActive") : t("markReview")),
          h("button", {
            type: "button",
            className: "dt-btn dt-btn-danger",
            onClick: () => onAction({ action: "status", taskId: task.id, status: task.status === "archived" ? "active" : "archived" }),
          }, task.status === "archived" ? t("unarchive") : t("archive")),
          h("button", {
            type: "button",
            className: "dt-btn",
            onClick: () => onAction({ action: "openDocs", taskId: task.id }),
          }, t("openDocs"))),

        h("div", { className: "dt-section" },
          h("div", { className: "dt-section-head" },
            h("span", { className: "dt-section-title" }, t("sessions")),
            h("span", { className: "dt-count" }, String(task.sessions.length))),
          task.sessions.length
            ? h("div", null, task.sessions.map((session) =>
                h("div", { key: session.id, className: "dt-row" },
                  h("span", { className: "dt-avatar", "aria-hidden": true }, initials(session.title)),
                  h("div", { className: "dt-row-main" },
                    h("div", { className: "dt-row-title", title: session.title || session.id }, session.title || session.id),
                    h("div", { className: "dt-row-meta" }, timeText(session.lastActivityAt, t))),
                  session.running ? h("span", { className: "dt-chip dt-chip-accent" }, t("sessionRunning")) : null,
                  h("button", { type: "button", className: "dt-btn", onClick: () => onOpenSession(session.id) }, t("open")))))
            : h("div", { className: "dt-hint" }, t("sessionsEmpty")),
          candidates.length
            ? h("div", { style: { display: "flex", alignItems: "center", gap: 8, marginTop: 10 } },
                h("select", {
                  className: "dt-input",
                  style: { flex: 1, paddingRight: 6 },
                  value: bindId,
                  "aria-label": t("bindLabel"),
                  onChange: (event) => setBindId(event.target.value),
                },
                  h("option", { value: "" }, t("bindLabel")),
                  candidates.map((row) => h("option", { key: row.id, value: row.id }, `${row.title} · ${row.cwd}`))),
                h("button", {
                  type: "button",
                  className: "dt-btn",
                  disabled: !bindId,
                  onClick: () => { onAction({ action: "bind", taskId: task.id, sessionId: bindId }); setBindId(""); },
                }, t("bind")))
            : h("div", { className: "dt-hint", style: { marginTop: 10 } }, t("bindEmpty"))),

        h("div", { className: "dt-section" },
          h("div", { className: "dt-section-head" },
            h("span", { className: "dt-section-title" }, t("docs")),
            h("span", { className: "dt-section-note" }, t("docsHint"))),
          h(DocGrid, { task, t, onOpen: openDoc })),

        h("div", { className: "dt-section" },
          h("div", { className: "dt-section-head" },
            h("span", { className: "dt-section-title" }, t("steward"))),
          h(StewardCard, { task, onOpenSession, onAction, t })),

        preview
          ? h("div", { className: "dt-overlay", onClick: closePreview },
              h("div", {
                className: "dt-modal",
                role: "dialog",
                "aria-modal": "true",
                "aria-label": preview.name,
                onClick: (event) => event.stopPropagation(),
              },
                h("div", { className: "dt-modal-head" },
                  h("span", { className: "dt-modal-title" }, preview.name),
                  h("button", {
                    type: "button",
                    className: "dt-icon-btn",
                    title: t("dismiss"),
                    "aria-label": t("dismiss"),
                    onClick: closePreview,
                  }, "×")),
                preview.loading
                  ? h("div", { className: "dt-loading", style: { padding: "18px 16px" } }, t("docLoading"))
                  : preview.error
                    ? h("pre", { className: "dt-modal-body" }, preview.error)
                    : h("pre", { className: "dt-modal-body" }, preview.content || t("docEmpty"))))
          : null,
      );
    }

    function TaskPanel(props) {
      const { t } = props;
      const [data, setData] = useState(null);
      const [loadError, setLoadError] = useState("");
      const [actionError, setActionError] = useState("");
      const [creating, setCreating] = useState(false);
      const [selected, setSelected] = useState("");
      const [starting, setStarting] = useState("");
      const requestRef = useRef(0);
      const pageRef = useRef(null);
      const banner = actionError || loadError;

      const load = useCallback(async () => {
        const seq = ++requestRef.current;
        try {
          const payload = await api.state();
          if (seq !== requestRef.current) return;
          setData(payload);
          setLoadError("");
        } catch (err) {
          if (seq !== requestRef.current) return;
          setLoadError(String(err.message || err));
        }
      }, []);

      useEffect(() => {
        load();
        const timer = window.setInterval(() => {
          if (!document.hidden) load();
        }, POLL_MS);
        return () => window.clearInterval(timer);
      }, [load]);

      // 列表 ↔ 详情共用同一个滚动容器，切换时回到顶部。
      useEffect(() => {
        const node = pageRef.current;
        if (node && typeof node.scrollTo === "function") node.scrollTo({ top: 0 });
      }, [selected, creating]);

      const runAction = useCallback(async (body) => {
        requestRef.current += 1; // 作废进行中的轮询结果，避免旧数据盖掉操作结果
        try {
          const payload = await api.action(body);
          if (payload.tasks) {
            setData((previous) => (previous ? { ...previous, tasks: payload.tasks } : previous));
          }
          setActionError("");
          await load();
        } catch (err) {
          setActionError(String(err.message || err));
        }
      }, [load]);

      const create = useCallback(async (input) => {
        const payload = await api.action({ action: "create", ...input });
        setActionError("");
        setCreating(false);
        setSelected(payload.task.id);
        await load();
      }, [load]);

      const openSession = useCallback((sessionId) => {
        try {
          props.openSession(sessionId);
        } catch (err) {
          setActionError(String(err.message || err));
        }
      }, [props]);

      // 文档只读预览：Host 已有 readDoc 路由，读回原始 Markdown。
      const readDoc = useCallback(async (taskId, name) => {
        const payload = await api.action({ action: "readDoc", taskId, doc: name });
        return String(payload.content ?? "");
      }, []);

      // 在任务项目目录下开新会话：确保工作区存在 → 连接出会话 → 绑到任务 → 打开它。
      const startSessionInTask = useCallback(async (task) => {
        setStarting(task.id);
        setActionError("");
        try {
          const sessionId = await props.startSession(task);
          if (sessionId) await runAction({ action: "bind", taskId: task.id, sessionId });
        } catch (err) {
          setActionError(String(err.message || err));
        } finally {
          setStarting("");
        }
      }, [props, runAction]);

      const tasks = data?.tasks || [];
      const current = tasks.find((task) => task.id === selected);

      let body;
      if (loadError && !data) {
        body = h("div", { className: "dt-card" },
          h("div", { style: { fontSize: 14, fontWeight: 600, marginBottom: 6 } }, t("fetchFailed")),
          h("div", { className: "dt-error" }, loadError),
          h("div", { className: "dt-hint", style: { marginTop: 8 } }, t("fetchHint")),
          h("div", { style: { marginTop: 12 } },
            h("button", { type: "button", className: "dt-btn", onClick: load }, t("retry"))));
      } else if (!data) {
        body = h("div", { className: "dt-loading" }, h("span", { className: "dt-dot dt-dot-running dt-dot-inline", "aria-hidden": true }), t("loading"));
      } else if (current) {
        body = h(Detail, {
          key: current.id,
          task: current,
          data,
          onAction: runAction,
          onBack: () => setSelected(""),
          onOpenSession: openSession,
          onStart: startSessionInTask,
          onReadDoc: readDoc,
          starting: starting === current.id,
          t,
        });
      } else {
        body = h("div", null,
          creating
            ? h(CreateForm, { onCreate: create, onCancel: () => setCreating(false), onPickDirectory: props.pickDirectory, t })
            : null,
          tasks.length === 0 && !creating
            ? h("div", { className: "dt-empty" },
                h("div", { className: "dt-empty-icon" }, h(TaskIcon, { size: 18 })),
                h("div", { className: "dt-empty-title" }, t("empty")),
                h("div", { className: "dt-empty-hint" }, t("emptyHint")),
                h("button", {
                  type: "button",
                  className: "dt-btn dt-btn-primary",
                  style: { marginTop: 10 },
                  onClick: () => { setSelected(""); setCreating(true); },
                }, t("newTask")))
            : h("div", { className: "dt-list" }, tasks.map((task) =>
                h("div", {
                  key: task.id,
                  role: "button",
                  tabIndex: 0,
                  className: "dt-task",
                  onClick: () => setSelected(task.id),
                  onKeyDown: (event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      setSelected(task.id);
                    }
                  },
                },
                  h("span", { className: statusDot(task.status), "aria-hidden": true }),
                  h("div", { className: "dt-task-body" },
                    h("div", { className: "dt-task-title" },
                      h("span", null, task.title),
                      task.status === "review"
                        ? h("span", { className: "dt-chip dt-chip-warn" }, statusText(task.status, t))
                        : task.status === "archived"
                          ? h("span", { className: "dt-chip" }, statusText(task.status, t))
                          : null),
                    h(Meta, {
                      t,
                      sessionCount: task.sessions.length,
                      queueCount: task.steward.queue.length,
                      time: task.sessions[0]?.lastActivityAt || task.updatedAt,
                    }),
                    task.steward.lastError
                      ? h("div", { className: "dt-error-row" }, h("span", { className: "dt-error" }, task.steward.lastError))
                      : null),
                  h("span", { className: "dt-chevron", "aria-hidden": true }, "›")))));
      }

      return h(PanelBoundary, { t },
        h("div", { className: "dt-page", ref: pageRef },
          h("style", null, CSS),
          h("div", { className: "dt-inner" },
            h("div", { className: "dt-header" },
              h("div", { className: "dt-header-main" },
                h("h1", { className: "dt-h1" },
                  t("title"),
                  tasks.length ? h("span", { className: "dt-count" }, String(tasks.length)) : null),
                h("p", { className: "dt-sub" }, t("subtitle"))),
              tasks.length || creating
                ? h("button", {
                    type: "button",
                    className: "dt-btn dt-btn-primary",
                    onClick: () => { setSelected(""); setCreating(true); },
                  }, t("newTask"))
                : null),
            banner
              ? h("div", { className: "dt-banner", role: "alert" },
                  h("span", { className: "dt-banner-text" }, banner),
                  h("button", {
                    type: "button",
                    className: "dt-banner-close",
                    title: t("dismiss"),
                    onClick: () => { setActionError(""); setLoadError(""); },
                  }, "×"))
              : null,
            body)));
    }

    return {
      inject: ["slots", "locale", "layout"],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, DICT), "dsh-task: dictionaries");
        const t = ctx.locale.bind(NS);

        const openSession = (sessionId) => {
          try {
            const workspace = ctx.get("uiWorkspace");
            if (workspace && typeof workspace.openSession === "function") {
              workspace.openSession(sessionId);
              return;
            }
          } catch {
            // uiWorkspace 不可用时退回“显示当前会话”。
          }
          try {
            ctx.layout.selectPanel(null);
          } catch {
            // 面板无法切换时保持原状。
          }
        };

        /** 确保任务的项目目录是工作区，然后连接出一个新会话。 */
        const startSession = async (task) => {
          const workspaces = ctx.get("workspaces");
          const uiWorkspace = ctx.get("uiWorkspace");
          if (!workspaces || !uiWorkspace) throw new Error(t("fetchFailed"));
          const normalizePath = (value) => String(value || "").replace(/[\\/]+$/, "").toLowerCase();
          const raw = workspaces.list?.getSnapshot?.();
          const list = Array.isArray(raw) ? raw : raw?.records || raw?.workspaces || [];
          const target = normalizePath(task.projectPath);
          const existing = list.find((item) => normalizePath(item.path) === target);
          let workspaceId = existing?.id || existing?.workspaceId;
          if (!workspaceId) {
            const created = await workspaces.create({ path: task.projectPath });
            workspaceId = created?.id || created?.workspaceId;
          }
          if (!workspaceId) throw new Error(t("actionFailed"));
          const sessionId = await uiWorkspace.connectWorkspace(workspaceId);
          try {
            uiWorkspace.openSession(sessionId);
          } catch {
            // 打开失败不影响绑定。
          }
          return sessionId;
        };

        const pickDirectory = async () => {
          try {
            const uiWorkspace = ctx.get("uiWorkspace");
            if (uiWorkspace && typeof uiWorkspace.pickDirectory === "function") {
              return await uiWorkspace.pickDirectory();
            }
          } catch {
            // 选择器不可用时退回手填。
          }
          return null;
        };

        ctx.slots.inject("sidebar.panellist", () =>
          ctx.slots.register(
            { name: "sidebar.panellist", id: PANEL_ID, order: 20, locale: NS, label: () => t("panel") },
            TaskIcon,
          ));

        ctx.slots.inject("main", () =>
          ctx.slots.register(
            {
              name: "main",
              key: PANEL_ID,
              locale: NS,
              inject: () => ({ openSession, startSession, pickDirectory }),
            },
            TaskPanel,
          ));
      },
    };
  },
});
