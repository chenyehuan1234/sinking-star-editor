# 编辑器词库翻译说明

`src/locales/zh-CN.json` 是中文源词库，`src/locales/en.json` 是英文词库。词库覆盖工作台、工程与关卡库、桌面社区、素材与属性、快捷键、内置指南和诊断提示。两份文件使用相同的键。编辑器顶部右侧的语言菜单可即时应用所选语言。

## 可直接发给翻译 AI 的要求

> 请把随附 JSON 中每条记录右侧的中文值译成自然、简洁的目标语言，然后交回完整的 JSON 文件。英文游戏名使用 **Order of the Sinking Star**。
>
> 保留每个键及其原始拼写。相同概念使用一致的英文。按钮尽量简短，帮助正文和错误提示应保留原意、条件和下一步操作。
>
> 保留 `{0}`、`{1}` 等占位符及其出现次数。按英文语序移动占位符时，保留各自编号。保留 `Ctrl+S`、`F1`、`X/Y/Z`、文件扩展名、代码标识和 JSON 中的换行转义 `\n`。
>
> 请输出 UTF-8 JSON 对象。每个值都应是字符串。使用双引号和两空格缩进，交付文件内只放 JSON。

常用术语可统一如下。

| 中文 | 英文 |
| --- | --- |
| 关卡 / 工程 | level / project |
| 关卡库 / 关卡社区 | Level Library / Community |
| 大地图 | overworld |
| 试玩 / 临时试玩 | playtest / temporary playtest |
| 门闸 / 开关 | gate / switch |
| 机关 / 频道 | mechanism / channel |
| 地形 / 布景 | terrain / scenery |
| 镜头 / 规则分屏 | camera / regular split-screen |

## 验收与其他语言

收到译稿后，用译稿替换对应的词库文件。在项目根目录运行 `npx tsx --test tests/localization.test.ts` 检查键和占位符，再运行 `npm run typecheck` 和 `npm run build`。

新增语言时复制中文源词库作为翻译模板。按 BCP 47 语言标签命名 JSON 文件，在 `src/language.ts` 中登记词库与语言名称。
