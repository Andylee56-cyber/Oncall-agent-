# SuperBizAgent 前端

独立前端项目，支持 **热重载（HMR）**，不修改后端代码。

## 已实现

- 快速对话页：对接 `POST /api/chat`
- API 前缀：`http://localhost:6872/api`

## 启动

```powershell
cd frontend
npm install
npm run dev
```

浏览器访问：http://localhost:5173

修改 `src/` 下代码会自动热更新。

## 配置

`.env` 文件：

```
VITE_API_BASE_URL=http://localhost:6872/api
```

## 接口说明

```json
POST /api/chat
{
  "Id": "session-xxx",
  "Question": "你的问题"
}
```

响应：

```json
{
  "code": 200,
  "message": "success",
  "data": {
    "success": true,
    "answer": "回答内容",
    "errorMessage": null
  }
}
```

## 注意

1. 先确保后端在 `6872` 端口运行
2. Vite 已配置 `/api` 代理到 `http://localhost:6872`，开发时也可直接用相对路径
