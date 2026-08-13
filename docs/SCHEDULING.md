# 每天 07:00 自动运行

BossAI 情报晨报 Skill 只提供可重复调用的能力，不会在安装时偷偷修改系统定时任务。请由用户明确选择调度方式。

## Windows 任务计划程序

程序：

```text
C:\Program Files\nodejs\node.exe
```

参数：

```text
C:\Users\<USER>\bossai-intelligence-brief-skill\bin\bossai-intelligence-brief.mjs run --config C:\Users\<USER>\bossai-intelligence-brief-skill\config\sources.local.json --output C:\Users\<USER>\bossai-intelligence-brief-skill\outputs\daily --push
```

起始位置：

```text
C:\Users\<USER>\bossai-intelligence-brief-skill
```

触发器设置为每天 07:00。只有已经配置 Webhook 且需要手机推送时才保留 `--push`。

## cron

```cron
0 7 * * * cd /path/to/bossai-intelligence-brief-skill && /usr/bin/node bin/bossai-intelligence-brief.mjs run --config config/sources.local.json --output outputs/daily --push >> logs/cron.log 2>&1
```

## Agent 调度器

让宿主 Agent 每天 07:00 执行：

```text
在 BossAI Intelligence Brief Skill 目录运行实时晨报命令；读取 manifest.json；`ok=true` 表示报告文件已成功生成，`status=complete|partial|failed` 表示信源健康状态；只有生成成功后才向用户推送 brief.md 摘要；遇到 partial 或 failed 必须明确列出失败信源；不要隐藏错误；不要自动发布到社交平台。
```

## 上线前检查

1. `npm test` 通过；
2. `npm run demo` 通过；
3. 实时配置 `validate` 通过；
4. 手工运行一次实时采集；
5. 确认输出目录可写；
6. 手工测试 Webhook；
7. 最后再启用每天 07:00 调度。
