# 关卡资料 JSON 阅读指南

快速导出整组关卡默认生成可重新导入的 AI v3 JSON。需要本文所述的原生关卡资料时，请在「导出与分享」选「关卡资料 JSON（供 AI 阅读）」。

把本指南和 `.level-study.json` 一起发给 AI。适用于 `format: "sstar-level-study"`、`version: 1`，包括旧版导出。新版 JSON 自带 `readingGuide` 和 `levelIndex`，单独发 JSON 也能先按索引阅读。

## 先按关卡和高度读

1. 从 `levelIndex` 找到要分析的关卡，再按 `id` 查 `levels`。旧版可直接读 `levels[].id`、`title`、`group`。`template` 是原生来源场景名。每关各有自己的坐标和对象 ID，跨关引用可能指向导出范围之外。
2. 将 `terrainRuns` 展开为各高度层的实体格，再叠放 `objects`。保留负坐标、小数坐标和同格多个物件。空白 XY 位置需要结合下层实体、水面和水平栅栏判断。
3. 遇到水域、分屏或循环时，再查 `water`、`camera`、`topology`。未知或缺失字段标为待核实。最后整理机关关系和可能的解题路线，交给游戏试玩验证。

## 坐标和地形

- 原生坐标是 `[x,y,z]`。X 向东增大，Y 向北增大，Z 向上增大。对象位置是原生模型的定位点，碰撞占位还取决于类型、旋转和缩放。
- 每条 `terrainRuns` 是 `[顶面Z, y, 最小X, 最大X]`，X 两端都包含。每个格体积从 `顶面Z-1` 延伸到 `顶面Z`。例如原版「反射光束」组的 `[0,5,7,16]` 表示 Y=5、顶面 Z=0 的一排共 10 格，覆盖 X=7 至 16。角色的脚在 Z=0 时，可以站在这层表面。
- `terrainPaint`、`terrainMaterials` 的 `at` 都用 `[x,y,顶面Z]`。面编号为 `0=+X`、`1=-X`、`2=+Y`、`3=-Y`、`4=+Z 顶面`、`5=-Z 底面`。这些数组记录编辑器能读取的表面覆盖，缺失字段时无法从该数组确定原版模板的材质。
- `summary.terrainLayers` 只统计实体顶面 Z。对象和水面可能出现在其它高度。

## 物件和机关

对象的 `id` 用于引用，`type` 是原生类型，`label` 是便于阅读的中文名，`model` 是网格名。 `rotation` 是四元数 `[x,y,z,w]`，`scale` 是三轴缩放。 `properties` 包含原生字段并省略部分默认值。 `partial: true` 表示缺少可用的属性解析，不能仅凭模型名确定具体行为。

| 原生类型 | 分析时先看什么 |
| --- | --- |
| `Guy` | 角色。相同的 `controlGroup` 表示同步接收动作。不同组分别处理。`skill_flags` 和 `inventory_flags` 是原生位标记。 |
| `Gate`、`Switch` | 先用 `properties.flavor` 查可能的频道关联。同频道还需看开关的 `special_type`、门闸的 `notted`（反向）、`open`（记录中的状态）和其它触发来源。单看状态或外观不足以推断运行时响应。 |
| `Promesst_Light`、`Mirror` | 发射器看 `color`、`rotation`、`vertical_up`、`vertical_down`。镜面看 `is_magic`、`mirrorable`、`is_vertical`、`is_vertical_downward` 和 `rotation`。还要核对供电以及实际入射面。 |
| `Gem`、`Gem_Slot` | 宝石和宝石槽。比较三轴坐标判断起始时是否同格，并结合循环、房间与光束位置分析供电。 |
| `Fence` | 看 `is_floor` 区分水平栅栏和边缘栅栏，结合 `blocking`、`rotation` 和模型判断作用在哪条边。 |
| `Rock`、`Rover`、`Lily` | 石块或晶体、推车、荷叶。看模型和属性区分变体，再判断玩家可从哪个方向接触。 |
| `Tree` | 德鲁伊可变形的玩法树木。用 `Fence.properties.belongs_to_tree` 查树根栅栏，用 `transmute_spawner_source_id` 查变形后的生成器关联。 |
| `Wardrobe`、`Artifact` | 衣柜或神器。看技能、装备位标记及 `kind`，避免用外观猜角色能力。 |
| `Elevator_Platform`、`Stairs` | 平台的 `bottom_owner` 和 `top_owner` 指向两端。每个端点同时记录平台和另一端的 ID。平台坐标决定起始位置。 |
| `Teleporter`、`Marker` | `target_id` 指向另一个传送器或落点。双向传送要核对两条引用。带脚本的标记还有其它用途。 |
| `Spawner`、`Activator` | `spawned_entity_id` 指向生成或复位的对象。激活器通过 `spawner_1` 到 `spawner_16` 关联多个生成器。 |
| `Door`、`Level_Entry` | 出口或入口。若出现 `target_level`、`switch_to_level_set`、`level_name` 等引用，保留原拼写，核对目标是否在当前资料中。 |

## 水域、镜头和循环

- 水格索引为 `(y - water.y) * width + (x - water.x)`，一行沿 X 增大，下一行沿 Y 增大。读取 `cells[index]`，`byte & 1` 为 1 表示有水，`(byte >>> 2) & 7` 解出方向。0 静水、1 东、2 北、3 西、4 南。其他值保留为未知方向。 `gridZ` 可用时表示玩法网格高度，`z` 是视觉水面高度。
- 用 `camera.perScreen`、`origin`、`screenSize`、`margins` 看规则分屏，用 `layers`、`controls`、`regions` 看楼层取景和特殊区域。镜头边界不能直接当实体墙。
- 用 `topology` 分析关卡范围和循环，再看 `settings` 中的机关时序或光照等参数。资料保留静态场景数据，省略存档、录制的操作和解法、装饰及资源文件。

