/**
 * Host 侧：任务状态、面板 HTTP 面、会话事件采集、管家派发。
 *
 * 业务会话完全不知道这个插件存在：不注入系统提示、不注册模型工具、
 * 不在对话里留下任何痕迹。绑定由面板动作建立，证据从 session/event 读取。
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import {
  bindSession,
  completeEvidence,
  enqueueEvidence,
  findTask,
  listTasks,
  newId,
  setStewardRunning,
  setStewardSession,
  setTaskStatus,
  statePath,
  unbindSession,
  updateSessionTitle,
  updateTask,
  updateState,
} from "./store.js";
import { appendEvidence, docsDir, docsSummary, ensureDocs, isTaskDocsDir, readDoc } from "./docs.js";
import { buildStewardPrompt, evidenceRecord, STEWARD_RULES } from "./steward.js";

export const name = "dsh-task";
export const inject = ["webServer", "sessions", "agents", "subagents"];

const BATCH_SIZE = 6;
const BATCH_IDLE_MS = 90_000;
const SWEEP_MS = 30_000;
const RECENT_LIMIT = 20;

function textOf(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((block) => block && block.type === "text" && typeof block.text === "string")
    .map((block) => block.text)
    .join("\n");
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "content-length": Buffer.byteLength(body),
  });
  res.end(body);
}

function openInFileManager(target) {
  if (process.platform === "win32") {
    spawn("explorer.exe", [target], { detached: true, stdio: "ignore" }).unref();
    return true;
  }
  const command = process.platform === "darwin" ? "open" : "xdg-open";
  spawn(command, [target], { detached: true, stdio: "ignore" }).unref();
  return true;
}

export function apply(ctx) {
  const logger = ctx.logger ?? console;
  /** sessionId -> 当前轮累积的证据；turn/end 时收口。 */
  const turns = new Map();
  /** sessionId -> 最近一次事件时间（Host 侧没有现成的“最后活动”索引）。 */
  const lastActivity = new Map();
  /** sessionId -> taskId。事件流很密，不能每条事件都读状态文件。 */
  const bindings = new Map();
  /** 正在派发的任务，避免同一任务并发跑两个管家。 */
  const inFlight = new Set();
  /** 已回写过标题的会话，避免每次轮询都写状态文件。 */
  const titleRepairs = new Set();
  let recentCache = { at: 0, rows: [] };
  /** 插件被卸载或热重载后，旧上下文里的定时器和派发都必须停下。 */
  let disposed = false;
  ctx.effect(() => () => { disposed = true; }, "dsh-task.lifecycle");

  // 进程生命周期造成的旧错误（热重载、卸载）不是用户能处理的问题，启动时清掉。
  updateState((state) => {
    for (const task of state.tasks) {
      if (/inactive context|派发器不可用/.test(task.steward.lastError || "")) {
        task.steward.lastError = "";
        task.steward.lastStopReason = "";
      }
    }
  }).catch(() => {});

  // 可选服务一律走 ctx.get()：ctx[key] 只对 inject 里的服务成立，未注入的服务读不到。
  function optionalService(key) {
    try {
      if (typeof ctx.get === "function") return ctx.get(key) ?? undefined;
      return ctx[key] ?? undefined;
    } catch {
      return undefined;
    }
  }

  /** 写文件类工具的参数里带路径的字段，用来还原“这一轮改了哪些文件”。 */
  const FILE_TOOL = /write|edit|patch|create|delete|remove|move|rename|apply/i;
  const FILE_ARGS = ["file_path", "filePath", "path", "target_file", "targetPath", "filename", "file"];

  function filesFromToolCall(name, rawArguments) {
    if (!FILE_TOOL.test(String(name || ""))) return [];
    let args = rawArguments;
    if (typeof rawArguments === "string") {
      try {
        args = JSON.parse(rawArguments);
      } catch {
        return [];
      }
    }
    if (!args || typeof args !== "object") return [];
    const files = [];
    for (const key of FILE_ARGS) {
      const value = args[key];
      if (typeof value === "string" && value.trim()) files.push(value.trim());
    }
    return files;
  }

  /** 会话日志里的正式标题：最后一个 session/title 事件的 data.title。 */
  function titleFromLog(session) {
    const events = session?.events;
    if (!Array.isArray(events)) return "";
    for (let index = events.length - 1; index >= 0; index -= 1) {
      const event = events[index];
      if (event?.type !== "session/title") continue;
      const title = String(event.data?.title || "").trim();
      if (title) return title;
    }
    return "";
  }

  /** 标题服务在不同版本里返回字符串或 { title } / { title: { title } }，统一取成字符串。 */
  function titleOf(titleService, session) {
    try {
      const value = titleService?.get?.(session);
      if (typeof value === "string") return value;
      const nested = value?.title;
      if (typeof nested === "string") return nested;
      if (typeof nested?.title === "string") return nested.title;
      return "";
    } catch {
      return "";
    }
  }

  /**
   * 会话标题兜底：侧栏标题来自会话日志，Host 侧没有可用标题服务时
   * 取日志里的第一条用户消息，避免面板上一律显示「未命名会话」。
   */
  function firstUserText(session) {
    const events = session?.events;
    if (!Array.isArray(events)) return "";
    const limit = Math.min(events.length, 80);
    for (let index = 0; index < limit; index += 1) {
      const event = events[index];
      if (event?.type !== "user/message") continue;
      const text = textOf(event.data?.content).replace(/\s+/g, " ").trim();
      if (text) return text.length > 28 ? `${text.slice(0, 28)}…` : text;
    }
    return "";
  }

  function refreshBindings() {
    bindings.clear();
    for (const task of listTasks()) {
      for (const session of task.sessions) bindings.set(session.id, task.id);
    }
  }
  refreshBindings();
  const bindingsTimer = setInterval(refreshBindings, 5_000);
  bindingsTimer.unref?.();
  ctx.effect(() => () => clearInterval(bindingsTimer), "dsh-task.bindings");

  // ---------- 会话元数据 ----------

  async function sessionRows() {
    if (Date.now() - recentCache.at < 5_000) return recentCache.rows;
    const sessionQuery = optionalService("sessionQuery");
    if (!sessionQuery || typeof sessionQuery.listSessions !== "function") {
      // 没有 session-query 后端时退回 live 会话，至少当前打开的会话可以挂到任务上。
      const live = optionalService("sessions")?.list?.() || [];
      const titleService = optionalService("sessionTitle");
      const agents = optionalService("agents");
      const rows = live
        .filter((session) => !session.header?.origin)
        .map((session) => ({
          id: session.id,
          title:
            titleFromLog(session) ||
            titleOf(titleService, session) ||
            session.header?.title ||
            firstUserText(session) ||
            "未命名会话",
          cwd: session.header?.cwd || "",
          createdAt: session.header?.createdAt || "",
          live: true,
          running: agents?.get?.(session.id)?.status === "running",
          lastActivityAt: lastActivity.get(session.id) || session.header?.createdAt || "",
        }))
        .sort((left, right) => String(right.lastActivityAt).localeCompare(String(left.lastActivityAt)));
      recentCache = { at: Date.now(), rows };
      return rows;
    }
    let records = [];
    try {
      records = await sessionQuery.listSessions();
    } catch (error) {
      logger.warn?.(`[dsh-task] 读取会话列表失败：${error}`);
      return recentCache.rows;
    }
    const idOf = (record) => record?.header?.id || record?.id || "";
    // 标题快照按未过滤的 records 顺序返回，必须按 id 对齐，不能用过滤后的下标。
    const titleById = new Map();
    try {
      const ids = records.map(idOf);
      const snapshots = await sessionQuery.readTitleSnapshots(ids);
      ids.forEach((id, index) => {
        const snapshot = snapshots[index];
        if (!snapshot || snapshot.status !== "fulfilled") return;
        const value = snapshot.value?.title;
        const title = typeof value === "string" ? value : value?.title || "";
        if (title) titleById.set(id, String(title));
      });
    } catch {
      // 快照不可用时退回会话日志里的标题。
    }
    const agents = optionalService("agents");
    const liveById = new Map((optionalService("sessions")?.list?.() || []).map((session) => [session.id, session]));
    const rows = records
      .filter((record) => !(record.header?.origin || record.origin || liveById.get(idOf(record))?.header?.origin))
      .map((record) => {
        const id = idOf(record);
        const live = liveById.get(id);
        const header = record.header || live?.header || {};
        return {
          id,
          title:
            titleById.get(id) ||
            titleFromLog(live) ||
            titleFromLog(record) ||
            firstUserText(live) ||
            header.title ||
            "未命名会话",
          cwd: header.cwd || "",
          createdAt: header.createdAt || "",
          live: Boolean(record.live || live),
          running: agents?.get?.(id)?.status === "running",
          lastActivityAt: lastActivity.get(id) || header.createdAt || "",
        };
      })
      .sort((left, right) => String(right.lastActivityAt).localeCompare(String(left.lastActivityAt)));
    recentCache = { at: Date.now(), rows };
    return rows;
  }

  async function enrichTasks() {
    const tasks = listTasks();
    const rows = await sessionRows();
    const byId = new Map(rows.map((row) => [row.id, row]));
    return tasks.map((task) => ({
      ...task,
      steward: { ...task.steward, running: inFlight.has(task.id) },
      docs: docsSummary(task),
      sessions: task.sessions.map((session) => {
        const row = byId.get(session.id);
        const title = row?.title || session.title || "未命名会话";
        if (
          row?.title &&
          row.title !== session.title &&
          row.title !== "未命名会话" &&
          !titleRepairs.has(session.id)
        ) {
          titleRepairs.add(session.id);
          updateSessionTitle(task.id, session.id, row.title).catch((error) =>
            logger.warn?.(`[dsh-task] 回写会话标题失败：${error}`));
        }
        return {
          ...session,
          title,
          running: Boolean(row?.running),
          lastActivityAt: row?.lastActivityAt || session.lastTurnAt || session.boundAt,
        };
      }),
    }));
  }

  function unboundSessions(rows, tasks) {
    const bound = new Set(tasks.flatMap((task) => task.sessions.map((session) => session.id)));
    return rows.filter((row) => !bound.has(row.id)).slice(0, RECENT_LIMIT);
  }

  // ---------- 管家 ----------

  function pickParentAgent(task) {
    // parent 必须是活 Agent；绑定会话都在跑或空闲但存活时才可用。
    const agents = optionalService("agents");
    const candidates = [...task.sessions.map((session) => session.id), ...lastActivity.keys()];
    for (const id of candidates) {
      const agent = agents?.get?.(id);
      if (agent) return agent;
    }
    return null;
  }

  async function runSteward(taskId, { force = false } = {}) {
    // 热重载后旧定时器仍可能触发，此时访问任何服务都会抛 inactive context。
    if (disposed) return { ok: false, error: "插件已重新加载，跳过本轮" };
    if (inFlight.has(taskId)) return { ok: false, error: "管家正在归档" };
    const task = findTask(taskId);
    if (!task) return { ok: false, error: "任务不存在" };
    if (!force && task.steward.queue.length < BATCH_SIZE) return { ok: false, error: "证据不足一批" };

    const parent = pickParentAgent(task);
    if (!parent) return { ok: false, error: "没有可用的父会话，稍后重试" };

    const batch = task.steward.queue.slice(0, 12);
    if (!batch.length) return { ok: false, error: "没有待归档证据" };

    inFlight.add(taskId);
    setStewardRunning(taskId, true).catch(() => {});
    const controller = new AbortController();
    try {
      const prompt = [
        { type: "text", text: STEWARD_RULES },
        { type: "text", text: buildStewardPrompt({ task, docsPath: docsDir(task.projectPath), records: batch }) },
      ];
      let subagents;
      try {
        subagents = ctx.subagents;
      } catch (error) {
        // 上下文已失活：不写 lastError，避免把内部状态显示成用户可见的归档失败。
        return { ok: false, error: `派发器不可用：${error}` };
      }
      const activation = await subagents.startActivation({
        provider: "spawn",
        label: "dsh-task-steward",
        prompt,
        parent,
        signal: controller.signal,
        delivery: "caller",
        cwd: task.projectPath,
      });
      const result = await activation.result;
      await activation.dispose().catch(() => {});
      // 先记下管家会话，即使归档结果不理想，用户也能点进去看它做了什么。
      await setStewardSession(taskId, { sessionId: activation.childId, sessionName: activation.name }).catch(() => {});
      const output = textOf(result.output);
      const ok = result.stopReason === "completed";
      await completeEvidence(taskId, batch.map((record) => record.id), {
        ok,
        output,
        stopReason: result.stopReason,
        error: ok ? "" : `归档未完成：${result.stopReason}`,
      });
      return { ok, stopReason: result.stopReason, output, sessionId: activation.childId };
    } catch (error) {
      await completeEvidence(taskId, batch.map((record) => record.id), {
        ok: false,
        stopReason: "error",
        error: String(error),
      });
      logger.warn?.(`[dsh-task] 管家归档失败：${error}`);
      return { ok: false, error: String(error) };
    } finally {
      inFlight.delete(taskId);
      setStewardRunning(taskId, false).catch(() => {});
    }
  }

  // 定期扫一遍：证据攒够一批，或最后一条已放置超过空闲窗口，就派发。
  const sweep = setInterval(() => {
    if (disposed) return;
    const tasks = listTasks();
    for (const task of tasks) {
      if (inFlight.has(task.id) || !task.steward.queue.length) continue;
      const newest = task.steward.queue[task.steward.queue.length - 1];
      const age = Date.now() - new Date(newest.at).getTime();
      if (task.steward.queue.length >= BATCH_SIZE || age >= BATCH_IDLE_MS) {
        runSteward(task.id, { force: true }).catch(() => {});
      }
    }
  }, SWEEP_MS);
  sweep.unref?.();
  ctx.effect(() => () => clearInterval(sweep), "dsh-task.sweep");

  // ---------- 事件采集 ----------

  ctx.effect(
    () =>
      ctx.on("session/event", (session, event) => {
        const sessionId = session?.id;
        if (!sessionId || !event) return;
        lastActivity.set(sessionId, new Date(event.time || Date.now()).toISOString());
        // 按内存索引判断绑定关系；没有绑定任务时什么都不做，未绑定会话零成本。
        const taskId = bindings.get(sessionId);
        if (!taskId) return;

        switch (event.type) {
          case "turn/start":
            turns.set(sessionId, { turn: event.data?.turn ?? 0, user: [], tools: [], final: "", files: [] });
            break;
          case "user/message": {
            const state = turns.get(sessionId);
            const text = textOf(event.data?.content).trim();
            if (state && text) state.user.push(text);
            break;
          }
          case "tool/call": {
            const state = turns.get(sessionId);
            const toolName = event.data?.name;
            if (state && toolName) {
              state.tools.push(String(toolName));
              for (const file of filesFromToolCall(toolName, event.data?.arguments)) {
                if (!state.files.includes(file)) state.files.push(file);
              }
            }
            break;
          }
          case "assistant/message": {
            const state = turns.get(sessionId);
            const text = textOf(event.data?.message?.content).trim();
            if (state && text) state.final = text;
            break;
          }
          case "turn/end": {
            const state = turns.get(sessionId) || { turn: event.data?.turn ?? 0, user: [], tools: [], final: "" };
            turns.delete(sessionId);
            const reason = event.data?.reason?.kind || "completed";
            const record = evidenceRecord({
              sessionId,
              turnId: `t${event.data?.turn ?? 0}-s${event.seq ?? 0}`,
              status: reason,
              userTexts: state.user,
              finalText: state.final,
              tools: state.tools,
              files: state.files,
              at: new Date(event.time || Date.now()).toISOString(),
            });
            // 没有用户输入、没有回复、没有工具调用、没有改动文件的轮次没有可归档内容，
            // 落库只会让管家把空话写进文档（例如插件重载期间漏采的那一轮）。
            if (!record.user.length && !record.final && !record.tools.length && !record.files.length) {
              break;
            }
            enqueueEvidence(taskId, record)
              .then(() => {
                const current = findTask(taskId);
                if (current) appendEvidence(current, record);
                return current;
              })
              .then((current) => {
                if (current && current.steward.queue.length >= BATCH_SIZE) {
                  runSteward(taskId, { force: true }).catch(() => {});
                }
              })
              .catch((error) => logger.warn?.(`[dsh-task] 写入证据失败：${error}`));
            break;
          }
          default:
            break;
        }
      }),
    "dsh-task.session-events",
  );

  // ---------- HTTP 面 ----------

  async function handleState(req, res) {
    const tasks = await enrichTasks();
    const rows = await sessionRows();
    sendJson(res, 200, {
      ok: true,
      statePath: statePath(),
      tasks,
      unboundSessions: unboundSessions(rows, tasks),
      // 面板排障用：哪些可选服务在当前组合里可用。
      diagnostics: {
        sessionQuery: Boolean(optionalService("sessionQuery")),
        agents: Boolean(optionalService("agents")),
        subagents: Boolean(optionalService("subagents")),
        sessions: Boolean(optionalService("sessions")),
      },
    });
  }

  async function handleAction(req, res) {
    let payload;
    try {
      payload = await readBody(req);
    } catch (error) {
      sendJson(res, 400, { ok: false, error: `请求体不是合法 JSON：${error}` });
      return;
    }
    const action = String(payload.action || "");
    try {
      switch (action) {
        case "create": {
          const title = String(payload.title || "").trim();
          const projectPath = path.resolve(String(payload.projectPath || "").trim());
          if (!title) throw new Error("请填写任务名称");
          if (!fs.existsSync(projectPath) || !fs.statSync(projectPath).isDirectory()) {
            throw new Error("项目目录不存在");
          }
          const adopt = Boolean(payload.adopt);
          if (isTaskDocsDir(projectPath) && !adopt) {
            sendJson(res, 409, { ok: false, error: "目标目录已有任务文档", adoptRequired: true });
            return;
          }
          const id = newId("task");
          const docsPath = docsDir(projectPath);
          const task = await updateState((state) => {
            const record = {
              id,
              title,
              projectPath,
              docsPath,
              status: "active",
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              sessions: [],
            };
            state.tasks.unshift(record);
            return record;
          });
          const scaffolded = ensureDocs(task, { adopt });
          sendJson(res, 200, { ok: true, task, docs: scaffolded, tasks: await enrichTasks() });
          return;
        }
        case "status": {
          await setTaskStatus(String(payload.taskId || ""), String(payload.status || "active"));
          sendJson(res, 200, { ok: true, tasks: await enrichTasks() });
          return;
        }
        case "rename": {
          await updateTask(String(payload.taskId || ""), { title: payload.title });
          sendJson(res, 200, { ok: true, tasks: await enrichTasks() });
          return;
        }
        case "bind": {
          const sessionId = String(payload.sessionId || "").trim();
          if (!sessionId) throw new Error("请选择会话");
          const rows = await sessionRows();
          const row = rows.find((item) => item.id === sessionId);
          await bindSession(String(payload.taskId || ""), {
            id: sessionId,
            title: row?.title || "未命名会话",
          });
          refreshBindings();
          sendJson(res, 200, { ok: true, tasks: await enrichTasks() });
          return;
        }
        case "unbind": {
          await unbindSession(String(payload.taskId || ""), String(payload.sessionId || ""));
          refreshBindings();
          sendJson(res, 200, { ok: true, tasks: await enrichTasks() });
          return;
        }
        case "openDocs": {
          const task = findTask(String(payload.taskId || ""));
          if (!task) throw new Error("任务不存在");
          if (!fs.existsSync(docsDir(task.projectPath))) ensureDocs(task);
          openInFileManager(docsDir(task.projectPath));
          sendJson(res, 200, { ok: true });
          return;
        }
        case "readDoc": {
          const task = findTask(String(payload.taskId || ""));
          if (!task) throw new Error("任务不存在");
          sendJson(res, 200, { ok: true, content: readDoc(task, payload.doc) });
          return;
        }
        case "steward": {
          const result = await runSteward(String(payload.taskId || ""), { force: true });
          sendJson(res, result.ok ? 200 : 500, { ...result, tasks: await enrichTasks() });
          return;
        }
        case "backfill": {
          // 把磁盘上已存在、但插件不知道的任务登记进来（接管已有 .dsh-task/）。
          const projectPath = path.resolve(String(payload.projectPath || "").trim());
          const existing = fs.existsSync(path.join(projectPath, ".dsh-task", "task.json"));
          sendJson(res, 200, { ok: true, existing });
          return;
        }
        default:
          sendJson(res, 400, { ok: false, error: `未知操作：${action}` });
      }
    } catch (error) {
      sendJson(res, 400, { ok: false, error: String(error?.message || error) });
    }
  }

  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: "exact",
        path: "/api/dsh-task/state",
        handler: (req, res) => {
          handleState(req, res).catch((error) => sendJson(res, 500, { ok: false, error: String(error) }));
        },
      }),
    "dsh-task.route-state",
  );

  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: "exact",
        path: "/api/dsh-task/action",
        handler: (req, res) => {
          handleAction(req, res).catch((error) => sendJson(res, 500, { ok: false, error: String(error) }));
        },
      }),
    "dsh-task.route-action",
  );
}
