/**
 * 任务状态存储。
 *
 * 插件自己的状态（任务、会话绑定、管家游标与队列）写在 profile 目录下，
 * 不进入用户仓库；任务文档写在项目目录的 .dsh-task/ 里，跟着项目走。
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const QUEUE_LIMIT = 200;
const STATE_VERSION = 1;

let writeChain = Promise.resolve();

function profileDir() {
  if (process.env.DSH_PROFILE_DIR) return process.env.DSH_PROFILE_DIR;
  const profile = process.env.DSH_PROFILE || "desktop";
  return path.join(os.homedir(), ".dsh", "profiles", profile);
}

export function statePath() {
  if (process.env.DSH_TASK_STATE_PATH) return process.env.DSH_TASK_STATE_PATH;
  return path.join(profileDir(), "dsh-task", "state.json");
}

export function newId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function emptyState() {
  return { version: STATE_VERSION, tasks: [] };
}

function normalizeTask(task) {
  return {
    id: String(task.id),
    title: String(task.title || "未命名任务"),
    projectPath: String(task.projectPath || ""),
    docsPath: String(task.docsPath || ""),
    status: task.status === "review" || task.status === "archived" ? task.status : "active",
    createdAt: task.createdAt || new Date().toISOString(),
    updatedAt: task.updatedAt || new Date().toISOString(),
    sessions: Array.isArray(task.sessions) ? task.sessions.map(normalizeSession) : [],
    steward: {
      cursor: Number(task.steward?.cursor || 0),
      queue: Array.isArray(task.steward?.queue) ? task.steward.queue.slice(-QUEUE_LIMIT) : [],
      lastRunAt: task.steward?.lastRunAt || "",
      lastError: task.steward?.lastError || "",
      lastOutput: task.steward?.lastOutput || "",
      lastStopReason: task.steward?.lastStopReason || "",
      sessionId: task.steward?.sessionId || "",
      sessionName: task.steward?.sessionName || "",
      running: false,
    },
  };
}

function normalizeSession(session) {
  return {
    id: String(session.id),
    title: String(session.title || ""),
    boundAt: session.boundAt || new Date().toISOString(),
    lastTurnAt: session.lastTurnAt || "",
  };
}

export function loadState() {
  const file = statePath();
  if (!fs.existsSync(file)) return emptyState();
  // 读取失败不能等同于空状态：否则下一次写入会清空所有任务。
  const raw = fs.readFileSync(file, "utf8");
  const data = JSON.parse(raw);
  if (!data || typeof data !== "object") throw new Error(`任务状态不是对象：${file}`);
  return {
    version: STATE_VERSION,
    tasks: Array.isArray(data.tasks) ? data.tasks.map(normalizeTask) : [],
  };
}

/** 串行写入 + 临时文件替换，避免并发请求写出半个文件。 */
export function updateState(mutator) {
  const run = writeChain.then(() => {
    const state = loadState();
    const result = mutator(state);
    const file = statePath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temporary = `${file}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(state, null, 2), "utf8");
    fs.renameSync(temporary, file);
    return result;
  });
  writeChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export function listTasks() {
  return loadState().tasks;
}

export function findTask(taskId) {
  return loadState().tasks.find((task) => task.id === taskId) || null;
}

export function taskForSession(sessionId) {
  return loadState().tasks.find((task) => task.sessions.some((s) => s.id === sessionId)) || null;
}

/** 一个会话只属于一个任务：绑定前先从其他任务移除。 */
export function bindSession(taskId, session) {
  return updateState((state) => {
    const now = new Date().toISOString();
    for (const task of state.tasks) {
      task.sessions = task.sessions.filter((item) => item.id !== session.id);
    }
    const task = state.tasks.find((item) => item.id === taskId);
    if (!task) throw new Error("任务不存在");
    task.sessions = task.sessions.filter((item) => item.id !== session.id);
    task.sessions.push(normalizeSession({ ...session, boundAt: now }));
    task.updatedAt = now;
    return task;
  });
}

export function unbindSession(taskId, sessionId) {
  return updateState((state) => {
    const task = state.tasks.find((item) => item.id === taskId);
    if (!task) throw new Error("任务不存在");
    task.sessions = task.sessions.filter((item) => item.id !== sessionId);
    task.updatedAt = new Date().toISOString();
    return task;
  });
}

export function setTaskStatus(taskId, status) {
  return updateState((state) => {
    const task = state.tasks.find((item) => item.id === taskId);
    if (!task) throw new Error("任务不存在");
    task.status = status === "review" || status === "archived" ? status : "active";
    task.updatedAt = new Date().toISOString();
    return task;
  });
}

export function updateTask(taskId, patch) {
  return updateState((state) => {
    const task = state.tasks.find((item) => item.id === taskId);
    if (!task) throw new Error("任务不存在");
    if (typeof patch.title === "string" && patch.title.trim()) task.title = patch.title.trim();
    task.updatedAt = new Date().toISOString();
    return task;
  });
}

/** 绑定时的标题快照可能是旧值（例如「未命名会话」），解析到真名后回写一次。 */
export function updateSessionTitle(taskId, sessionId, title) {
  return updateState((state) => {
    const task = state.tasks.find((item) => item.id === taskId);
    const session = task?.sessions.find((item) => item.id === sessionId);
    if (!session) return null;
    const next = String(title || "").trim();
    if (!next || next === session.title) return null;
    session.title = next;
    task.updatedAt = new Date().toISOString();
    return session;
  });
}

export function removeTask(taskId) {
  return updateState((state) => {
    const before = state.tasks.length;
    state.tasks = state.tasks.filter((item) => item.id !== taskId);
    return before !== state.tasks.length;
  });
}

/** 追加待归档证据。队列按任务保存，重启后继续。 */
export function enqueueEvidence(taskId, record) {
  return updateState((state) => {
    const task = state.tasks.find((item) => item.id === taskId);
    if (!task) return null;
    task.steward.queue.push(record);
    if (task.steward.queue.length > QUEUE_LIMIT) {
      task.steward.queue = task.steward.queue.slice(-QUEUE_LIMIT);
    }
    task.updatedAt = new Date().toISOString();
    return task.steward.queue.length;
  });
}

export function drainEvidence(taskId, count) {
  return updateState((state) => {
    const task = state.tasks.find((item) => item.id === taskId);
    if (!task) throw new Error("任务不存在");
    const taken = task.steward.queue.slice(0, Math.max(0, count));
    return taken;
  });
}

export function completeEvidence(taskId, batchIds, outcome) {
  return updateState((state) => {
    const task = state.tasks.find((item) => item.id === taskId);
    if (!task) throw new Error("任务不存在");
    const done = new Set(batchIds);
    if (outcome.ok) {
      task.steward.queue = task.steward.queue.filter((item) => !done.has(item.id));
      task.steward.cursor += batchIds.length;
      task.steward.lastRunAt = new Date().toISOString();
      task.steward.lastError = "";
      task.steward.lastOutput = String(outcome.output || "").slice(0, 600);
      task.steward.lastStopReason = String(outcome.stopReason || "completed");
    } else {
      // 失败保留队列以便重试，但限制重试次数，避免一条坏证据永久堵住队列。
      const attempts = new Map();
      for (const item of task.steward.queue) {
        if (done.has(item.id)) attempts.set(item.id, Number(item.attempts || 0) + 1);
      }
      task.steward.queue = task.steward.queue
        .map((item) => (attempts.has(item.id) ? { ...item, attempts: attempts.get(item.id) } : item))
        .filter((item) => Number(item.attempts || 0) < 3);
      task.steward.lastRunAt = new Date().toISOString();
      task.steward.lastError = String(outcome.error || "归档失败");
      task.steward.lastStopReason = String(outcome.stopReason || "error");
    }
    task.updatedAt = new Date().toISOString();
    return task;
  });
}

export function setStewardRunning(taskId, running) {
  return updateState((state) => {
    const task = state.tasks.find((item) => item.id === taskId);
    if (!task) return null;
    task.steward.running = Boolean(running);
    return task;
  });
}

/** 记录本次派发的管家会话，面板据此提供“打开管家会话”。 */
export function setStewardSession(taskId, { sessionId, sessionName }) {
  return updateState((state) => {
    const task = state.tasks.find((item) => item.id === taskId);
    if (!task) return null;
    task.steward.sessionId = String(sessionId || "");
    task.steward.sessionName = String(sessionName || "");
    return task;
  });
}
