# GitHub 趋势档案

双击 `dashboard.html` 查看正式榜单，双击 `examples/dashboard.html` 体验含五期虚构数据的演示。可按日期查看榜单、搜索仓库或语言，点仓库名进入当天的项目详情。页面所需的脚本、图表和样式随项目提供，直接从本地文件读取。

## 接入每日 10 点的采集任务

将[每日采集提示词](DAILY_TASK_PROMPT.md)的全文粘贴到现有任务。任务通过 HTTP 将完整 JSON 提交到 GitHub 的 `main` 分支，路径为 `inbox/YYYY-MM-DD.json`。在任务平台的私密连接中配置仅授权 `cc0824/github-trending` 的 GitHub 令牌，仓库 Contents 权限设为 Read and write，由连接向 api.github.com 注入 Bearer 认证头。

仓库需启用 Actions，并允许工作流写入 main。成功提交输入后，工作流导入快照，把正式数据提交回 main，移除已处理的输入。失败时可在仓库的 Actions 页查看 Import trending snapshots 的日志，修正输入后重新提交。电脑开机后执行 `git pull --ff-only origin main`，再打开本地看板即可查看新数据。

### 在本地直接导入

在现有任务成功取得完整榜单并写出 UTF-8 JSON 后调用导入命令。导入器支持 macOS / Linux 和 Python 3.9+，只使用标准库。命令可以从任意工作目录执行，将最后一个参数换成任务的实际输出文件。

```sh
python3 /Users/zhaoxin/code/github-trending/trending.py import /实际输出目录/trending.json
```

如果采集程序输出 JSON 到标准输出，导入命令也接受 `import -`。导入失败会返回非零退出码并输出错误原因。整次采集失败时应跳过导入；有部分结果时可在输入中设 `"complete": false`，导入器会拒绝发布。同一天再次成功导入会替换当天的完整快照，支持按任意日期顺序补录。

### 输入格式

`examples/input.json` 是可直接解析的完整样例。外层需要 `captured_at`（带时区的 ISO 时间）和非空的 `projects` 数组。可选 `scope` 默认是 `daily/all-languages`。日期以 Asia/Shanghai 的采集日为准。

| 项目字段 | 内容 |
| --- | --- |
| repo、rank | 必填。仓库全名 owner/name 以及从 1 开始的整数排名。传整个榜单，仓库唯一、排名连续。仓库地址由全名生成。 |
| description、language | 简介、主要语言，字符串。 |
| stars_total、stars_today | 总 Star 及页面显示的当日新增 Star，非负整数。未知可省略或填 null。 |
| readme、architecture、examples | README 原文、架构解读、使用场景及示例，各自为 Markdown 字符串，支持代码块、表格等。 |
| images | 可选对象。将 Markdown 中使用的图片地址映射到输入 JSON 所在目录下的图片文件，如 `{"docs/demo.png":"attachments/demo.png"}`。标准输入以当前目录为基准。支持 PNG、JPEG、WebP、GIF。 |

图片在导入时复制到本地归档。若采集器未保存某张配图，阅读页显示替代文字。主动点击 GitHub 仓库或文档外链会打开相应网站。

## 历史记录与指标

- `data/daily/` 按天保存排名、指标和详情版本引用；`data/details/` 和 `data/images/` 按内容摘要去重。相同文本可以由多天的快照引用，修改后的文本产生新版本。
- 排名变化与前一自然日比较；前一日缺失时显示“昨日缺数据”。“回榜”表示之前采集到过该仓库，“新上榜”表示此前归档中没有记录。
- 持续热门按所选日期之前（含当天）的 7 或 30 个自然日内上榜天数排序，同天数按最佳名次优先，最多展示十个项目。页面同时给出实际采集天数。
- 详情页按所选日期显示对应版本及截至当日的 30 天趋势。排名第 1 在最上方。缺少观测值时图表留空；已观测的零值保留。
- 收藏某次快照可直接保存详情页地址。移除详情页地址中的 `date` 参数，即可始终查看该仓库最近一次上榜记录。

## 备份与重建

备份整个项目目录即可保留可直接浏览的看板。归档的原始数据在 `data/daily/`、`data/details/` 和 `data/images/`；恢复这些目录后执行 `python3 trending.py build` 可重建缺失的详情脚本和榜单索引，再刷新浏览器。导入使用文件锁串行执行，并在详情就绪后原子替换榜单索引。

Markdown 渲染使用随项目分发的 Marked，许可证位于 `assets/vendor/marked-LICENSE.md`。
