/** 任务文档读写：全部落在项目目录的 .dsh-task/ 里，可提交、可手改。 */

import fs from "node:fs";
import path from "node:path";
import { DOC_FILES, scaffoldFiles } from "./templates.js";

export const DOCS_DIR_NAME = ".dsh-task";

export function docsDir(projectPath) {
  return path.join(projectPath, DOCS_DIR_NAME);
}

export function isTaskDocsDir(projectPath) {
  const dir = docsDir(projectPath);
  if (!fs.existsSync(dir)) return false;
  return fs.existsSync(path.join(dir, "spec.md")) || fs.existsSync(path.join(dir, "overview.md"));
}

/**
 * 生成缺失的文档，已存在的文件一律不动：
 * 人工整理过的内容不能被插件覆盖。
 */
export function ensureDocs(task, { adopt = false } = {}) {
  const dir = docsDir(task.projectPath);
  const created = [];
  const kept = [];
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, content] of scaffoldFiles(task.title)) {
    const file = path.join(dir, name);
    if (fs.existsSync(file)) {
      kept.push(name);
      continue;
    }
    // 接管模式下也不重写已有文件，只补齐缺失项。
    fs.writeFileSync(file, content, "utf8");
    created.push(name);
  }
  return { dir, created, kept, adopt };
}

export function docsSummary(task) {
  const dir = docsDir(task.projectPath);
  if (!fs.existsSync(dir)) return { dir, exists: false, files: [] };
  const files = [];
  for (const name of DOC_FILES) {
    const file = path.join(dir, `${name}.md`);
    if (!fs.existsSync(file)) {
      files.push({ name: `${name}.md`, exists: false, lines: 0, empty: true });
      continue;
    }
    const content = fs.readFileSync(file, "utf8");
    const lines = content.split("\n").filter((line) => line.trim()).length;
    // 只有标题、表头、代码围栏和 HTML 注释的算空文档。
    // 表格要区分「只有表头」和「有数据行」：有数据行的表格是正文。
    const meaningful = [];
    let inFence = false;
    let tablePhase = 0; // 0=不在表格 1=已见表头 2=已见分隔行
    for (const line of content.split("\n")) {
      const text = line.trim();
      if (text.startsWith("```")) {
        inFence = !inFence;
        tablePhase = 0;
        continue;
      }
      if (inFence) continue;
      if (text.startsWith("|")) {
        if (/^\|[\s:|-]+\|$/.test(text)) {
          tablePhase = 2;
          continue;
        }
        if (tablePhase === 0) {
          tablePhase = 1;
          continue;
        }
        meaningful.push(text);
        continue;
      }
      tablePhase = 0;
      if (!text || text.startsWith("#") || text.startsWith("<!--")) continue;
      meaningful.push(text);
    }
    const empty = meaningful.length === 0;
    files.push({ name: `${name}.md`, exists: true, lines, empty });
  }
  const events = path.join(dir, "events.jsonl");
  return {
    dir,
    exists: true,
    files,
    eventsBytes: fs.existsSync(events) ? fs.statSync(events).size : 0,
  };
}

export function appendEvidence(task, record) {
  const dir = docsDir(task.projectPath);
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(path.join(dir, "events.jsonl"), `${JSON.stringify(record)}\n`, "utf8");
}

/** 文档全文读取，用于“用系统程序打开”之外的只读预览；限制大小避免把大文件读进内存。 */
export function readDoc(task, name) {
  const safe = String(name || "").replace(/[^a-z]/gi, "");
  if (!DOC_FILES.includes(safe)) throw new Error(`未知文档：${name}`);
  const file = path.join(docsDir(task.projectPath), `${safe}.md`);
  if (!fs.existsSync(file)) throw new Error(`文档不存在：${safe}.md`);
  const size = fs.statSync(file).size;
  if (size > 256 * 1024) throw new Error("文档过大，请在编辑器中打开");
  return fs.readFileSync(file, "utf8");
}
