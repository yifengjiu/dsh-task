/**
 * 管家的输入构造。管家是一个独立会话：空上下文、只拿到任务文档路径和一批证据，
 * 不看业务对话全文，也不参与业务对话。
 */

const MAX_USER_CHARS = 1200;
const MAX_FINAL_CHARS = 4000;
const MAX_TOOLS = 40;
const MAX_FILES = 40;

function clip(text, limit) {
  const value = String(text || "").replace(/\r\n/g, "\n").trim();
  if (value.length <= limit) return value;
  return `${value.slice(0, limit)}\n…（已截断，原长 ${value.length} 字）`;
}

/** 一轮对话的证据：只保留可核验的部分，不存整段历史。 */
export function evidenceRecord({ sessionId, turnId, status, userTexts, finalText, tools, files, at }) {
  return {
    id: `${sessionId}:${turnId || Date.now().toString(36)}`,
    sessionId,
    turnId: turnId || "",
    at: at || new Date().toISOString(),
    status: status || "completed",
    user: (userTexts || []).map((text) => clip(text, MAX_USER_CHARS)).filter(Boolean),
    final: clip(finalText, MAX_FINAL_CHARS),
    tools: (tools || []).slice(0, MAX_TOOLS),
    files: (files || []).slice(0, MAX_FILES),
  };
}

function formatRecord(record, index) {
  const lines = [`### 证据 ${index + 1}（会话 ${record.sessionId}，${record.at}，状态 ${record.status}）`];
  for (const text of record.user) lines.push(`用户：${text}`);
  if (record.tools.length) lines.push(`工具：${record.tools.join(", ")}`);
  if (record.files.length) lines.push(`改动文件：${record.files.join(", ")}`);
  if (record.final) lines.push(`最终回复：${record.final}`);
  return lines.join("\n");
}

export const STEWARD_RULES = `你是任务管家。你唯一的职责是依据证据更新任务文档，不参与业务对话。

规则：
- 只改任务文档目录里的 markdown，不改项目源码，不改其它任何文件。
- 只维护“当前有效状态”：结论合并去重，不逐轮追加原始流水。
- 只有用户明确确认的方案、或证据里已验证的事实，才能写进 decisions.md 的“关键结论”。
- 自己的推测、证据不足的判断，写进 review.md 的待确认表，不升级为结论。
- 方案已确认 / 已实现 / 已验证 必须分开标注，不能混为一谈。
- 证据没提到的内容保持原样，不要为了“写满”而编造。
- 没有可归档的新信息时，什么都不改，直接说明“本轮无新增”。

完成后用一段简短中文说明：改了哪些文件、新增了什么结论、有什么待确认。`;

export function buildStewardPrompt({ task, docsPath, records }) {
  const header = [
    `任务：${task.title}`,
    `项目目录：${task.projectPath}`,
    `任务文档目录：${docsPath}`,
    "",
    "先读任务文档当前内容，再把下列证据合并进去。文档里已有的正确结论保留，冲突时以证据更新的为准，并在 decisions.md 里标注被替代。",
    "",
  ];
  const body = records.map((record, index) => formatRecord(record, index));
  return [...header, ...body].join("\n");
}