## 从资料改写成新的 AI 关卡

把资料用于理解设计，再按编辑器「AI 导入 → 提示词库」生成一份 `sstar-ai-level` 或 `sstar-ai-levels`、`version: 3` 的 JSON。以分析区域的最小 X 和最大 Y 为原点，则 `列 = x - minX`，`行 = maxY - y`，Z 保持原值。实体体素写入对应顶面高度的 `layers[].solid`，水格写入 `layers[].water`，物件单独写进 `objects`。保留无法用 v3 表达的原版机制清单，后续可在编辑器中补上。

v3 的列和行必须是整数。保留 `origin: [minX, maxY]` 即可还原原生坐标。半尺寸发射器或开关可用 `scale: 0.5` 和 `slot` 表达四分格位置。其它小数 XY 使用 `offset: [向右, 向下]`，每项在 −0.5 到 0.5 之间。参照提示词转换旋转，尤其注意镜面朝向和竖直栅栏的格边。

栅栏统一为 `fence`（单条竖直格边）和 `floor_fence`（水平薄地板）。门闸的 1.5 格款按 1 格转换，开合方向、初始打开与反向响应分别记录。编辑用的原生组合不作为物件导出。角色多控仍使用 `hero.group`。单关出口保留其位置、初始开合和启用状态。剧情和跨关出口按普通本关出口处理，差异会在转换报告里列出。

V3 用 `splitScreen` 决定规则分屏及供能房间。例如 `"splitScreen":{"size":[6,6],"origin":[0,0]}` 表示从地图左上格开始，每 6 格划分一个房间。分屏起点也可以在地图外。导出会保留每屏尺寸、起点、边距和有效的楼层分界。省略 `splitScreen` 的关卡仍按单屏导入。宝石槽和发射器的供能要同时看水平房间和楼层。

`"wrapping":true` 让地图 X/Y 首尾相接，循环周期为地图宽高。省略或填 `false` 即关闭循环。原版循环关导出时会写入精确边界，例如 `"wrapping":{"origin":[0,0,-1],"size":[24,24,8]}`。起点是循环范围左上格的列、行和最低 Z。尺寸是宽、高和 Z 格数。只有 X/Y 循环。循环边界与房间网格不整屏对齐时，转换报告会提示接缝对房间的影响。

非循环关卡可以用同样结构的 `bounds` 保留原版逻辑范围。逻辑范围和 JSON 行列尺寸可以不同。扩建地形或新增更高楼层时，请同步调整 `bounds`，也可省略它以重新自动计算。使用 `bounds` 时，`wrapping` 只接受布尔值或省略。

`timing` 保留全关时序。比如 `"timing":{"skipInterval":0.15,"lilyInterval":0.25}`。飞石、荷叶、小推车的间隔分别用 `skipInterval`、`lilyInterval`、`roverInterval`，荷叶起动延迟用 `lilyStart`，单位均为秒。`fallingRate` 是下落速率倍率。荷叶对象可用 `movementGroup` 保留原版移动组，用 `movingDirection` 设置 N、E、S、W 方向。飞石的可选 `flipTarget:true` 保留原版 `FLIPPING_TARGET` 标志。

`checkpoint` 表示关内存档点。例 `{"type":"checkpoint","id":"rest","at":[2,1,0]}`。若相邻格也是同一个检查点的触发位置，可另外写 `{"type":"checkpoint","secondaryTo":"rest","at":[2,2,0],"hidden":true}`。原版检查点按角色踩格的存档点导出，保留位置和有效的主附关系。

`{"type":"exit","appearance":"boat","at":[8,4,0],"facing":"N"}` 放置船形出口。把出口放在有地面支撑、角色能到达的码头格。原版航行关优先采用目的地船附近的码头格，有唯一返程目标时也可在该处生成船形出口。

把每套垂直电梯合成一个 `elevator` 对象，用下端的 `at` 和上端的 `topZ` 表达。传送器、落点和生成器用本关唯一的 `id`，把原生 ID 关系改写成 `target` 或 `spawners`。飞石使用 `skipping_stone`，怪物门闸使用 `monster_gate`。发射器的 `UP` 和 `DOWN` 表示沿 Z 轴发射。具体字段和值以编辑器的「完整规范」为准。

玩法树木使用 `tree`，树根用竖直 `fence`，其 `rootOf` 引用对应树木的 `id`。生成器可把树木的 `id` 写入 `target`，重新导入时会恢复树木和树根的原生生成器关联。

### 可复制给 AI 的阅读提示词

```text
请阅读随附的 sstar-level-study 关卡资料。先选我要分析的关卡；如果我没有指定，先按分组列出关卡和主要机制。
对选中的关卡，请按 Z 逐层重建地图，标明坐标范围、坐标方向、实体表面、空洞和水格。单独列出角色及控制组、可动物件、机关与出口。
用对象 ID 和坐标说明门闸、开关、供电与光束关系。一格内有多个对象时全部保留。写明哪些结论来自字段，哪些是推测，哪些需要试玩验证。
如果我要求改编，请先列出原版布局中 v3 能表示的内容和需要手工补的内容，然后按另外给你的 AI 导入提示词输出新关卡 JSON。
```
