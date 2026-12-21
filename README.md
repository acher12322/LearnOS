# LearnOS

> 解决 personal agent 日常管理功能性问题和日常个人管理

**在线体验：** [https://learnz.cc.cd](https://learnz.cc.cd)（支持邮箱密码直接注册/登录，多用户数据隔离） · **协议：** [MIT License](./LICENSE)

<table>
  <tr>
    <td width="73%" valign="top">
      <img src="docs/images/desktop-overview.png" alt="LearnOS 桌面端今日排期与时间分布" />
      <p align="center"><sub>桌面端：今日排期、主线容量、番茄专注与时间分布（示例数据）</sub></p>
    </td>
    <td width="27%" valign="top">
      <img src="docs/images/mobile-overview.png" alt="LearnOS 移动端今日排期" />
      <p align="center"><sub>移动端：排期与快速专注</sub></p>
    </td>
  </tr>
</table>

---

## 核心能力（已实测）

- **日常个人管理**：按日排期、主线专注容量统计、固定占用（课表/通勤/预约）自动避让、并行任务、番茄专注计时，以及近 7 天 / 30 天完成率与延期统计。
- **Personal Agent 双向协同（MCP + Bridge REST）**：让个人 Agent 稳定读写日程与任务，不再把个人计划散落在聊天记录里。
- **护栏与可追溯**：
  - Bridge Token 仅在服务端保存 SHA-256 哈希；
  - 写入任务支持 `idempotencyKey` 幂等去重，重复提交不会产生脏任务；
  - 用户锁定的任务（`isPlanLocked = true`）禁止 Agent 擅自修改或删除（返回 `409 Conflict`）；
  - 误删任务保留 30 天回收站恢复；关键变更写入审计日志与事件流。
- **零外部依赖本地启动**：本地模式默认使用嵌入式 PGlite，无需单独安装数据库即可运行完整 Web + MCP + Bridge 服务。

---

## MCP / Bridge 接入说明

### 1. 获取 Bearer 凭证

1. 在 LearnOS 网页进入 **「连接与档案」** 生成或轮换 Bridge Token（本地模式下也可通过 `POST /api/bridge/token/rotate` 轮换）。
2. 所有 MCP 与 Bridge 请求均通过 HTTP Header 鉴权（请勿将 Token 放入 URL Query）：

```http
Authorization: Bearer <YOUR_BRIDGE_TOKEN>
```

### 2. MCP 接入（Streamable HTTP）

- **MCP 端点**：
  - 在线环境：`https://learnz.cc.cd/api/bridge/mcp`
  - 本地环境：`http://127.0.0.1:3000/api/bridge/mcp`
- **协议方式**：单次 `POST` 发送标准 JSON-RPC 2.0 请求，`Content-Type: application/json`，支持协议版本 `2025-11-25` / `2025-06-18` / `2025-03-26`。

初始化握手示例：

```bash
curl -X POST http://127.0.0.1:3000/api/bridge/mcp \
  -H "Authorization: Bearer <YOUR_BRIDGE_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "initialize",
    "params": {
      "protocolVersion": "2025-06-18",
      "capabilities": {},
      "clientInfo": { "name": "my-agent", "version": "1.0.0" }
    }
  }'
```

调用 `ingest` 写入任务示例（支持 `idempotencyKey` 幂等重试）：

```bash
curl -X POST http://127.0.0.1:3000/api/bridge/mcp \
  -H "Authorization: Bearer <YOUR_BRIDGE_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "jsonrpc": "2.0",
    "id": 2,
    "method": "tools/call",
    "params": {
      "name": "ingest",
      "arguments": {
        "date": "2026-12-21",
        "idempotencyKey": "demo-plan-001",
        "sourceAgent": "MyAgent",
        "tasks": [
          {
            "title": "整理读书会提纲",
            "startTime": "08:30",
            "minutes": 40,
            "criteria": ["列出三个讨论问题"]
          }
        ]
      }
    }
  }'
```

已内置并实测的 **20 个 MCP Tools**（可通过 `tools/list` 动态获取完整 JSON Schema）：

| 分类 | 工具名 | 说明 |
|---|---|---|
| 上下文与排期 | `context`, `schedule`, `now`, `reminders` | 获取完整上下文、当日排期/空档、当前任务与提醒清单 |
| 任务管理 | `ingest`, `tasks_list`, `task_create`, `task_update`, `task_delete`, `tasks_deleted`, `task_restore` | 批量幂等导入、查询、局部更新、软删除与 30 天回收站恢复 |
| 固定占用 | `blocks_list`, `block_create`, `block_update`, `block_delete` | 管理课表、通勤、预约等固定时间块 |
| 增量与方法库 | `events`, `audit`, `stats`, `skills_list`, `skill_submit` | 按游标补拉事件流（`nextCursor`）、审计查询、统计与提交 Skill 草稿 |

### 3. Bridge REST API

使用相同的 `Authorization: Bearer <YOUR_BRIDGE_TOKEN>` 请求头，可直接调用以下已验证接口（访问 `/api/bridge/docs` 可查看机器可读的接口说明）：

| 方法 | 路径 | 说明 |
|---|---|---|
| `GET` | `/api/bridge/docs` | 获取 Bridge 接口说明 |
| `GET` | `/api/bridge/context?date=YYYY-MM-DD&days=7` | 获取用户档案、固定块、排期、统计与 Skill 完整上下文 |
| `GET` | `/api/bridge/schedule?date=YYYY-MM-DD` | 获取指定日期排期与空闲时段 |
| `GET` | `/api/bridge/now?date=YYYY-MM-DD&time=HH:MM` | 获取当前应执行任务与下一项安排 |
| `POST` | `/api/bridge/ingest` | 批量幂等导入任务并自动排期 |
| `GET` | `/api/bridge/tasks` | 按日期、区间、状态或来源筛选任务 |
| `PATCH` / `DELETE` | `/api/bridge/tasks/:id` | 更新或软删除未锁定任务（已锁定返回 `409`） |
| `GET` / `POST` | `/api/bridge/tasks/deleted`, `/api/bridge/tasks/:id/restore` | 查看并恢复 30 天内软删除的任务 |
| `GET` / `POST` / `PATCH` / `DELETE` | `/api/bridge/blocks`, `/api/bridge/blocks/:id` | 管理周期或单次固定占用块 |
| `GET` | `/api/bridge/events?since=&limit=50` | 增量补拉事件流（配合 `nextCursor` 去重推进） |
| `GET` | `/api/bridge/audit` | 查询关键操作审计记录与前后快照 |
| `GET` | `/api/bridge/stats?days=7` | 读取近 1–30 天完成率、时长与延期统计 |
| `GET` / `POST` | `/api/bridge/skills` | 读取 Skill 库或提交待审阅的 Skill 草稿 |

示例：读取 7 天统计

```bash
curl "http://127.0.0.1:3000/api/bridge/stats?days=7" \
  -H "Authorization: Bearer <YOUR_BRIDGE_TOKEN>"
```

---

## 本地部署步骤

### 环境要求

- Node.js 22+（附带 npm）

### 1. 克隆仓库并安装依赖

```bash
git clone https://github.com/acher12322/LearnOS.git
cd LearnOS
npm ci
```

### 2. 配置环境变量

复制 `.env.example` 为 `.env.local`：

```bash
# macOS / Linux
cp .env.example .env.local

# Windows PowerShell
Copy-Item .env.example .env.local
```

默认 `.env.example` 已配置为**本地单用户模式**（嵌入式 PGlite，数据保存在 `.data/pglite`，无需外部数据库）：

```env
AUTH_MODE=local
PGLITE_DATA_DIR=.data/pglite
DATABASE_URL=
```

> 安全提示：本地模式为单用户免登录模式，请仅绑定 `127.0.0.1` 供本机访问。如需独立部署多用户线上版本，请按 `.env.example` 中的注释配置自己的 PostgreSQL 与 Supabase 环境变量。

### 3. 启动开发服务

```bash
npm run dev -- --hostname 127.0.0.1 --port 3000
```

在浏览器访问 [http://127.0.0.1:3000](http://127.0.0.1:3000) 即可使用。

### 4. 检查、测试与构建

```bash
npm run typecheck
npm test
npm run build
```

---

## 开源协议

本项目基于 [MIT License](./LICENSE) 开源。