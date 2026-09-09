# BossAI 情报晨报 Skill

[![CI](https://github.com/liufeng1976/bossai-intelligence-brief-skill/actions/workflows/ci.yml/badge.svg)](https://github.com/liufeng1976/bossai-intelligence-brief-skill/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/liufeng1976/bossai-intelligence-brief-skill)](https://github.com/liufeng1976/bossai-intelligence-brief-skill/releases)
[![License](https://img.shields.io/badge/license-non--commercial-orange)](LICENSE.md)

> 给 OpenClaw、Hermes、Claude Code、Codex 等 Agent 安装的一项独立能力：自动采集公开信源，去重和筛选，并输出「必读 / 速览 / 可跳过」三级晨报。

本项目只解决一件事：**把每天两小时的信息流筛选，压缩成十分钟可读的结构化情报简报。**

## 核心流程

```text
20+ 公开信源
→ 拉取与标准化
→ 时间窗口过滤
→ 去重
→ 主题相关度与时效评分
→ 可选 OpenAI-compatible AI 复核
→ 必读 / 速览 / 可跳过
→ Markdown + JSON 晨报
→ 可选 Webhook 推送
```

## V0.1 支持

- Hacker News 官方 API；
- ArXiv 分类 RSS；
- Reddit 板块 RSS；
- 通用 RSS / Atom；
- 24 个默认示例信源；
- 每个 Feed 可配置 `fallbackUrls`，用于用户自己的 RSSHub、镜像或代理；
- 标题与链接双重去重；
- 主题、时效、来源权重和互动数据评分；
- 可选 OpenAI-compatible 模型复核；
- Markdown、JSON 和 manifest 输出；
- 通用 Webhook 推送；
- 离线 Fixture 演示和自动测试；
- Agent 可读取的 `skill/SKILL.md`。

## 最快体验

要求 Node.js 20.11 或更高版本，无第三方运行依赖。

```powershell
npm test
npm run demo
```

演示结果会生成到：

```text
outputs/demo/brief.md
outputs/demo/brief.json
outputs/demo/manifest.json
```

## 实时运行

复制配置：

```powershell
copy config\sources.example.json config\sources.local.json
```

编辑关注主题和信源。某个站点在当前网络不可达时，可以为该信源加入用户自行维护的备用地址：

```json
{
  "id": "reddit-saas",
  "type": "reddit",
  "url": "https://www.reddit.com/r/SaaS/.rss",
  "fallbackUrls": ["https://your-rss-mirror.example/reddit/SaaS"]
}
```

然后运行：

```powershell
node bin/bossai-intelligence-brief.mjs run `
  --config config/sources.local.json `
  --output outputs/latest
```

只验证配置：

```powershell
node bin/bossai-intelligence-brief.mjs validate `
  --config config/sources.local.json
```

## AI 复核

默认使用确定性评分完成三级筛选。`llm.enabled=true` 只表示调用方希望由 BossAI Skill Host 进行 governed 语义复核；本 Skill 不再保存 Provider URL/API Key，也不直接调用 OpenAI-compatible Provider。模型选择、Key、计量和路由统一由 BossAI OS 负责。

本仓库没有模型 Provider Key 配置项。Standalone CLI 在 `llm.enabled=true` 时只报告 `bossai-os-governed-ai-required`；由 BossAI Agent / Skill Host 把已收集证据交给 BossAI OS 执行语义复核。

若运行环境存在 `NODE_TLS_REJECT_UNAUTHORIZED=0`，系统会把“TLS 证书校验已关闭”写入晨报和 CLI 结果。生产环境必须移除该设置并配置正确的 CA 证书。

## 手机推送

开源版提供通用 Webhook，不绑定某一家平台。把飞书、Slack、Discord、自建 ntfy 或自动化平台的 Webhook URL 放入环境变量：

```text
BOSSAI_BRIEF_WEBHOOK_URL=https://your-webhook.example/path
```

配置中启用 `notification.enabled=true`，运行时增加 `--push`。系统只会推送简报摘要和本地输出位置，不会自动发布到社交平台。

## 每天早上 7 点

Skill 本身负责能力，不强行接管用户系统。可由宿主 Agent 的定时任务、Windows 任务计划程序、cron 或 CI 在每天 07:00 调用同一条 `run` 命令。配置示例见 `docs/SCHEDULING.md`。

## 默认输出

```text
brief.md       人类可读晨报
brief.json     Agent 可继续处理的结构化结果
manifest.json  本次运行、来源成功/失败和文件清单
```

`manifest.ok=true` 表示报告文件成功生成；`manifest.status` 用 `complete`、`partial` 或 `failed` 区分全部信源成功、部分信源失败和全部信源失败。自动化任务不能只检查 `ok`，还应读取 `status` 和 `sourcesFailed`。

## Agent 安装

Skill 文件位于：

```text
skill/SKILL.md
```

可复制到宿主 Agent 的 Skill 目录，或运行：

```powershell
node scripts/install-skill.mjs --target "C:\path\to\agent\skills"
```

安装器只复制 Skill 文件，不启动服务、不修改系统定时任务，也不读取密钥。

## 开源与商业边界

本项目采用源码可见、非商业许可：

- 允许查看、学习、修改和个人非商业使用；
- 禁止未经授权用于收费服务、商业 SaaS、企业内部营利用途、代运营、白标产品或付费产品集成；
- 商业使用必须获得 **刘风 / BossAI** 的书面授权。

详见 `LICENSE.md` 和 `COMMERCIAL_LICENSE.md`。

## 路线图

- V0.1：采集、去重、三级筛选、晨报、Webhook；
- V0.2：增量缓存、失败重试、来源健康度；
- V0.3：行业包、竞品监控、内容选题转化；
- 商业版：托管调度、多用户、多渠道推送、高级行业模板、团队权限和可视化看板。

## 品牌

- 项目：BossAI 情报晨报 Skill
- 作者：刘风 / BossAI
- 当前版本：0.1.0
