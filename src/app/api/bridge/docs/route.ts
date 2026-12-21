import { okResponse } from "@shared/index";
import { requestOrigin } from "@server/request-origin";

export async function GET(request: Request) {
  const origin = requestOrigin(request);
  return Response.json(
    okResponse({
      name: "LearnOS Personal Agent Bridge API",
      version: "v0.3",
      auth: {
        header: "Authorization: Bearer <YOUR_BRIDGE_TOKEN>",
        notes: [
          "在 LearnOS「连接与档案」中生成或重置 Bridge Token（仅存 SHA-256 哈希）。",
          "请勿把 Token 放在 URL Query 参数中。",
          "Muse 使用同一个 Bearer 凭证连接 MCP。仅将 Token 保存在 Agent 的密钥管理器中。",
          "默认由 Muse 补拉事件和通知用户，LearnOS 不向用户发消息。时间按 Asia/Shanghai 计算。",
          "用户锁定的任务（isPlanLocked=true）禁止由 Agent 直接修改或删除，接口将返回 409 CONFLICT，请向用户提出建议。",
        ],
      },
      endpoints: [
        {
          method: "GET",
          path: `${origin}/api/bridge/context?date=YYYY-MM-DD&days=7`,
          summary: "一次性获取完整上下文（用户容量、学习方向、长期目标、课表/校车等固定块、当日排期、未来7天待办、历史完成与延期统计、Skill 列表）",
        },
        {
          method: "GET",
          path: `${origin}/api/bridge/schedule?date=YYYY-MM-DD`,
          summary: "获取指定日期完整排期（含固定课表、非学习占用、并行任务、空闲间余、超负荷建议）",
        },
        {
          method: "GET",
          path: `${origin}/api/bridge/now?date=YYYY-MM-DD&time=HH:MM`,
          summary: "获取此刻应执行任务、语音播报摘要及当日全量任务/课表快照",
        },
        {
          method: "POST",
          path: `${origin}/api/bridge/ingest`,
          summary: "批量导入并排期。相同内容重试复用 idempotencyKey 可返回原响应，同键不同内容返回 409。",
          exampleBody: {
            idempotencyKey: "muse-20261216-01",
            date: "2026-12-16",
            sourceAgent: "小豆",
            tasks: [
              {
                title: "整理读书会提纲与重点笔记",
                startTime: "08:30",
                minutes: 80,
                energyLevel: "deep",
                criteria: ["整理核心要点笔记", "独立完成 6 道练习题"],
                tags: ["统计学"],
                note: "主线任务",
              },
              {
                title: "Learner 软件骨架搭建",
                startTime: "08:30",
                minutes: 80,
                isParallel: true,
                parallelWith: "整理读书会提纲与重点笔记",
                tags: ["软件开发"],
                note: "并行副线，不重复扣减主线专注容量",
              },
            ],
          },
        },
        {
          method: "GET",
          path: `${origin}/api/bridge/tasks?date=YYYY-MM-DD&from=YYYY-MM-DD&to=YYYY-MM-DD&status=draft`,
          summary: "按单日、日期区间、状态或来源查询任务完整字段",
        },
        {
          method: "PATCH",
          path: `${origin}/api/bridge/tasks/:id`,
          summary: "修改未锁定任务（标题、startTime、minutes、criteria、status、actualMinutes、evidenceNote、lastDeferReason、isParallel 等）",
        },
        {
          method: "DELETE",
          path: `${origin}/api/bridge/tasks/:id`,
          summary: "软删除未锁定任务，30 天内可恢复。已锁定任务返回 409。",
        },
        {
          method: "GET",
          path: `${origin}/api/bridge/blocks`,
          summary: "读取全部固定占用块（课表、通勤校车、用餐、休息、固定预约）",
        },
        {
          method: "POST",
          path: `${origin}/api/bridge/blocks`,
          summary: "新增固定占用块（自动避开学习排期），支持每周周期或单次 specificDate",
          exampleBody: {
            title: "日常通勤",
            kind: "commute",
            date: "2026-12-16",
            startTime: "13:30",
            endTime: "14:15",
            location: "示例站点",
          },
        },
        {
          method: "DELETE",
          path: `${origin}/api/bridge/blocks/:id`,
          summary: "删除指定固定占用块",
        },
        {
          method: "GET",
          path: `${origin}/api/bridge/skills`,
          summary: "读取用户 Skill 方法库（draft / active / archived / retired）",
        },
        {
          method: "POST",
          path: `${origin}/api/bridge/skills`,
          summary: "提交复盘提炼的 Skill 草稿（始终以 draft 状态入库，待用户在界面确认激活）",
          exampleBody: {
            name: "环境依赖安装与排错",
            scenario: "新项目缺少依赖或本地环境报错时",
            tags: ["开发", "环境配置"],
            steps: ["记录报错", "检查版本", "修复并验证"],
            pitfalls: ["不要盲目删缓存忽略版本约束"],
            validation: "新环境可按步骤复现通过",
            sourceDate: "2026-12-16",
            sourceEvidence: ["commit:abc1234"],
            confidence: "medium",
          },
        },
        {
          method: "POST", path: `${origin}/api/bridge/mcp`,
          summary: "MCP Streamable HTTP，单次 JSON-RPC，必须使用 Bearer。initialize 后调用 tools/list 获取参数和工具说明。",
          exampleBody: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "events", arguments: { limit: 50 } } },
        },
        {
          method: "GET", path: `${origin}/api/bridge/events?since=&limit=50`,
          summary: "升序读事件。首次 since 可空或给含时区的 ISO 时间，之后传 URL 编码的 nextCursor。按 id 去重，处理成功后持久化游标。hasMore 为真则继续读。建议每 30 秒补拉一次。",
          events: ["task.created", "task.completed", "task.deferred", "task.overload", "skill.draft_submitted", "block.changed"],
        },
        {
          method: "GET", path: `${origin}/api/bridge/audit?entityType=task`,
          summary: "审计可按 entityId、entityType、since、limit 筛选。operator 为用户或渠道加 Token 摘要指纹，含改前和改后快照。",
        },
        {
          method: "GET", path: `${origin}/api/bridge/tasks/deleted`,
          summary: "列出可恢复的任务和恢复截止时间。",
        },
        {
          method: "POST", path: `${origin}/api/bridge/tasks/:id/restore`,
          summary: "软删除后 30 天内恢复任务及原状态。超期返回 409，非本人或已恢复返回 404。",
        },
        {
          method: "PATCH", path: `${origin}/api/bridge/blocks/:id`,
          summary: "局部更新占用块，支持 title、kind 和 date 简写。",
        },
        {
          method: "GET", path: `${origin}/api/bridge/stats?days=7`,
          summary: "days 为 1 至 30，date 为可选截止日。daily、byPeriod、byCategory、totals 为原始统计。任务按排定开始分组，完成仅计 verified，实际时长不以估计替代。延期按发生时间计，容量利用率只计主线实际分钟。无分母返回 null。",
        },
      ],
    }),
    { status: 200, headers: { "Cache-Control": "public, max-age=60" } }
  );
}
