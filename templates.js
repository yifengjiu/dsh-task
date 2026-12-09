/** 任务文档骨架。管家只维护这些文件，业务会话从不写入。 */

export const DOC_FILES = ["spec", "decisions", "impact", "progress", "review", "overview"];

export const DOC_TEMPLATES = {
  spec: (title) => `# ${title}

## 目标

## 验收标准

## 非目标
`,
  decisions: () => `# 关键结论与原则

## 关键结论

<!-- 每项记录：编号、内容、理由、适用范围、确认状态、来源会话 -->

## 设计与协作原则

## 已被替代的结论
`,
  impact: () => `# 影响范围

| 影响项 | 服务/模块 | 状态 | 证据 |
| --- | --- | --- | --- |
`,
  progress: () => `# 当前进度

## 已完成

## 进行中

## 下一步
`,
  review: () => `# 待确认事项

| 问题 | 背景 | 影响 | 状态 |
| --- | --- | --- | --- |
`,
  overview: (title) => `# ${title}

## 业务目标

## 端到端流程

\`\`\`text
触发方 -> 处理 -> 产出 -> 使用方
\`\`\`

## 关键链路

| 阶段 | 负责模块 | 输入 | 输出 | 风险 |
| --- | --- | --- | --- | --- |

## 依赖与边界
`,
};

export const TASK_RULES = `# 任务管家运行约束

本目录只供任务管家会话维护。

- 唯一职责：依据归档证据更新 \`.dsh-task/\` 中的文档。
- 只维护当前有效状态：结论合并去重，不逐轮追加原始流水。
- 只有用户明确确认的方案、或证据已验证的事实，才能写进 decisions.md 的“关键结论”。
- 自己推测的内容写进 review.md 的待确认，不升级为结论。
- 方案已确认、已实现、已验证必须分别标注。
- 不修改任务目录之外的任何文件。`;

/**
 * 新任务目录的初始化内容：6 个文档 + 证据流水 + 任务约束说明。
 * 已存在的文件不覆盖，避免把人工整理的内容冲掉。
 */
export function scaffoldFiles(title) {
  const files = new Map();
  for (const name of DOC_FILES) {
    files.set(`${name}.md`, DOC_TEMPLATES[name](title));
  }
  files.set("events.jsonl", "");
  files.set("AGENTS.md", TASK_RULES + "\n");
  return files;
}
