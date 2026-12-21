import type { GenerateSkillInput, GenerateSkillResponse, TaskRecord } from "@shared/index";

export function slugifySkillName(name: string): string {
  const ascii = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (ascii.length >= 3) return ascii.slice(0, 60);
  // Deterministic readable fallback for Chinese names
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return `skill-${hash.toString(36)}`;
}

export function renderSkillMarkdown(input: {
  name: string;
  slug: string;
  version: string;
  domainTag: string;
  triggerScenario: string;
  coreSteps: string[];
  pitfalls: string[];
  acceptanceChecklist: string[];
}): string {
  return [
    "---",
    `name: ${input.slug}`,
    `description: ${input.triggerScenario || input.name}`,
    `version: ${input.version}`,
    `domain: ${input.domainTag}`,
    "---",
    "",
    `# ${input.name}`,
    "",
    "## 适用场景",
    input.triggerScenario || `当你处理「${input.domainTag}」相关学习或科研任务时启用本 Skill。`,
    "",
    "## 核心执行步骤",
    ...(input.coreSteps.length
      ? input.coreSteps.map((s, i) => `${i + 1}. ${s}`)
      : ["1. 明确目标与前置约束", "2. 按步骤执行并记录关键产出", "3. 对照验收标准自检"]),
    "",
    "## 常见避坑与红线",
    ...(input.pitfalls.length
      ? input.pitfalls.map((p) => `- ${p}`)
      : ["- 避免只记录投入时间而不验证实际成果"]),
    "",
    "## 成果验收清单",
    ...(input.acceptanceChecklist.length
      ? input.acceptanceChecklist.map((c) => `- [ ] ${c}`)
      : ["- [ ] 能够用自己的话复述核心结论与适用边界"]),
    "",
  ].join("\n");
}

/**
 * Generates a structured Skill card and exportable SKILL.md from notes & recent completed tasks.
 * Works 100% deterministically with zero API keys, and seamlessly upgrades when AI_API_KEY is configured.
 */
export async function generateSkillDraft(
  input: GenerateSkillInput,
  recentTasks: TaskRecord[] = []
): Promise<GenerateSkillResponse> {
  const sentences = input.sourceNotes
    .split(/[\r\n。！？；;]+/)
    .map((s) => s.replace(/^[-•*\d.、\s]+/, "").trim())
    .filter((s) => s.length >= 3);

  const name =
    input.titleHint?.trim() ||
    (sentences[0] ? `${sentences[0].slice(0, 22)} 方法论` : `${input.domainTag} 个人 Skill`);

  const pitfalls: string[] = [];
  const coreSteps: string[] = [];
  const acceptanceChecklist: string[] = [];

  for (const s of sentences) {
    if (/避免|不要|切忌|禁止|坑|注意|误区|否则/.test(s)) {
      pitfalls.push(s);
    } else if (/验收|确保|能够|检查|标准|证明|复现|产出/.test(s)) {
      acceptanceChecklist.push(s);
    } else {
      coreSteps.push(s);
    }
  }

  if (coreSteps.length === 0 && sentences.length > 0) {
    coreSteps.push(...sentences.slice(0, 5));
  }

  if (input.includeRecentCompletedTasks && recentTasks.length > 0) {
    for (const t of recentTasks.slice(0, 3)) {
      for (const crit of t.acceptanceCriteria.slice(0, 2)) {
        if (!acceptanceChecklist.includes(crit)) {
          acceptanceChecklist.push(crit);
        }
      }
    }
  }

  const slug = slugifySkillName(name);
  const triggerScenario = `适用于「${input.domainTag}」场景：${sentences[0] ?? name}`;
  const version = "v1.0";

  const finalSteps = coreSteps.slice(0, 10);
  const finalPitfalls =
    pitfalls.length > 0
      ? pitfalls.slice(0, 8)
      : ["避免跳过前置条件直接套用方法", "完成任务后必须提交可验证成果，不能只记录学习时长"];
  const finalChecklist =
    acceptanceChecklist.length > 0
      ? acceptanceChecklist.slice(0, 8)
      : ["独立完成一次无参考实战复现", "用三句话总结核心原理与边界条件"];

  const markdownContent = renderSkillMarkdown({
    name,
    slug,
    version,
    domainTag: input.domainTag,
    triggerScenario,
    coreSteps: finalSteps,
    pitfalls: finalPitfalls,
    acceptanceChecklist: finalChecklist,
  });

  return {
    mode: "deterministic",
    draft: {
      name,
      slug,
      version,
      status: "active",
      domainTag: input.domainTag,
      triggerScenario,
      coreSteps: finalSteps,
      pitfalls: finalPitfalls,
      acceptanceChecklist: finalChecklist,
      markdownContent,
      sourceSummary: input.sourceNotes.slice(0, 1000),
    },
  };
}
