# Smart OnCall Agent（智能 OnCall Agent）

面向研发 / 运维 OnCall 场景的 Agent 作品：知识库问答 + 多轮工具对话 + AIOps 自动排障，带独立前端与链路可观测（Agent Trace）。

## 功能一览

- **Dialogue Agent**：LangGraph 多轮对话、工具调用、`thread_id` 会话隔离
- **AIOps Agent**：Plan → Execute → Replan，基于告警模板自动排查并生成 Markdown 报告
- **RAG 知识库**：Markdown 上传 → 分块（≈800 / overlap≈100）→ Milvus 向量检索（Top-K=3）
- **MCP 工具**：日志（CLS）与监控指标查询；工具加载失败可降级；调用可重试
- **前端**：Vite + React，SSE 流式对话、会话历史、文档上传、一键 AIOps、**Agent Trace** 抽屉

## 仓库结构

```
frontend/                              # Vite 前端（http://localhost:5173）
super_biz_agent_py-release-2026-05-17/ # FastAPI + LangGraph 后端（默认端口 9900）
快速启动.md                             # 中文启动说明
```

## 快速开始

### 1. 后端

```powershell
cd super_biz_agent_py-release-2026-05-17
copy .env.example .env
# 编辑 .env，填入 DASHSCOPE_API_KEY

# 需要 Docker（Milvus）
.\start-windows.bat
```

- API 文档：http://localhost:9900/docs  
- 健康检查：http://localhost:9900/api/health  

### 2. 前端

```powershell
cd frontend
copy .env.example .env
npm install
npm run dev
```

打开 http://localhost:5173

## 技术栈

| 层 | 技术 |
|----|------|
| Backend | Python, FastAPI, LangChain, LangGraph, Milvus, DashScope, MCP |
| Frontend | Vite, React, TypeScript, SSE |

## 安全说明

- 请使用 `.env.example` 复制为 `.env`，**不要**把真实 API Key 提交进 Git
- 本仓库已忽略 `.env`、`.venv`、`node_modules`、本地数据目录

## License

个人作品集展示用途。
