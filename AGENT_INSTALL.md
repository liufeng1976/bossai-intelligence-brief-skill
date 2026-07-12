# Agent 安装说明

## 一条命令

仓库发布到 GitHub 后，可交给 Agent 执行：

```powershell
npx -y github:liufeng1976/bossai-intelligence-brief-skill --agent codex
```

`codex` 可替换为：

```text
openclaw
hermes
claude
codex
```

项目级安装：

```powershell
npx -y github:liufeng1976/bossai-intelligence-brief-skill `
  --agent codex `
  --workspace "C:\path\to\project"
```

指定 Skill 根目录：

```powershell
node scripts/agent-bootstrap.mjs `
  --agent codex `
  --target "C:\custom\skills"
```

## 安装器实际执行内容

1. 检查 Node.js 版本；
2. 运行 `npm test`；
3. 运行离线 Demo；
4. 将 `skill/` 复制到 Agent 的 Skill 目录；
5. 写入仅包含本地 `skillHome` 的 `config.json`；
6. 输出安装位置、测试结果和权限边界。

安装器不会：

- 创建系统定时任务；
- 写入 API Key 或 Webhook；
- 登录任何平台；
- 自动发布内容；
- 修改用户信源；
- 启用商业用途授权。

## 默认目录

```text
Codex:    ~/.codex/skills/bossai-intelligence-brief
Claude:   ~/.claude/skills/bossai-intelligence-brief
Hermes:   ~/.hermes/skills/bossai-intelligence-brief
OpenClaw: ~/.openclaw/skills/bossai-intelligence-brief
```

使用 `--workspace` 时，安装到对应项目目录下的 Agent Skill 位置。

## 安装后验收

Agent 应当：

1. 读取安装后的 `SKILL.md`；
2. 确认 `config.json` 中的 `skillHome` 存在；
3. 读取 `outputs/demo/manifest.json`；
4. 确认 Demo 为 fixture 模式；
5. 在用户配置实时信源之前，不声称已完成实时采集；
6. 在启用手机推送之前，要求用户自行配置 Webhook 环境变量。
