# v0.14.18 · 地形分块、整格刷色与新版试玩适配

## 中文

### 地板和墙壁可以整块编辑

- 选择「地形块」，点击新框铺的地形可按块选择。切到「逐格选择」可以只取其中几格，按住 Shift 可加选。输入 X、Y、Z 偏移后可以移动或复制，也能删除、合并和拆分。目标已有其他地形时会提示，避免覆盖。
- 想把旧关卡中的散格整理成块，可先逐格选取，再点「合并」。移动和复制会保留六面的颜色与材质。
- 地形刷色和粉刷材质支持「单面」与「整格（六面）」。选「空白（整格隐藏）」后，编辑器以线框标记该格，游戏中隐藏白模并保留碰撞。重新刷普通材质即可恢复显示。

### 大面积铺设提速

同机单次框铺 100 × 100 格的开发测试中，地形对象从 10,000 个减少至 49 个，铺设处理从 2,160 ms 降至 643 ms，运行数据从 4.51 MB 减至 2.31 MB，随后删除单格从 119 ms 降至 25 ms。数据仅对应这组地形操作，不代表整个游戏启动时间。

### 剧情与试玩

- 修正同一角色连续多句自定义对白从同一时间开始的问题。按每句时长依次显示，并在编辑时提示时间安排。
- 适配 Steam Build 27506648 的解法录制。录制使用独立临时存档，每回合自动保存，通关后读取包含终点动作的记录并自动退出。普通试玩保留原自动保存间隔。未通关或只有过期记录时，保留已有解法。
- 恢复独立试玩中的时间加速，默认按住 Alt 或手柄左扳机。原游戏程序和正式存档保持独立。游戏内回放未适配，请使用「在编辑器预览解法」。
- 改进新版模板另存和原生栅栏重建，修复移动原版大地图入口时可能额外改写其他记录的问题。

## English

- Use the terrain block tool to select a new rectangular placement, or select individual cells and Shift-select more. Move or copy by an XYZ offset, merge, split or delete. Copies retain face colors and materials.
- Paint a single face or all six. The blank material hides a cell in game while keeping collision and a wireframe in the editor. Apply a regular material to restore it.
- In one 100 × 100 placement benchmark, terrain processing fell from 2,160 to 643 ms and runtime data from 4.51 to 2.31 MB. These figures measure terrain work, not game startup.
- Consecutive custom lines by the same speaker now use cumulative start times.
- Steam Build 27506648 supports solution recording and fast time in isolated playtests. Hold Alt or the left trigger. Recordings autosave each turn and capture the winning move. Ordinary playtests keep the original autosave interval. Use the editor to preview solutions. In-game replay remains unsupported.
- Improved template renaming, native fence reconstruction and preservation of unrelated records when moving original world entrances.

# v0.14.17 · 剧情对话、进场动画与连续关卡

## 中文

这次可以把多关串成一段有对白和转场的流程。想快速试一遍，可以先做两关，给第一关加开场对白，再把两关放进同一序列，从大地图进入第一关。

### 给关卡加对白

进入小关，取消物件选择，打开右侧「属性 → 关卡设置 → 剧情与对话」。

1. 在「触发时机与对象」里选择目标。开局、过关对白绑定角色。也可以选择存档点，或先在关卡设置中点「绘制剧情区域」，在当前高度拖框，等角色走进区域时触发。
2. 选「原版对白」可按台词、角色或编号检索，多个关键词用空格隔开。勾选「有配音」可筛出带原声的片段。对白和录音由本机游戏提供。
3. 选「自写字幕 · 实验」可逐句指定说话人和文字，支持 1–100 句，没有配音。每个触发点可绑定一段对白。
4. 点「应用对话」并保存。要修改已有对白，可按台词、触发时机或对象编号查找。绘制的区域标记可以在画布中选中、移动或删除。

### 调整进场动画

打开小关的「属性 → 关卡设置 → 进场与转场」。如果看到的是物件属性，先取消选择。

- **转场图案**可选英雄、镜子、光束、飞石、星形、六种双图案组合和三种终章图案。
- **入场镜头**可分别设置距离（0.1–10）、时长（0.1–15 秒）和视野（5–120°）。留空沿用游戏默认值，右侧重置按钮可恢复模板设置。
- 要检查完整的过场效果，选择整个工程试玩，从大地图进入小关。

### 通关后自动进入下一关

在自制工程左侧关卡列表点「连续关卡 → 新建序列」，搜索关卡或分组，添加小关，拖动调整顺序，再点「应用序列」并保存。

- 从序列第一关开始，完成后依次进入下一关，最后一关结束后返回大地图。未加入序列的关卡仍可独立游玩。
- 每关只能加入一个序列。编排顺序不会改变原有目录分组。已指定目的地的出口仍按原设置跳转，如未按预期进入下一关，请先检查出口目标。

### 在画布设置入口解锁条件

选中大地图上的**待解锁入口**，在右侧「解锁条件」点准星，再到画布点选需要先通关的入口。最多可选三个，支持「全部满足」和「任一满足」。清空条件后开局开放。

- **为什么刚进游戏就开了？** 「整个工程 · 继续」会读取之前的通关记录。条件已满足时，入口会直接开放。新放一个入口不会清除目标关卡的通关记录。
- **怎么验证初始上锁？** 在入口属性点「从头验证解锁」，或选「整个工程 · 从头」。这会重置独立的从头试玩存档，保留继续试玩的进度和正式游戏存档。添加前置条件时，顶栏若选中整工程继续试玩，会切到从头模式，可以手动改回。
- **同一关可以有多个入口。** 每个入口单独设置条件。若同关还有未设置条件的入口，属性面板会列出坐标，点击即可定位。
- 修复带前置条件的入口仍写入初始启用状态的问题。移除前置入口后，剩余条件会自动前移。

### 素材与工程修复

- 修复从素材库独立放置部分女王、玻璃薄地板、栅栏和标牌后，仍受原场景分组状态影响、只显示模型或无法正常生效的问题。
- 工程保存与分享保留对白、转场图案和连续关卡配置。自写字幕在试玩副本中生成，不修改原游戏安装目录。

## English

- **Story & dialogue.** Open a level, clear the selection and choose **Level Settings → Story & dialogue**. Bind lines to a character at start or victory, a checkpoint, or a zone drawn on the canvas. Search original conversations by text, speaker or ID and filter by voice availability. Custom subtitles are experimental and have no audio.
- **Entrance & transition.** Choose a transition glyph and set camera distance, duration and field of view. Enter from the world map to check the complete transition.
- **Level sequences.** In the project level list, choose **Level sequences → New sequence**, add levels, drag to reorder and apply. The last level returns to the map. Each level can belong to one sequence. Folders and explicit exit destinations are preserved.
- **Entrance prerequisites.** Pick up to three prerequisite entrances on the map and require any or all of them. Resume keeps previous clears. Use **Test unlocks from scratch** for a blank playtest save without losing resume progress. The inspector also identifies other ungated entrances to the same level.
- **Fixes.** Gated entrances now start disabled in the exported map. Standalone placement no longer carries over inappropriate source-group flags for affected queens, glass floors, fences and signs.

## 本次检查

TypeScript 类型检查及 62 项相关自动测试全部通过，覆盖对白检索、连续关卡、原生关卡编译读回、入口关联和试玩存档隔离。发布前未另做整版游戏实机回归。

Windows x64 可下载 `Setup.exe` 安装，或将 `x64.zip` 完整解压后运行。两种包均需本机已有原游戏。可用 `SHA256SUMS.txt` 校验下载文件。

---

# v0.14.16 · 大工程编辑提速与本地文件保护

## 中文

- **修改物品、镜头和分屏更流畅。** 只复制当前编辑涉及的数据，保留其他关卡和撤销历史。用 40 关、约 8,000 条地形编辑记录的工程连续操作，修改闸门属性到预览返回的中位耗时从 12.5 毫秒降到 0.7 毫秒，调整镜头和分屏从 12.7 毫秒降到 0.8 毫秒。
- **后台校验减少重复传输。** 只改一关时，后台可复用上次确认的工程数据，继续检查完整工程和跨关关联。相同测试规模下，校验往返中位耗时从 37.6 毫秒降到 5.8 毫秒。重排关卡或缓存失效时自动重新发送完整工程。单关试玩仍会严格检查出口。
- **自动恢复更快。** 恢复列表复用快照摘要，索引缺失或损坏时从原快照重建。约 585 KB 的工程保留 30 份记录时，索引就绪后新增快照的中位耗时从 150 毫秒降到 8 毫秒。仍保留最多 20 份自动记录和 10 份手动记录。
- **保护本地文件。** 同名组合可以独立保存。资料库索引损坏时保留原文件并给出提示。工程保存、改名和导出按 UTF-8 字节数检查大小，必要时自动使用紧凑 JSON，避免写出超出读取上限的文件。
- **地形选取更准确。** 修正鼠标经过格子边角、镜头位于地形内部和远距离取点时的选格问题。

以上为同机分项实测，未计入界面绘制或游戏启动时间。实际耗时随工程内容、设备和缓存状态变化。

## English

- **Faster property, camera and split-screen edits.** Edits now copy only the affected data and preserve undo history. In a 40-level project with about 8,000 terrain operations, median time from a gate property change to a preview response fell from 12.5 ms to 0.7 ms. Camera and split-screen edits fell from 12.7 ms to 0.8 ms.
- **Less data transferred for background validation.** The worker reuses acknowledged project data and still checks the full project and cross-level links. Median round-trip time fell from 37.6 ms to 5.8 ms after editing one level. A directory reorder or cache miss triggers a full resend. Standalone playtests retain strict exit checks.
- **Faster recovery snapshots.** The recovery list reuses summaries and can rebuild a missing or damaged index from the original snapshots. With a 585 KB project and 30 records, writing a new snapshot took a median of 8 ms with a warm index, down from 150 ms. Retention remains 20 automatic and 10 manual snapshots.
- **Local file protection.** Assemblies with identical names can coexist. A damaged library index is preserved and reported. Save, rename and export operations check UTF-8 byte size and use compact JSON when needed to stay within the reader limit.
- **More accurate terrain picking** at cell edges and corners, from inside terrain and over long distances.

These measurements cover individual operations on the same machine. They exclude UI rendering and game startup. Results vary by project, hardware and cache state.

---

# v0.14.15 · 本地试玩增量构建提速

## 中文

- **大关卡改一处再试玩，整工程约 7.1 秒、独立单关约 5.7 秒。** 使用《升降机与双倍光束》实测。移动最重一关的一个方块后，启动含 6 关的完整工程用时 7.1 秒、工程内直接进入该关用时 7.5 秒、独立单关用时 5.7 秒。整工程没有改动时再次启动用时 3.3 秒。计时从发起试玩到游戏窗口出现，以上复测使用已有隔离试玩副本和当前编辑器会话缓存。
- **试玩校验和打包共用一份关卡构建结果。** 未改动的关卡复用已校验的构建结果，修改过的关卡可以从有效的编辑记录检查点继续。首次构建仍需处理完整数据，试玩继续使用独立存档。
- **大关卡导入也更快。** 地形和区域编辑记录复用索引。在同一导入流程中，实测样本最重一关的记录重放从约 122 秒降到 20 秒，输出的原生实体数据逐字节一致。

## English

- **Local playtesting after one edit took 7.1 seconds for a full project and 5.7 seconds for a standalone level.** Moving one block in the heaviest level of the six-level benchmark project took 7.1 seconds to launch the whole project or 7.5 seconds to jump directly into that level. Relaunching the unchanged project took 3.3 seconds. Timings end when the game window appears, using an existing isolated playtest copy and a warm editor session cache.
- **Validation and packaging share the same build output.** Unchanged levels reuse verified output, and edited levels can resume from valid edit-history checkpoints. First builds still process the complete data, and playtest saves remain isolated.
- **Faster large-level imports.** Terrain and region edits reuse indexes. Replay for the heaviest benchmark level dropped from about 122 seconds to 20 seconds in the same import pipeline, with byte-identical native entity output.

---

# v0.14.14 · 大关卡试玩与社区缩略图

## 中文

- **修复大关卡误报逻辑范围超限。** 空白关按实际地形格计算范围，单关逻辑格上限提高到 300 万。超限时会显示出错的关卡名与三个轴的尺寸。已在原生游戏验证 297.6 万格的关卡可移动和自动切屏。
- **大工程的小关可以在本机拆包。** 社区服务器无法拆出所选小关时，桌面端下载并校验完整包，再提取所需关卡与依赖。完整工程无法导入时仍可另存原始分享包。
- **恢复社区小关缩略图。** 新工程随发布附带首批最多 12 张逐关图。桌面端按可见范围为旧作品生成并缓存缺图。作者展开关卡组可补传，网页端随后也能显示。
- **分屏镜头新增「游戏分屏取景」。** 可切换对比游戏里按房间中心朝北的画面与编辑器自由构图。游戏继续使用原生房间追踪。

## English

- **Larger level bounds.** Blank levels calculate bounds from occupied terrain cells. The per-level limit is now 3 million logic cells, and errors identify the level and its dimensions. A 2.976-million-cell level was tested in the native game with movement and room transitions.
- **Local extraction for large community projects.** If the server cannot extract a level, the desktop app verifies the full download and extracts that level with its dependencies. A project that cannot be imported can still be saved as its original share package.
- **Community level thumbnails.** New projects publish up to 12 initial level thumbnails. The desktop app generates and caches missing images for visible levels in older projects. Authors can upload missing images by expanding a group, making them available on the web.
- **In-game room framing preview.** Switch between the game's north-facing room view and free editor framing. The game retains native room tracking.

---

# v0.14.13 · 逻辑标记与友善龙预览修复

## 中文

- **逻辑标记可在画布上直接操作。** 宝石碗、蜥蜴路径点、地图区域图钉、区域文字位置、探索迷雾及揭雾点使用分辨清晰的图标。工具栏可统一显示或隐藏逻辑标记，默认显示。
- **选取和移动逻辑标记。** 重叠时优先选取离鼠标最近的标记图标。横向拖动保持原来的高度，属性面板仍可精确调整坐标。区域文字位置按原版区域关联识别，镜头锚点仍由镜头工具管理。
- **修复友善龙和幼龙的编辑器预览。** 素材缩略图、放置预览和落地模型采用各自的原版待机姿态。编辑器读取原版鳞片与头部贴图，以及翅膀和眼睛的基础颜色。

## English

- **Selectable logic markers.** Gem bowls, lizard waypoints, map area pins, map label anchors, fog-of-war markers and reveal markers have distinct viewport icons. Use the toolbar to show or hide logic markers. They are visible by default.
- **Move markers directly.** When icons overlap, clicks prioritize the nearest marker icon. Horizontal dragging preserves height, and the inspector provides precise coordinate editing. Map label anchors follow native area references, and camera anchors retain their camera tools.
- **Fixed friendly dragon and hatchling previews.** Thumbnails, placement ghosts and placed models use each creature's native idle pose. The editor reads the original scale and head textures, plus base colors for the wings and eyes.

---

# v0.14.12 · 装饰模式与素材库提速

## 中文

- **装饰模式。** 从画布的「装饰显示」旁开启。可选择、移动、放置和删除装饰，锁定角色、机关、水域及逻辑地形。摆放时仍可吸附地形，退出后恢复原显示与锁定设置。
- **游戏内白模。** 关卡设置可选择显示或隐藏地板和墙壁白模，保留行走与阻挡。空白关默认显示，原版模板沿用场景设置。
- **装饰素材更容易查找。** 按植物、建筑、地貌和其他用途分类，支持按模型名、材质及来源搜索。「常用素材」跨工程保存。变体按需展开，数量在鼠标悬停或键盘聚焦时显示。已缓存的缩略图直接读取，新缩略图优先生成可见项。
- **新增水格子。** 单击铺一格，拖框铺一片，可一步撤销。已有湿格保留水流方向，新铺水格默认静水。
- **工程预览。** 工程卡片保留自定义封面，大地图 3D 预览读取真实大地图，各小关单独显示对应场景。预览按湿格绘制水面，保留孔洞与地形遮挡，并用箭头标示流向。
- **宝石计数器。** 可在关卡设置中独立开关。空白关默认关闭，原版模板沿用自身设置。
- **社区建议。** 支持回复建议或已有回复、展开楼中楼及分页。用户可以删除自己的建议和回复，管理员可处理任意建议和回复。删除单条回复保留后续跟帖，已有官方回复保留标记。

## English

- **Decoration Mode.** Open it next to the decoration visibility controls. Select, move, place and delete decorations while gameplay objects and terrain stay locked. Placement still snaps to terrain. Exiting restores the previous visibility and locks.
- **In-game blockout.** Choose whether to display blockout floors and walls in Level Settings while preserving collision. Blank levels show blockout by default, and original templates keep their source settings.
- **Decoration library.** Browse categories and search by model, material or source. Pinned assets are shared across projects. Variants load on demand, and counts appear on hover or keyboard focus. Cached thumbnails are reused, and visible cards get thumbnail priority.
- **Water tiles.** Place a single tile or drag to fill an area with one undo step. Existing currents are preserved and newly placed water is still.
- **Project previews.** Project cards retain custom covers. The 3D world preview reads the actual world map, and each level previews its own scene. Water previews preserve gaps and terrain occlusion and show current direction with arrows.
- **Gem counter.** Toggle it separately in Level Settings. It is off by default in blank levels and inherits original template settings.
- **Community suggestions.** Reply to suggestions or to other replies. Expand and paginate threads. Authors can remove their own posts and replies, and administrators can moderate them. Replies to removed comments and official reply labels are preserved.

---

# v0.14.11 · 关卡光照与 AI v3 房间机制

## 中文

- **关卡光照。** 关卡设置可编辑太阳光与点光源。用滑条调整太阳光方位角和俯角，箭头随拖动更新。开启光照预览后，点击金色标记选中点光源，可拖动、删除和撤销，也可精确输入 XYZ。
- **点光源亮度。** 亮度上限提高到原版关卡已使用的 8 亿。提高亮度时，画布预览会继续响应。属性面板说明流明、勒克斯和距离衰减，最终亮度以游戏试玩为准。
- **素材分类。** 玩法草丛位于「方块」，可搭配德鲁伊和树根栅栏。林地草、水草、花草及其他装饰植物统一放到「装饰」，保留同类外观分组与搜索。
- **AI v3 支持分屏、楼层和循环。** 导入与导出可描述分屏网格、楼层分界、地图循环和逻辑边界，便于保留房间与宝石供能关系。支持保留关卡时序参数。
- **AI v3 的机关和出口转换。** 支持玩法树木与绑定的树根栅栏、关内存档点、船形出口以及飞石翻转目标。完善栅栏位置、物件坐标、门闸高度和出口转换，并精简重复的转换提示。

## English

- **Level lighting.** Edit sunlight and point lights from Level Settings. Sunlight bearing and elevation sliders update the arrow as you drag. Select point lights by their gold markers in lighting preview, then move, delete, undo, or enter precise XYZ coordinates.
- **Point-light brightness.** The input limit now matches the largest authored native value, 800 million. Higher values continue to affect the viewport preview. The inspector explains lumens, lux, and distance falloff. Use in-game playtesting to judge the final appearance.
- **Asset categories.** Gameplay Grass appears under Blocks and can be paired with druids and root fences. Decorative foliage appears under Decorations, with searchable asset families and variants.
- **AI v3 split screens, floors, and wrapping.** Imports and exports can describe room grids, floor boundaries, wrapping, and level bounds so room-based gem power can be preserved. Level timing settings can also be carried over.
- **AI v3 objects and exits.** Support gameplay trees and their root fences, checkpoints, boat-shaped exits, and the skipping-stone flip target flag. Refine fence placement, coordinates, gate height, and exit conversion while reducing repetitive report entries.

---

# v0.14.10 · AI 关卡机关与整组导出

## 中文

- **AI v3 新增机关。** 支持飞石与可镜像飞石，可选三档速度。电梯会自动建立升降平台和上下端，可设置起始端及每格运行时间。小型传送器和快速旅行传送器可指向落点或互连。生成器按物件 ID 绑定，一台激活器可关联 1–16 个生成器。支持怪物门闸及沿 Z 轴向上、向下发射的光束。
- **整组关卡默认导出为一份 v3 JSON。** 可用「AI 导入」一次收录，超过 20 关也在同一份文件里。转换会检查原生机关引用。无法表达的结构和跳过的关卡会写入转换报告。
- **新增关卡资料阅读指南。** 「关卡资料 JSON（供 AI 阅读）」保留原生字段，现附逐关索引和阅读说明。指南说明坐标、水流、机关引用及如何改写为 v3。
- **改进提示词和导入。** 双语完整规范和示例包含新增机关，说明立体地形、支撑和方向规则。修复斜向光束复选框的尺寸和对齐。JSON 文件或粘贴导入发现原生构建错误时，会指出失败关卡。
- **修复地板和墙壁的中键取样。** 连续铺设沿用取样面的颜色和材质，白模也可取样，素材卡的默认配置继续保留。

## English

- **New AI v3 mechanisms.** Add regular and mirrorable skipping stones with three speed settings, elevators with linked landings and configurable travel time, small and fast-travel teleporters, spawners and activators, monster gates, and vertical beam emitters. One activator can link up to 16 spawners.
- **Export an entire level group as one v3 JSON file.** Reopen that file with AI Import, including groups larger than 20 levels. The conversion checks native links and lists unsupported features and skipped levels in its report.
- **New guide for AI level reference exports.** Reference JSON includes a level index and reading instructions for native coordinates, water currents, object links, and adaptation to v3.
- **Improved prompts and import feedback.** The bilingual format reference and examples cover the new mechanisms and clarify 3D layout rules. The diagonal-beam checkbox aligns with its label. File and paste imports identify levels that fail native construction.
- **Fixed middle-click terrain sampling.** Floor and wall placement uses the sampled face color and material, including untextured surfaces, while retaining the saved asset settings.

---

# v0.14.9 · 地形材质与渲染修复

## 中文

- **地板和墙壁可以选材质。** 在素材卡片的「放置参数」里分别选择纯色、石砖、花纹地砖、鹅卵石、砖墙、木板或铁板。默认保持纯色，地板与墙壁分别记住放置选项。
- **新增「刷材质」。** 从画布工具栏启动，单击或拖框涂刷编辑器生成的地形面。选「纯色（无纹理）」可移除材质并保留原来的刷色。保存和区域复制会保留材质，旋转区域时材质随所在面旋转。
- **修复地形格缝和缺面。** 游戏导出取消额外缩小的覆盖面，纯色地形仍显示原生格线。删除相邻体素时补齐重新露出的地形盖面。编辑器预览保留自己的格线，并根据本地模型覆盖显示基础地形，减少混合原版地形与新建地形时出现的缺面。

## English

- **Floor and wall materials.** Choose solid color, stone tile, patterned tile, cobblestone, brick, wood planks, or iron plate in Placement Parameters. Solid color is the default, and floor and wall selections are remembered independently.
- **Paint Material.** Click or drag a rectangle to paint terrain created in the editor. Choose Solid color (no texture) to remove the texture while retaining the existing color. Materials persist when saving and copying regions, and rotate with the surfaces they are applied to.
- **Terrain seams and missing faces.** Game export drops the extra inset on generated surface overlays while retaining the native grid on plain terrain. Removing adjacent voxels restores exposed caps. The editor keeps its own grid and uses local native model coverage to reduce missing surfaces in mixed scenes.

---

# v0.14.8 · 工程地形编辑与试玩性能优化

## 中文

- **工程内小关编辑。** 优化框选铺地、框选删除后连续放置或删除单格地板、墙壁的响应。当前关卡的预览优先处理，后台诊断分批检查，只重新计算内容有变化的关卡，同时继续检查工程结构、入口关联及可达性。
- **原版地形与大地图。** 批量擦除碎片化地形时先按范围筛选相关地块。复用未变化的地形分块和物件显示数据，减少切换原版地图视野、移动物件和移动鼠标时的重复计算。
- **连续编辑与自动恢复。** 自动检查和连续视野变化只保留最新的待处理请求。减少追加编辑日志的重复校验，以及发送自动恢复数据时的重复复制。显式校验、存档、导出和试玩继续使用原有完整检查。
- **隔离试玩启动。** 加快原版关卡包的完整哈希校验和条目查找。复用同一试玩副本，优化前后各实际启动三次，检测到游戏窗口的中位用时从 **5.40 秒降至 5.22 秒**。这是复用副本的启动对照，时间截止到检测到窗口。
- **工程内编辑对照。** 在 100 关测试工程中，框放、框删 32×32 地形后，后台校验期间的单格预览 Worker 往返 P95 从 **74.4 ms 降至 5.6 ms**。该结果来自独立 Worker 测量，不包含画布绘制；不同电脑和关卡的体验会有差异。

## English

- **Editing levels inside projects.** Placing or deleting individual floor and wall tiles is more responsive after drawing and erasing a large area. The preview worker prioritizes the active level and processes background diagnostics in batches, reusing diagnostics for unchanged levels while still checking project structure, entrances, and reachability.
- **Native terrain and overworld views.** Bulk erasing filters fragmented terrain by edit bounds. The editor reuses unchanged terrain chunks and object display data, reducing repeated work when navigating native maps, moving objects, or hovering over the viewport.
- **Rapid edits and recovery saves.** Background checks and viewport updates keep the newest pending request. Incremental previews avoid repeated validation, and recovery records avoid an extra renderer-side copy. Explicit validation, saving, exporting, and playtesting retain their full checks.
- **Isolated playtest startup.** Full package hashing and entry lookup are faster. Across three launches per version using the same existing playtest copy, median time to detect the game window decreased from **5.40 s to 5.22 s**.
- **Project editing benchmark.** In a 100-level project, following bulk placement and deletion of 32×32 terrain, the single-tile preview worker round-trip P95 fell from **74.4 ms to 5.6 ms** while background validation was running. This measures the worker round trip. Viewport drawing and hardware differences affect perceived latency.

---

# v0.14.7 · 社区建议与试玩恢复

## 中文

- **社区建议**。首页左侧新增「社区建议」，内含编辑器体验优化征集。登录后可按建议类型、使用场景、当前痛点和期望改进提交，访客可直接查看，管理员可公开回复。桌面与网页版共用建议列表。
- **版本更新**。首页左下方提供单一「版本更新」入口，可查阅 GitHub 历史发布说明和预览版。内置离线记录，联网时可刷新。
- **社区首开与排序**。首次打开直接显示新版社区。关卡社区和「我的发布」分别记住最近一次选择的排序。
- **地板和墙壁刷色**。修复进入游戏后刷色不显示。试玩格缝收细，降低高对比配色时格线的突兀感。
- **试玩异常恢复**。系统崩溃造成已登记的试玩包目录被写成零时，归档损坏文件并从校验过的备份恢复。修复试玩设置会话文件损坏时出现的 JSON 报错，继续隔离试玩进度与正式存档。

## English

- **Community feedback.** Open Community Feedback in the home sidebar to read the editor improvement invitation and submit structured suggestions. Visitors can read suggestions and official replies. The desktop app and website share the same board.
- **Release history.** A single Release Notes button at the bottom of the home sidebar shows the full GitHub release history, including pre-releases. Read the bundled history offline or refresh it online.
- **Community startup and sorting.** The current community interface opens immediately. Community and My Publications remember their sort choices separately.
- **Terrain paint.** Floor and wall colors appear in the game. Thinner seams make the grid less prominent with high-contrast colors.
- **Playtest recovery.** If a system crash zeroes out the directory in a registered playtest package, the editor archives the damaged file and restores the package from a verified backup. It also recovers from corrupted playtest settings session files while keeping playtest progress separate from the original saves.

---

# v0.14.3 · 多物件编辑性能与 AI 素材扩展

## 中文

- **重点优化密集场景的放置、删除和移动。** 连续编辑时，界面只发送新操作，预览后台从上一次的编辑结果继续。大关卡里积累了很多操作时，也能减少来回传输和重复重放。切换关卡、撤回历史或缓存失效时，会重新同步完整关卡。
- **减少画布重复刷新。** 未变化的物件沿用已有的模型和显示状态。仅编辑物件时复用地形、配色和包围盒，并减少相机引用和地形边界的重复计算。
- **扩充 AI 导入素材。** 支持职业与装备衣柜、普通和可镜像小推车，以及短杖、项环和三棱镜。宝石插槽可单独放置，也可和宝石共格，让宝石开场就位。衣柜、推车可设朝向。中英文提示词、JSON 示例和导入预览均已更新。
- **放开 AI 地图原有的 4–64 格边长限制。** 大地形和水流按批写入，预览自动缩放。物件用 `at` 的第三项设置高度，误填 `height` 时会提示正确写法。

## English

- **Faster placement, deletion, and movement in dense scenes.** The editor sends newly committed operations and the preview worker continues from its previous state. This reduces data transfer and repeated replay on levels with long edit histories. Scene changes, rewritten history, and cache misses trigger a full sync.
- **Less viewport work per edit.** Unchanged objects keep their loaded models and display state. Object-only edits reuse terrain, color data, and bounding boxes. Camera references and terrain bounds are recalculated less often.
- **More AI-import objects.** Add class and gear wardrobes, standard and mirrorable carts, the Displacer Rod, the Torc, and the Prism. Gem sockets can start empty or share their position with a gem. Wardrobes and carts accept a facing direction. Both languages now include updated prompts, JSON examples, and import previews.
- **Larger AI maps.** Removed the previous 4–64-cell side limit. Terrain and water currents are written in batches, and the preview scales to fit. If you enter `height`, the validator explains how to set object elevation with the third element of `at`.

---

# v0.14.2 · 首页菜单与关卡库分组

## 中文

- **首页界面**。社区和「我的发布」改用紧凑工具栏。排序、浏览布局、搜索范围和筛选使用配合深色与米白主题的菜单，支持方向键、Enter 和 Esc。作品标签用轻量的 # 标签显示。
- **关卡库分组**。「我的关卡」和「已下载」可各自创建、重命名和排序分组，也可单独或批量移动关卡。移除分组后，组内关卡回到「未分组」。
- **社区分页**。使用左右箭头换页，也可直接输入页码后按 Enter 跳转。
- **试玩启动修复**。游戏卡死后残留的无线程进程记录不会继续阻止试玩。正在运行的原版和试玩程序仍会受到写入保护。

## English

- **Home controls.** The community and creator pages use a compact toolbar. Sort, layout, search scope, and filter menus follow the dark and warm light themes and support arrow keys, Enter, and Escape. Work tags now appear as lightweight hashtags.
- **Level Library groups.** Create, rename, and reorder groups independently under My Levels and Downloads. Move levels individually or in bulk. Removing a group returns its levels to Ungrouped.
- **Community pagination.** Use the arrows or type a page number and press Enter.
- **Playtest startup fix.** A terminated game process with no remaining threads no longer blocks a new playtest. Running Steam games and playtests still prevent writes to the test copy.

---

# v0.14.1 · 立体 AI 关卡与方块配色

## 中文

- **方块与晶体染色**。选中物件后在属性里用调色板或 RGB 0–255 调整，也可以多选统一配色。颜色写入原生材质字段。AI 立体关卡里的 `rock` 和 `crystal` 可用 `color: "#RRGGBB"`。
- **立体 AI 格式**。可在任意高度摆放和叠放地形、水域、水流、荷叶与机关。门闸支持六向开合，开关和发射器支持 50% 尺寸与四分格位置。竖直栅栏按格边放置，水平栅栏按格心和表面高度放置。石块使用一格高的原版外观。零出口草稿可先导入编辑。
- **批量导入与关卡资料**。AI ZIP 可按文件夹分组导入工程。选择 JSON、粘贴文本和 ZIP 中的 JSON 均移除原先的 512 物件和 256 KiB 限制。关卡库可多选删除。工程可直接导出选中分组的关卡资料供 AI 阅读。
- **编辑与试玩修复**。方向键、拖动和移动柄保留物件原有的小数坐标。修复同一关内单人和多控组无法轮换，以及长工程标题导致的单关试玩失败。AI 水域沿用素材库的原版水材质，编辑器水面取消细波纹。
- **界面与性能**。优化多物件场景的模型批处理、地形更新与缩略图生成。完善米白主题的首页分组和编辑工作台配色，成功提示短暂显示。

## English

- **Block and crystal colors.** Select one or more blocks or crystals and use the color picker or RGB 0–255 fields in the inspector. The editor writes the native tint fields. AI-designed 3D levels accept `color: "#RRGGBB"` for rocks and crystals.
- **3D AI level format.** Place and stack terrain, water, currents, lily pads, and mechanisms at different heights. Gates open in six directions. Switches and beam emitters support half scale and quarter-cell positions. Vertical fences use cell edges. Horizontal grates sit at the center of a cell at the specified height. Standard rocks use the one-cell model. Levels without an exit can be imported as drafts.
- **Batch import and level data export.** Import ZIP files into projects, grouped by folder. JSON file, pasted text, and ZIP entries accept more than 512 objects and 256 KiB. The local library supports multi-select deletion. Export a whole project level group as JSON for AI analysis.
- **Editing and playtest fixes.** Keyboard movement, direct dragging, and the move gizmo preserve fractional positions. Fixed switching between independent characters and control groups and single-level playtest failures with long project names. AI water uses the native library material. The editor shows a flat water surface.
- **Interface and performance.** Improved model batching, terrain updates, and thumbnail generation. Refined the warm light theme for project groups and the workspace. Success messages now clear automatically.

---

# v0.14.0 · 关卡社区新版

## 中文

- **社区首页与检索**。桌面和网页共用正式作品目录。可按单关、工程、难度和机关标签筛选，也可按本周热门、点赞、发布时间或更新时间排序。网格会显示命中的小关，作品详情可切换匹配关卡和完整目录。从详情返回时保留搜索、筛选和收藏范围。
- **作品详情与发布管理**。详情提供点赞、收藏、订阅、评论、版本记录、提示和解法。剧透内容默认折叠。作者可以编辑作品介绍、保存发布草稿或从本机关联源更新作品。桌面卡片保留下载、3D 预览和临时试玩入口。
- **账号与通知**。新账号可使用用户名注册，桌面用系统加密保存设备凭据，跨设备通过配对码登录。旧作者可用已有会话或旧凭据认领。私信、通知和收藏集中在账号菜单。
- **旧客户端兼容**。正式社区沿用原有账号、作品和历史版本。旧版编辑器的目录、作品详情和下载接口继续提供服务，新增互动和设备配对入口在新版编辑器及网页版提供。

## English

- **Community discovery and search.** The desktop editor and website share the live catalog. Filter levels and projects by difficulty or mechanism and sort by weekly activity, likes, publication date, or update date. Grid cards show matching levels, and the work page can switch between the matches and the full level list. Returning from a work preserves your search, filters, and bookmarks view.
- **Work details and publishing.** Like, bookmark, follow updates, and comment on works. Version notes, hints, and solutions are available on the work page. Spoilers stay collapsed until opened. Authors can save publication drafts, edit details, and update a release from its linked local source. Desktop cards provide download, 3D preview, and temporary playtest actions.
- **Accounts and notifications.** New accounts start with a username. Desktop device credentials use system encryption, and a pairing code links new devices. Existing authors can claim their accounts with a signed-in session or legacy credentials. Messages, notifications, and bookmarks are in the account menu.
- **Older client compatibility.** The live community uses the existing accounts, works, and version history. Older editors can still use the catalog, work details, and download endpoints. New interactions and device pairing are available in the new editor and on the website.

## Windows 下载与校验 / Downloads and verification

提供 Windows x64 安装版、免安装 ZIP 和 SHA-256 校验值。已验证正式社区迁移、旧版接口与小关下载。发布流程核对分发包与 GitHub 上公布的校验值。

Includes the Windows x64 installer, portable ZIP, and SHA-256 checksums. The live community migration, legacy endpoints, and standalone downloads were verified. The release process checks the packages against GitHub's reported digests.

---

# v0.13.3 · 双层 AI 关卡与画布工具

## 中文

- **双层 AI 关卡**。新版提示词和示例分别用 `grid` 和 `lowerGrid` 定义地形，可保留下沉区域和贯通的洞。导入预览可切换合成画面和下层视图。旧版 AI JSON 继续按原规则导入。
- **地面和墙壁涂色**。可分别设置上层地面、下层地面和墙壁的默认色，也能给指定位置单独涂色。导入预览与原生关卡使用同一份配色。
- **AI 机关扩展**。栅栏设置在格边，占用公共边时会检查重复。普通镜、魔法镜和可镜像镜支持额外旋转 45°，并可选原版已有的反射方式。提示词库新增 45° 斜向光束选项。
- **画布操作**。拖放地面或墙壁时显示长、宽、厚度和影响格数。量尺可测两个格点的直线距离及 XYZ 差值。量尺和 45°／90° 快转在简洁工具栏常驻。发射器属性提供四个斜向发射方向，45° 多选快转让物件各自原地旋转。
- **C 原地复制**。保留坐标、朝向、机关频道和相关参数，副本使用新 ID，可一步撤销。Ctrl+D 仍会偏移一格。

## English

- **Two-layer AI levels.** The new prompts and examples use `grid` and `lowerGrid` to define terrain, including sunken areas and open holes. Switch between a combined preview and a lower-layer view. Older AI JSON imports retain their original terrain rules.
- **Floor and wall colors.** Set default colors for upper floors, lower floors, and walls, with overrides for individual cells. The import preview and native level use the same color settings.
- **More AI mechanisms.** Fences occupy cell edges, with checks for duplicate shared edges. Plain, magic, and mirrorable mirrors support an extra 45° turn and their native reflection modes. The prompt library also has an option for 45° diagonal beams.
- **Canvas tools.** Dragging floors or walls shows the dimensions and affected cell count. The ruler displays the distance and XYZ offsets between cells. The ruler and 45°/90° step switch remain visible in compact mode. Beam emitters offer four diagonal directions. In 45° mode, selected objects rotate around their own centers.
- **Duplicate in place with C.** Copies keep their coordinates, orientation, channels, and other settings, get new IDs, and can be undone in one step. Ctrl+D still offsets copies by one cell.

## Windows 下载与校验 / Downloads and verification

Windows x64 安装版、免安装 ZIP 和 SHA-256 校验值均随本版提供。开发期间已完成针对性的界面、AI 导入和原生记录验证。本次发布校验打包产物。

Includes the Windows x64 installer, portable ZIP, and SHA-256 checksums. Targeted UI, AI import, and native record checks were completed during development. This release run verifies the packaged artifacts.

---

# v0.13.2 · 多物件性能与游戏内解法回放

## 中文

- **多物件场景提速**。重复模型的实心部分、多选描边和机关连线合批绘制。透明表面沿用原来的绘制顺序。优先响应画布操作，素材缩略图等画布空闲时再绘制。
- **点选、放置和拖动更快**。预览后台复用未变动的关卡物件与编辑记录，放置和移动只向画布提交差量。在 612 件可见物件的压力测试中，每帧绘制调用由 1,384 次降到 783 次，拖动反馈 P95 约 18 毫秒。在 1,332 件的测试中，绘制调用由 3,064 次降到 1,749 次，拖动 P95 约 47 毫秒。高密度场景操作时会临时降低画布分辨率，停下后恢复。
- **本机录制的解法可在原版游戏内观看**。兼容 Steam Build 26825502。回放使用游戏的原生历史记录，逐步还原角色、移动方块、压力板和门闸状态。Z／X 和手柄 LB／RB 或十字键左右支持长按步进，也可拖动底部进度条跳转。社区解法和仅带预览数据的旧解法继续使用编辑器的 3D 回放。
- **社区列表先显示缓存**。首页提前读取本机的工程和单关目录。发布、改名、补传图片后，旧列表可继续浏览，新数据到达后替换。线上社区已同步相机校验，修复包含「匹配主镜头曝光」历史的工程无法发布的问题。

## English

- **Faster editing in dense scenes.** The viewport batches the opaque parts of repeated models, selection outlines, and mechanism links. Transparent surfaces keep their original draw order. The viewport gets priority while thumbnails wait for idle time.
- **More responsive selection, placement, and dragging.** Preview updates reuse unchanged objects and edit history. A test with 612 visible objects cut per-frame draw calls from 1,384 to 783, with drag feedback at about 18 ms P95. With 1,332 visible objects, draw calls fell from 3,064 to 1,749, with drag feedback at about 47 ms P95. The viewport temporarily lowers render resolution during motion in dense scenes and restores it when motion stops.
- **Watch local recordings in the original game.** Supported on Steam Build 26825502. Native playback restores character moves, blocks, pressure switches, and gates step by step. Hold Z/X, LB/RB, or the left/right D-pad directions to step repeatedly, or drag the timeline to seek. Community solutions and older preview-only solutions remain viewable in the editor's 3D player.
- **Community lists open from the local cache.** Project and single-level catalogs load locally while the editor home is open. After publishing, renaming, or adding images, the list stays visible until refreshed data arrives. The live community validator now accepts projects with camera exposure-matching edits.

## Windows 下载与校验 / Downloads and verification

提供 Windows x64 安装版、免安装 ZIP 和 SHA-256 校验值。本次快速发布校验打包产物。开发期间已完成针对性的性能、预览和原版回放验证。

Includes the Windows x64 installer, portable ZIP, and SHA-256 checksums. This quick release verifies packaged files. Targeted performance, preview, and native playback checks were completed during development.

---

# v0.13.1 · 单关解法录制与社区快速更新

## 中文

- **录制单关解法**：在小关或关卡库的「⋯」菜单选择「录制解法」。通关后自动保存，并正常退出本次独立试玩。录制保留最终通关路线的逐步记录，能标出每一步由哪个角色操作。被撤销且未重做的步骤不会出现在回放里。
- **观看与分享**：发布单关时附带当前关卡版本的解法。社区的列表、缩略图和详情都提供等大的「观看解法」图标。观看使用编辑器的只读 3D 窗口，可用 Z／X、滑块或手柄步进。原版录制目前验证到 Steam Build 26825502。遇到暂时无法读取的记录，会保留最近一次的原始记录和已有解法。
- **快速更新作品**：「我的发布」的列表和详情新增「更新作品」。从本机原关卡或工程的已保存版本准备更新，沿用作品链接，并带入作品名、简介和标签。旧作品可以按内部标识关联。遇到多个副本时，确认一次来源即可。
- **修复 AI 导入单关保存**：从「关卡库 → 我的关卡」打开 AI 导入的单关，Ctrl+S 直接保存回原条目。已有导入无需重做。下载的社区作品仍以独立副本编辑。
- **关卡库缩略图与菜单**：增加本地关卡库缩略图布局，修复工程分组中缩略图的「⋯」菜单被面板裁切的问题。
- **AI 提示词**：批量提示词默认生成 3 关，可指定 1–20 关，并在重新打开提示词库时保留选择。

## English

- **Record single-level solutions** from a level’s ⋯ menu. Clearing the level saves the committed sequence of steps and exits the isolated playtest. The replay identifies the active character and omits moves left undone.
- **Watch and share solutions** through direct, consistently sized icons in community lists, galleries, and details. Published levels include the solution for the current design. The editor’s read-only 3D viewer supports Z/X, a slider, and controller stepping. Recording has been verified with Steam Build 26825502. If decoding fails, the editor keeps the most recent raw recording and the existing solution.
- **Update your publications** from My Publications. The editor prepares an update from the saved local source, keeps the work’s link, and fills in the existing title, description, and tags. Older publications are matched by internal ID where possible. If multiple copies match, choose the source once.
- **Save AI imports in place**. Ctrl+S writes back to the original entry opened from Level Library → My Levels. Existing imports continue to work, and community downloads open as editable copies.
- **Browse the Level Library as a gallery**. Thumbnail action menus in project groups also stay clickable past the group's edge.
- **AI prompts** default to three levels per batch and remember the selected count from 1 to 20.

## Windows 下载与校验 / Downloads and verification

提供 Windows x64 安装版、免安装 ZIP 和 SHA-256 校验值。此版本只执行打包和发布文件校验，按发布要求跳过回归测试。

Includes the Windows x64 installer, portable ZIP, and SHA-256 checksums. This release run covers packaging and artifact verification. Regression tests were skipped.

---

# v0.13.0 · AI 关卡导入与批量生成

## 中文

- 「我的工程」和「关卡库」的「导入」菜单新增 **AI 导入**。直接粘贴 JSON 或选择文件，确认俯视预览后保存到「关卡库 → 我的关卡」，可独立编辑、试玩、导入现有工程或发布到社区。
- 单份 JSON 支持 **1–20 关**。导入前可逐关预览，格式问题定位到对应关卡和字段。所有关卡通过校验后再入库，重复导入同一设计会复用已有条目。
- 内置指南和导入窗口提供中英文提示词库，含完整规范、基础推块、角色多控、光束与镜面四个模板，可选择生成关卡数并复制 JSON 示例。
- 简化格式面向单屏平面谜题。编辑器自动生成地面、外圈和镜头，并把角色职业、同步控制组、机关频道、宝石供电、光束、镜子和怪物转换为原生记录。
- 支持门闸与出口、方块、压力板共格，并扩展压力板、宝石槽和出口的叠放组合。门闸可用 `"inverted": true` 启用反向响应，此时还可与哥布林、龙或光束发射器共格。俯视预览分别标出叠放物件和反向门闸。
- 社区发布继续使用普通单关分享包。已用 v0.11.0、v0.12.0 和 v0.12.7 的导入器构建同一份包含叠放和反向门闸的分享包，生成的原生关卡数据与 v0.13.0 一致。

## English

- **AI Import** is available under **Import** in My Projects and the Level Library. Paste JSON or choose a file, review the top-down preview, and save to **Level Library → My Levels**. Imported levels can be edited, playtested, added to projects, or published individually.
- Import **1–20 levels** per document. Preview levels individually and locate validation errors by level and field. The entire batch is validated before saving, and importing the same design again reuses its library entry.
- The built-in guide and import dialog provide four prompt templates and JSON examples in Chinese and English. Select a level count for the format reference, block pushing, character groups, or beam-and-mirror puzzles.
- The format is designed for flat, single-screen puzzles. The editor adds the ground, outer walls, and camera and converts roles, control groups, channels, gem power, emitters, mirrors, and enemies to native records.
- Gates can share cells with exits, blocks, and pressure switches. More combinations are available for switches, gem slots, and exits. Set `"inverted": true` for an inverted gate, which can also share a cell with a goblin, dragon, or beam emitter. The preview shows stacked objects and marks inverted gates.
- Published levels use the existing single-level share format. A test share containing stacked objects and an inverted gate built byte-identical native level data with v0.11.0, v0.12.0, v0.12.7, and v0.13.0.

## Windows 下载与验证 / Downloads and verification

- 提供 Windows x64 安装版、免安装 ZIP 和 SHA-256 校验值。编辑和试玩需要本机安装 Steam 版《沉星之序》。
- 类型检查、10 项 AI 导入及本地化测试、原生构建、俯视预览界面检查和旧版分享包兼容性通过。游戏内机关行为待实测。
- Includes the Windows x64 installer, portable ZIP, and SHA-256 checksums. Editing and playtesting require a local Steam installation.
- Type checking, 10 targeted AI import and localization tests, the native build, the desktop preview check, and older share-reader compatibility passed. In-game mechanism behavior still needs manual testing.

# v0.12.7 · 自选色门闸与开关

## 中文

### 门闸与压力开关

- 「机关」素材库新增独立的「自选颜色门闸」和「自选颜色压力开关」。门闸提供 1 格朝下、1 格朝上、1.5 格朝下、水平横向四款，压力开关提供四种原版样式。
- 门闸与压力开关支持调色板及 **RGB 0–255** 数值。选中已经放置的门闸改色时，门框和活动门体同步更新，频道、开合方向与响应设置保留。
- 修复自选色压力开关在游戏里变成平面色块的问题。开关继续使用带贴图与凹凸细节的原版材质，早期使用平面材质的自选色放置记录在构建时兼容处理。
- 普通门闸的素材预设统一为默认关闭，踩下同频道压力开关时打开。明确设置的「反向响应」和「未连接时初始打开」继续生效。放置门闸时可自动分配空闲频道，按 Tab 在同频道、同颜色的配对件间切换。
- 修复复制粘贴单个普通门闸或压力开关后，Tab 误切换侧栏的问题。在粘贴预览中可切换配对件，普通复制保留原频道和颜色。

### 镜头与英文界面

- 规则分屏中的视角卷轴可以关联额外固定视角。构建使用空闲的原生总览槽，保留已设置的总览。两个槽都已占用时，可另放卷轴。
- 补齐镜头名称、用途与操作、原版关卡区域和分区，以及工程内新建小关默认名称的英文显示。原版区域的名称从游戏英文文本读取，并可按中英文搜索。

## English

- Added separate **Custom Color Gates** and **Custom Color Pressure Switches** families. Gates have four forms: one unit down, one unit up, 1.5 units down, and horizontal. Switches have four original styles.
- Use the color picker or RGB values from 0 to 255. Editing a placed gate updates the frame and moving barrier together while keeping its channel, direction, and response settings.
- Restored the original textured material for custom pressure switches. Builds also handle custom switches placed with the older flat material.
- New ordinary gate presets are closed by default and open when a matching pressure switch is pressed. Explicit inverted responses and unconnected-open settings are respected. Auto-assigned channels and matching colors carry between paired pieces. Tab now switches paired pieces in the paste preview after copying an individual gate or pressure switch.
- Scrolls in regular split-screen can unlock an additional fixed view through a free native overview slot. Completed English labels for cameras, original regions, and default names of levels created inside projects.

## Windows 下载与验证 / Downloads and verification

- 提供 Windows x64 安装版、免安装 ZIP 和 SHA-256 校验文件。程序未签名。编辑与试玩需要本机安装 Steam 版《沉星之序》。
- 发布流程校验安装包、ZIP 和附件哈希，本次未运行回归测试。
- Includes the unsigned Windows x64 installer, portable ZIP, and SHA-256 checksums. Editing and playtesting require a local Steam installation. Release files were verified. Regression tests were skipped for this release.

# v0.12.6 · 镜头、素材与工程修复

## 中文

### 镜头与试玩

- 修复正常单屏中拾取总览卷轴后立即切换、无法返回的问题。单屏拾取只解锁视角，按游戏默认键 Tab 进入总览，再按 Tab 返回玩法镜头。规则分屏沿用原生总览关联。已有工程直接重新试玩或导出即可。
- 单屏每张卷轴使用一个有效的视角关联，按「额外视角 → 地图总览 → 第二地图总览」取用。规则分屏可分别设置两个总览槽。
- 修复跨模板总览继承了过亮曝光参数的问题。总览使用对应玩法镜头的曝光，保留独立构图，并可在镜头栏手动匹配主镜头曝光。已对「染色测试」构建结果核对曝光字段。

### 素材、放置与属性

- 重整光束发射器。水平和竖直各有九种实有颜色，加入红色（编号 0）。属性可直接改颜色和六向朝向，外观同步更新；竖直放置的 R 旋转按原生方向循环。修复部分发射器编辑器透镜配色和重复卡片。
- 修复两种盗贼职业衣柜的放置字段，让衣柜切换到正确职业。
- 放置普通物件时可吸附到墙壁外侧的同高格。常用整数项及坐标左侧增加步进按钮，位置变化即时反映在画布上。
- 恢复荷叶启动延迟。升降平台速度可在单个平台的属性里调整。
- 补齐光束颜色、原生职业预设、门闸外观、地形及首页类型等英文标签。

### 工程、关卡库与社区

- 工程和独立单关默认分别保存在工作区的 `projects` 和 `levels`。原有文件留在保存位置，并按格式归入对应列表。关卡库可打开已有独立单关文件、定位其文件夹并将其导入工程。
- 修复 Ctrl+S 后顶部仍显示旧名字、导入单关丢失名称，以及发布时沿用改名前标题的问题。已有文件继续保存到原路径。
- 工程关卡和社区列表支持缩略图网格，提供小、中、大尺寸及列表视图。网格可从更多菜单访问操作，标签横向显示。
- 修复在桌面社区弹窗中框选文字、鼠标移出窗口内容后松开时误关弹窗的问题。

## English

- Fixed overview scrolls in single-screen levels. Picking up the scroll unlocks the view. Press Tab to open it and again to return to gameplay. Regular split-screen retains its native overview links. Rebuild or playtest an existing project to apply the fix.
- Fixed overview exposure inherited from other templates and added **Match Main Camera Exposure**. Camera framing is preserved.
- Reorganized beam emitters into horizontal and vertical groups with nine colors each, including red (ID 0). Fixed lens colors and duplicate cards. The inspector supports six directions and switches the appearance with the color. Fixed the two thief wardrobes.
- Added wall-side placement snapping and left-side numeric steppers with live coordinate updates. Restored the lily-pad start delay and completed more English asset labels.
- New projects and standalone levels save to separate folders by default. Fixed stale tab titles after saving, lost level titles on import, and outdated publishing titles. Added selectable thumbnail grid sizes, compact tags, and a fix for dialogs closing when text selection ends outside their content.

## Windows 下载与验证 / Downloads and verification

- Windows x64 安装版、免安装 ZIP 和 SHA-256 校验文件。程序未签名。编辑与试玩需要本机安装 Steam 版《沉星之序》。
- Windows x64 installer, portable ZIP, and SHA-256 checksums. The executable is unsigned. Editing and playtesting require a local Steam installation of the game.
- 类型检查通过。Steam Build `26825502` 下运行的 435 项自动检查全部通过，涵盖单屏构建转换及分屏原生写回。已在隔离试玩中验证原生单屏配置可用 Tab 往返，新版的游戏内验收由玩家完成。
- Type checking and all 435 automated tests passed on Steam Build `26825502`. An isolated playtest verified that the native single-screen configuration switches in and out with Tab. In-game acceptance of this release is left to players.

# v0.12.5 · 编辑器中英文切换

## 中文

- 桌面编辑器顶部右侧新增语言选择。简体中文与 English 即时切换，已打开的工作台同步更新，重启后记住上次选择。
- 接入英文词库，覆盖工作台、素材与属性、桌面社区、快捷键和内置指南。英文界面可用英文搜索指南与命令。
- 修复切换到 English 后，首页侧栏与关卡库筛选仍显示中文的问题。首页「新建工程」「新建单关」、顶部加号菜单与新建项目的默认标题现使用所选语言。
- 已实测首页和已打开关卡同步切换、素材名称、英文指南搜索、重启恢复及两个新建入口。有 Windows x64 安装版、免安装 ZIP 和 SHA-256 校验文件。程序未签名。

## English

- Switch between Simplified Chinese and English from the top-right of the desktop editor. Open workspaces update immediately, and the editor remembers your choice after restarting.
- The English dictionary covers workspace controls, assets and properties, the desktop community, shortcuts, and the built-in guide. Search the guide and commands in English.
- Fixed untranslated home navigation and Level Library filters. The New Project and New Single Level buttons, the top-bar plus menu, and the default titles of newly created projects now follow the selected language.
- Verified live switching, asset labels, English guide search, restart persistence, and both creation flows in the desktop editor. The Windows x64 installer, portable ZIP, and SHA-256 checksums are available below. The executable is unsigned.

# v0.12.4 · 列表试玩与按组补图

- 桌面社区单关列表直接提供下载、3D 预览和临时试玩。工程列表也可以直接临时试玩。
- 我的工程展开后每行显示一关，可直接预览和试玩。工程行可预览并试玩大地图。
- 临时试玩每次使用一次性独立存档，退出后清理本次进度。正式存档和已有测试档继续分开保存。
- 发布和修改作品时可点选入门、普通、困难、专家及玩法标签，也支持自定义。
- 工程发布时先上传封面。作者在桌面社区展开某个关卡组后，才补传这一组缺失的缩略图。已有图片跳过，折叠后停止排队。
- 已通过类型检查、社区与存档专项测试，并验证列表入口、逐组补图和临时试玩存档清理。游戏内试玩尚未实测。
- 提供 Windows x64 安装版、免安装 ZIP 与 SHA-256 校验文件。程序未签名。

# v0.12.3 · 1080p 图片与 3D 预览

- 社区图片自动转为 WebP。封面和手动预览最高 1920 × 1080，质量在 80–85 之间。超过单图额度时自动缩小分辨率。列表和自动生成的逐关图片继续用小图。图片弹窗支持缩放、拖动和下载。
- 关卡库与桌面社区新增立方体预览按钮。预览弹窗支持左键旋转、中键平移、滚轮缩放，点窗外或右上角关闭。社区按需读取目标关卡设计，重复查看使用本机缓存。
- 普通工程、独立单关和原版大世界适配新 Build 后直接保存原路径，覆盖前备份。自动恢复只提示正式保存之后出现的实际改动。
- 修复刷新社区后仍显示旧网络错误，以及编辑器内独立单关试玩偶发的关卡状态重置提示。
- 已核对 Steam Build `26825502` 的加速逻辑。该版本的独立试玩已启用加速，正式游戏和存档保持原样。手柄 LT 仍待游戏内验收。
- 提供 Windows x64 安装版、ZIP 及 SHA-256 校验文件。程序未签名。

# v0.12.2 · 社区超时与试玩存档修复

- 社区发布和下载的网络阶段设为 10 秒超时。等待时仍可浏览、刷新、切换页面和回到编辑器。下载完成后提供查看入口。
- 发布超时保留草稿，可先刷新「我的发布」确认是否已上架。作品已上架但图片未传完时，可在详情补传。
- 社区连接失败继续显示本地缓存，返回「我的工程」或「关卡库」也有网络提示。刷新成功后清除提示。
- 修复 Steam Build `26825502` 的试玩存档路径误判。新版识别兼容已确认的编译差异，启动前仍核对试玩程序实际使用的独立目录。
- 提供 Windows x64 安装版、ZIP 和 SHA-256 校验文件。新版游戏程序已验证独立存档路径，正式存档文件核对无变化。游戏内流程未进行试玩验证。

# v0.12.1 · 社区本地缓存

- 作品目录、详情和缩略图保存在本机，重启后可继续复用。
- 五分钟内回到已加载的目录或详情时直接读取缓存，避免重复请求和「正在读取」闪烁。缓存过期后先显示已有内容，再检查更新。
- 网络不可用时仍可浏览已缓存的公共作品。社区顶部新增「刷新社区」，可立即检查当前页面。
- 提供 Windows x64 安装版、免安装 ZIP 和 SHA-256 校验文件。本次仅打包并核对发行文件完整性。

# v0.12.0 · 关卡社区重磅更新

## 桌面社区工作台

- 编辑器自动连接社区，可在桌面内搜索、发布、下载和导入作品。游客可直接浏览并下载。
- 「我的工程」和「关卡库」提供逐关发布入口。「发布作品」也可选择已保存的单关或完整工程。独立单关单独上架，有跨关依赖的作品可发布完整工程。
- 「我的发布」移到左侧栏，分为「工程」和「单关」。作者可直接改名称、简介与标签，也可发布新版本、更换图片或下架。
- 新作者填写用户名即可开始发布。编辑器加密保存本机凭据，重启后自动登录。旧账号可通过原密码或恢复码接回。
- 社区支持最新发布、最早发布和最近更新三种排序。作品可添加标签，搜索能匹配标签，点击标签可筛选。

## 缩略图与界面修复

- 发布时自动生成各关缩略图，展开工程可以查看每一关。默认封面使用真实场景，也可上传自定义封面。旧作品缺图时，桌面端连接 Steam 游戏后可按需生成。
- 修复发布预览区复选框拉伸和图片横向滚动问题。行内打开、试玩、编辑、发布、下载等操作使用带提示的图标。
- 修复桌面社区在部分网络环境报 `fetch failed` 的问题。编辑器使用系统网络通道，无法连接时在社区页提示可连接 VPN 后重试。

## 下载与验证

- 提供 Windows x64 安装程序、免安装 ZIP 和 SHA-256 校验文件。程序未签名。编辑或试玩需要本机安装 Steam 版《沉星之序》。
- Steam Build `26825502` 的通用和原生回归共 417 项，另有 6 项社区检查通过。新版社区已部署，线上目录、标签筛选和作者访问权限验证通过。
- 桌面验收覆盖发布和修改、每关缩略图、账号恢复登录、游客下载、导入、排序和网络失败提示。本版未进行游戏内试玩。

# v0.11.3 · 画布导航与试玩优化

## 画布与导出

- 分屏布局增加 Z 轴手柄，可单独升降编辑器里的分屏虚线。分屏显示菜单可输入高度或恢复跟随当前层。X/Y 手柄继续移动实际游戏分屏网格。
- 小关画布可按 Z 范围筛选显示。各关单独记忆筛选范围，首次使用按场景已有高度填入范围。
- 未选中物件时可用方向键平移自由视角，编辑镜头时可用方向键平移取景。镜头编辑中连按或长按产生一步撤销。选中物件时，方向键继续用于逐格微移。
- 改善大地图的缩放范围和中键平移速度，方便从全图切换到局部编辑。
- 导出窗口明确说明可编辑工程与原生运行包的用途和运行要求。

## 试玩

- 工程、游戏版本及配套资源都一致时，重复试玩复用已校验的关卡包。副本文件缺失、损坏或来源变化时重新构建。
- 减少重复资源复制，并记录校验、准备副本、构建和启动阶段耗时。保留试玩存档路径检查与原游戏运行时的部署拦截。

## 社区

- 社区部署改用 Cloudflare Workers、D1 和 R2。沿用现有作品、关卡包和桌面社区接口。
- 本地验证覆盖注册、发布、搜索、封面、完整及逐关下载、版本更新、恢复码和下架。公网部署仍待 Cloudflare 账号授权。

## 验证范围

- Steam Build `26814241` 的通用及原生自动回归 417 项、社区检查 6 项通过。
- 分屏界面检查覆盖方向键取景、Z 轴虚线调整、撤销，以及 1366×768、1920×1080 和 125% 缩放。
- 提供 Windows x64 安装程序、免安装 ZIP 和 SHA-256 校验文件。试玩复用的启动耗时和存档行为仍待本版实机确认。程序未签名。

# v0.11.2 · 游戏更新后自动验证试玩存档

- 修复 Steam 更新后只因游戏程序指纹变化便拦截试玩的问题。编辑器自动识别兼容的存档逻辑，当前已适配 Steam Build 26814241。
- 试玩之前自动核对副本报告的实际存档路径，确认指向工作区的独立目录后才载入关卡。检查失败时保留正式存档和原有测试进度。
- 验证覆盖 19 项专项测试、类型检查和 Build 26814241 的实机单关启动及存档写入。本版未跑全量回归。

# v0.11.1 · 试玩存档隔离

- 修复试玩还能载入正式战役的问题。工作台、关卡库和完整大世界的所有试玩入口统一使用工作区的独立存档。正式战役与旧版留下的测试战役保留原位。
- 修复 Build 26787118 启用独立存档后按 Esc 打开暂停菜单闪退的问题。暂停菜单保留原版游戏标题。
- 试玩保留显示与声音设置。游戏程序更新后，仅在独立存档路径得到核对时开放试玩。编辑、保存和导出仍可使用。
- 验证覆盖类型检查、存档隔离专项测试及 Build 26787118 关卡库实机试玩。正式存档目录在实测前后的文件集合、哈希和修改时间一致。本版未跑全量回归。

# v0.11.0 · 工程首页与独立单关

提供 Windows x64 安装版、免安装 ZIP 和 SHA-256 校验文件。运行编辑器需要本机的 Steam 版《沉星之序》。程序未签名。

## 新增与调整

- 启动进入「我的工程」。展开工程可查看分组及关卡，检索可匹配工程名、分组名和关卡名。工程与关卡缩略图可点击放大。
- 顶栏「＋」可新建工程或新建单关。单关直接打开 16×16 空白场景，沿用素材、属性、镜头、机关和撤销工具。单关独立保存为 `.sstar.json`，可再次打开、加入关卡库或导入其他工程。
- 从工程展开列表跨组勾选小关，加入本机关卡库。关卡库区分「我的关卡」和「已下载」，支持直接试玩、编辑副本和另存分享包。首页可重命名工程和库条目，删除会先确认，再将本地文件移到回收站。
- 主页左下角增加「报告问题」「功能建议」，打开 GitHub 对应反馈表单。
- 桌面与独立网页提供社区工程和社区关卡库，支持搜索、发布、下架、完整下载和逐关下载。分享文件使用 gzip 压缩，必要的跨关依赖随包保存。社区服务目前支持本机部署与预览。

## 修复

- 补齐本机关卡库的实际场景缩略图。历史条目可自动补图，并缓存结果。社区单关可使用作者提供的小关预览作为封面。
- 桌面社区作品详情保留「我的工程」「关卡库」「关卡社区」三个返回入口。网页侧栏常驻社区工程与关卡库。
- 关卡库试玩启用固定的独立测试战役条目，每次清除该条目上次的关卡历史，避免读到不同设计的旧进度。编辑器试玩启动优先选用测试战役，正常游戏和测试游戏仍共用手动载入列表。原版战役使用 Steam 启动。

## 验证范围

- Steam Build `26787118` 通用及原生自动回归 410 项、社区检查 6 项通过。使用实际场景验证目录、缩略图、单关打开、独立保存重开、导入与试玩构建。
- 在临时存档目录验证启动优先级、关卡库旧进度清理及正式存档文件保持一致。游戏内实际启动与暂停菜单仍待手动验证。

# v0.10.3 · 大地图移动与试玩修复

提供 Windows x64 安装版、免安装 ZIP 和 SHA-256 校验文件。运行编辑器需要本机已安装的 Steam 版《沉星之序》。程序未签名。

## 新增与调整

- 顶栏「试玩」旁的下拉菜单新增 **「从头试玩整个工程」**。每次从地图出生点、未通关状态开始，清空该模式上一次的地图和关卡历史。主按钮继续试玩所选范围，并继续使用原有测试进度。两种方式都沿用游戏当前的画面和声音设置。
- **大地图入口属性统一**，入口和普通物件共用属性布局、变换、朝向和原版图卡窗口。目标关卡、分组和解锁条件仍可在入口属性里编辑。
- **小键盘 4／6／8／2 可逐格移动**，方向键也可沿地图 X/Y 轴移动选中项。升级时保留已有自定义键位。

## Bug 修复

- 修复 **大地图主角无法移动**，主角现在支持普通物件的移动操作。拖轴、键盘微移和属性坐标都写入地图出生点，修改可撤销。
- 修复 **大地图入口没有移动柄、按方向键无效**，入口支持普通的画布选择、W 移动柄与逐格微移。松手提交位置后保持选中，移动和微移各可一步撤销。
- 修复 **入口名称常驻和属性贴边**，画布只显示选中入口的名称。属性栏使用和其他物件一致的内边距。
- 修复 **冰封屏障初始状态写入错误**。独立屏障曾继承原版剧情分组标记，相关关卡通关后会播放解冻动画，初始阻挡却异常。现在清除这些标记，并写入冻结的初始状态及对应关卡的解锁引用。
- 修复 **按暂停菜单时游戏闪退**，将触发 DirectX 12 崩溃的河流菜单背景换为原版英雄区背景。
- 修复 **新版游戏被独立存档检查拦截，无法启动试玩**，试玩副本直接运行原版可执行文件，使用游戏的存档目录。载入菜单也会显示正式战役。正式战役请在 Steam 原版游戏里打开，避免测试地图进度写回正式战役。

## 验证范围

- Steam Build `26787118` 的通用及原生自动回归共 409 项通过。重新编译了一个自制大地图的两块屏障，核对冻结状态和入口引用。
- 在编辑器检查了入口的鼠标拖柄、小键盘移动和撤销，以及主角位置写入、从头试玩入口。属性栏检查了 1366×768、1920×1080 和 125% 缩放。
- 本机开发版游戏日志确认从头试玩加载了大地图、完成了一关，并成功打开暂停菜单。冰封屏障的实际碰撞仍待专项游戏测试。

# v0.10.2 · 跨版本打开旧工程

- 单关、自制大地图及原版世界工程可以用当前安装打开。Steam Build、源包指纹或全局结构变化不会再阻止读取旧工程。
- 会尝试重放原有修改。模板或对象确实缺失时，属性栏与工程检查会列出问题。原始修改随工程保留，跨版本打开后的首次保存使用新文件名。
- 原版世界构建保留更新后出现的原生场景；工程中明确删除的场景单独记录。
- 本次修复工程兼容性。新版 Steam 游戏的试玩存档隔离仍待实机验证。

# v0.10.1 · 大地图镜头与机关关联

Windows x64 安装版、免安装 ZIP 和 SHA-256 校验文件。需要自己安装 Steam 版《沉星之序》。编辑器从本机安装读取原生模型和关卡，发布包只包含编辑器及公开示例。程序未签名。

## 自制大地图

- 入口属性采用原生样式图卡，支持更换外观、调整位置／旋转／缩放／大小、画布取点和设置解锁条件。目标关卡分组、编辑分组和原生分组分别显示。
- 「编辑大地图镜头」直接用主画布取景。正常游玩、地图总览、额外视角和规则分屏共用镜头面板。整图构建会写入大地图镜头配置，独立小关保存各自的配置。

## 机关关联

- 引用可按名称、类型、ID、关卡分组和原版区域搜索，也可从画布点选。重叠目标会列出候选，右键或 Esc 取消时保留来源选择。原版完整世界支持搜索视野外物件。
- 新放置冰封屏障只生成屏障本体。最多可关联四个解冻条件，支持全部或任一满足。剧情判定器、原生标记及部分完成放在高级项。删除入口会提示引用失效，仍可保存草稿。
- 自制地图入口重排后，解冻条件仍指向原入口。跨工程复制区域时会重连框内入口，并提示处理框外依赖。
- 普通开关和门闸可在「机关关联 → 频道」中搜索、定位、建号、改号或合并。频道保留 64 位整数精度，合并前列出受影响物件，支持撤销。

## 分屏与地形

- 分屏取景可选择来源镜头。普通镜头、规则分屏及地图总览分别保存。分屏模式构建时使用所选分屏来源，保留原版多高度镜头。原游戏会按每屏中心重算取景，编辑器会提示可能无法在游戏中复现的偏移或旋转。
- 分屏显示下拉可锁定分屏。锁定后可直接选择地形和机关，布局及选屏工具仍可编辑分屏。黄色虚线按画布投影绘制，在侧视、正交和透视时保持宽度。
- 循环关的分屏导航覆盖完整周期。循环边界截断房间时会提示具体轴，可一键向外对齐整屏。宝石供电预览与分屏采用同一房间归属。
- 玩法时序界面按项目显示原生默认值与覆盖值，房间通电与亮边分开显示。地板和墙体素材卡可设置放置颜色，中键取样会带上命中的实际面颜色。

## 兼容性与验证

- 适配 Steam Build `26787118`，修复新版程序中的源码路径被误识别为对象类型，导致保存失败的问题。完整世界在此版本读取到 920 个入口和 998 个小关及辅助场景。
- 在 Windows 上检查了自制入口缩略图、样式切换、分组显示和大地图分屏保存。原生检查覆盖文件读取、保存重开、原生构建及对照回读。
- Build `26787118` 的独立存档隔离尚无实机验证，试玩启动继续受保护。自动测试和编辑器检查未启动游戏。

# v0.10.0 · 多工程与关卡机制

提供 Windows x64 安装版、免安装 ZIP 和 SHA-256 校验文件。需要已安装的 Steam 版《沉星之序》。编辑器从本机游戏安装读取素材和关卡。

## 多工程与区域复制

- 顶部工程标签支持新建、打开、排序、切换和拖出独立窗口。拖回其他窗口的标签栏可合并。每个工程保有各自的编辑状态、撤销历史和未保存标记。再次打开同一工程文件会定位到已有标签。
- 区域剪贴板可在工程和窗口之间使用。框选原版大世界时可复制多高度地形、水域、玩法物件、入口及关联小关。粘贴时可旋转，目标越界时可确认扩图。外部解锁依赖和重叠冲突会列出待处理项。
- 自制大地图支持三维地形、不同高度的入口和出生点，以及原生 Z 范围。旧二维工程打开后可另存为三维工程。

## 新增关卡设置

- 关卡属性增加「玩法时序」。下落速率使用倍率，荷叶、飞石和小车使用移动间隔，荷叶起动延迟位于高级设置。每项可恢复模板。
- 「布局分屏」支持预览房间通电高亮，并标出该层的宝石槽和发射器。关卡可设置高亮强度并采用西 1 的 0.7 预设，试玩时原生聚光和蓝边随供电触发。调整分屏起点或尺寸时提示受影响的供电物件。
- 修复西 1 等原版关卡省略分屏尺寸时的读取，使用原生 6×6。新建分屏显式保存 16×16。
- 三棱镜属性增加变色范围卡片，可切换默认四色、组合原生波段或恢复原版预设。
- 地板和墙面可分别设置默认色，并用矩形在同一面局部刷色。地形颜色随区域复制及旋转，并写入试玩的可见地砖和墙面。支持染色的原版地形模型可从物件属性调整。

## 验证

- 本机原版 Steam Build `26466613` 通过 390 项通用和原生回归。检查覆盖时序和高亮字段读写、三棱镜配置、地形碰撞保留及配色旋转。
- Windows 编辑器检查了标签拖出、跨窗口剪贴板、矩形刷色和保存。临时试玩对照了分屏移动前后的宝石供电、单场景 `beam_rooms`、两组三棱镜颜色轮转，以及地板、墙面和局部染色。时序数值经原生关卡包回读验证。
- 程序未签名。原生机制使用隔离临时试玩检查。[操作与验收步骤](https://github.com/chenyehuan1234/sinking-star-editor/blob/v0.10.0/docs/V09-ACCEPTANCE.md)

# v0.9.0-alpha.8：镜头工作台与取景一致性

累计发布 alpha.6 后的六轴取景、普通／分屏入口修复、有限选屏与整套移动、统一镜头清单、卷轴模型与稳定关联、相机历史编号冲突修复，以及严格中键单击取样。新增镜头清单双击取景、完成镜头编辑按钮、默认开启的上方分屏边界图标，修复导航下拉与编辑取景不一致及分屏摘要逐字竖排。

提供 Windows x64 安装版、免安装 ZIP 与校验值。完整变化、原生运行能力边界和自动／人工验证范围见 [alpha.8 更新记录](RELEASE-V09-ALPHA8.md)。

# v0.9.0-alpha.6：分屏、镜头与编辑交互累计更新

自公开 alpha.1 起累计发布本地 alpha.2～alpha.5 和本轮改造：有限分屏布局与整体平移、主画布选屏和镜头编辑、画布取点、场景分类与特效隐藏、全部可见水流、返回大地图恢复位置，以及数字即时预览、自动提交和精确整数增减。

完整功能、原生能力边界、验证范围和已知限制见 [详细更新记录](RELEASE-V09-ALPHA6.md)。未将自动检查视为游戏内验收。

# v0.9.0-alpha.4：统一镜头与矩形框选（仅本地）

见 [本版说明](RELEASE-V09-ALPHA4.md)。分屏边界常驻，自动铺满及手动横纵数量；画矩形设置一屏大小／循环边界。镜头与分层区域合并，复杂项默认折叠。312 项原生数据测试、127 项界面检查通过，游戏内体验待用户实测。

# v0.9.0-alpha.3：镜头、取点与可视化分屏（仅本地）

见 [本版说明](RELEASE-V09-ALPHA3.md)。中键方向统一，默认 G/R＋XYZ 约束；位置支持画布取点和三轴微调，规则分屏通过一套镜头和网格取景。未上传 GitHub，游戏内切换仍待用户验收。

# v0.9.0-alpha.2：显示与鼠标手势修复

见 [本版说明](RELEASE-V09-ALPHA2.md)：中键仅短促单击取样，大地图缩远保留原始场景，装饰默认关闭，补齐原生辅助对象分类，地形与装饰显示取消联动。

# v0.9.0-alpha.1：统一完整世界工作台

本版将原版大世界与小关接入同一套停靠界面，支持关卡分组整理、任意Z范围和按视野加载、三维入口与v5工程。修复活动门体颜色、中键拖动误取样及切关后地形材质失效。

类型检查和293项原生回归通过；通用环境189项通过、104项明确跳过。自动界面检查覆盖工作台、入口往返、中键、材质和门闸。游戏内机制和安装升级尚待人工验收。详见 [本版说明](RELEASE-V09-ALPHA1.md) 与 [操作步骤](V09-ACCEPTANCE.md)。

# v0.8.0-alpha.2：恢复独立测试存档试玩

- 恢复常规工作台的单关、临时关卡组、整个工程，以及 v4 工作区当前小关／完整原版世界的试玩入口。
- 启动确认默认选择兼容测试档，明确输入名称新建才增加档案；取消不新建、不部署、不启动。不兼容旧档保留，不自动重置。
- 受管游戏程序使用等长的独立存档目录名称，通过仅属于该档的目录联接指向工作区 test-profiles。原版 Steam 程序和正式存档目录不修改。未检查的程序版本拒绝启动，旧共享入口继续停用。
- 沿用原版显示声音设置或独立记忆设置，启动参数不再强制窗口化和分辨率。重复启动保留已有历史。
- 原版或试玩运行时禁止部署及存档重置；缺失的旧保护副本程序可从已校验原安装修复，不重新复制整套游戏。

已实际载入独立测试档，并通过编辑器服务启动新建空白关。正式存档 105 个文件的内容、时间和集合检查未发现变化。游戏内循环、跨层、完整通关和全部设置组合仍由用户验收。详见 [独立试玩记录](PLAYTEST-ISOLATION.md)。

# v0.8.0-alpha.1：原版完整世界分区编辑与存储管理

这是 v0.8 阶段测试版，尚未完成全部 v0.8 实机验收。**游戏试玩继续暂停**；准备、部署、旧共享进度重置和全部启动接口均被拦截。连接游戏只读取资源，不切换旧测试战役。

- 原版区域目录使用 local_area 触发范围及 Area_Pin 本地化名称，支持跨分屏区域与目录浏览记忆。保留所有 920 个入口和 994 个场景；147 个入口归属仍待确认，另有 9 个处于命名区域交界。
- 导入同一 overworld 的地面、地下、天空：204,988 条记录建立后台索引，当前分区及相邻范围按需显示，小关按需打开。原有 ID、循环边界、相机、水域及未知字段保留。
- 支持分区物件选择、解锁、移动／旋转／缩放、连续原生配置放置、矩形地形添加／擦除、参数及引用修改、撤销重做。全局查找支持名称、类型与编号。按场景记忆自由视角，小关聚焦考虑画幅与范围。
- v4 稀疏工程独立保存，覆盖前备份；v3 工程不改格式。构建导出完整原生包和工程描述，未改工程逐字节保留原包，未改场景保持一致，新增资源合并清单并检查跨分区引用。
- 存储空间扫描、保护原因、来源依赖及人工勾选清理；缓存 2 GiB 上限。工程、存档、恢复备份、活动版本、未完成任务和链接路径受保护。
- 命名隔离测试档、兼容档复用选择、改名、归档、备份后重置／删除，以及两种显示声音设置来源已提供管理入口。运行时隔离和实际设置沿用尚未验证，不开放游戏启动。
- 修正工具切换时操纵柄抢走地形手势、取消后补交、视口外释放、跨区入口目录未刷新和导出描述覆盖二进制等问题。大型分区引用检索虚拟化，选择 P95 从约396ms降到约27ms。

自动检查、性能范围与人工步骤见 [v0.8 验收记录](V08-ACCEPTANCE.md) 和 [性能记录](PERFORMANCE.md)。原生加载、循环跨界、跨层连接、进度机制、安装升级与 Windows 多显示器 DPI 仍待人工验收。完整世界工作区的快捷槽、多选分组和水流笔刷尚未迁入，暂用常规工作台处理单关的完整编辑流程。

下载包含 Windows x64 当前用户安装程序、完整免安装 ZIP 和 SHA-256 校验值；无需 Node.js，不附带游戏或个人存档。可执行文件未签名。

# v0.7.15-beta.2：暂停共享存档试玩

- 修正此前“专用测试战役即隔离存档”的错误保证：试玩游戏仍能从载入菜单访问正式战役。
- 主进程 IPC 和服务层同时拒绝 `launch`、`worldLaunch`、`runLaunch`，在部署、战役切换、存档写入和进程启动之前返回明确原因。移除对应的游戏启动代码。
- 新旧界面的启动按钮禁用，命令搜索显示暂停原因；编辑、保存、校验与导出保留。
- 本版本是紧急暂停措施，尚未实现独立存档位置；不可手动运行旧版试玩副本，也不要在试玩中载入正式存档。
- 通用检查与原生构建检查不代表游戏内恢复或隔离验证；游戏内大地图恢复由用户从 Steam 原版检查。

# v0.7.15-beta.1

- 全目录基础卡归组；角色、方块、滚石、飞石、机关、水域等可在素材栏中展开变体图卡。
- 基础卡只保留角落的小箭头，点击展开、再次点击收起，没有常驻下拉栏或弹窗。
- 颜色、材质、能力和原生参数继续整套绑定，重复空材质尾槽来源合并，原始预设键保留。
- 展开状态、所选配置、搜索及浏览位置保存在本机；收藏和最近使用保留具体配置。
- 变体图卡列表虚拟化，选择和展开不提交场景或重载整关。

验证：229 项自动测试、66 项独立界面检查通过。游戏内机制与用户手感仍待实测。详见 [验收记录](V0715-ACCEPTANCE.md)。

# v0.7.14-beta.2

- 方向立方体从 120px 缩至 84px，镜头三轴控制器从 140px 缩至 100px，并保留箭头和旋转环的点击线宽。

# v0.7.14-beta.1

- 地形各表面默认显示格线，与固定水平网格独立控制。
- 地形右击删除一格，右拖矩形擦除；空白处右拖旋转，保留中键取样。
- 选中关卡行增加复制、删除快捷图标。
- 实时倒角方向立方体支持六面、八角、十二棱，在镜头编辑中继续保留。
- 标准三轴控制器直接平移镜头、绕取景中心旋转；一次拖动一步撤销。
- 原生镜头约束保留，不支持的方向/轴解释原因。

验证：224 项自动测试、46 项独立界面检查通过。用户手感、游戏内试玩和安装升级尚待实测。详见 [验收记录](V0714-ACCEPTANCE.md)。

# v0.7.13-beta.2 — 地形直接操作与相机对齐

本版恢复正常试玩，成就隔离按用户要求不处理。

## 新功能
- 地面／墙体进入素材栏；左拖矩形添加，命中地形右拖矩形擦除，空白处右拖旋转，中键单击取样。移除重复取样和地形按钮；按下 Alt 不再弹出 File 菜单。
- 自动工作面按实际命中面判断，拖动后不跳面；空白处地形和普通物件都可从 Z=0 放置。
- 方向立方体、点选地形面对齐、三轴角度旋转、正交／透视、返回上一视角；不改变原生游戏镜头。
- 整体浅色主题、简洁模式及独立布局记忆；固定网格开关在导航栏，不恢复鼠标跟随大网格。
- 联网检测更新、跳过版本、校验下载；安装版提供保存后覆盖安装入口，免安装版下载 ZIP 后解压替换。
- 新工程保存原生结构与依赖指纹；较新版本依赖一致时适配为副本，并提供只读兼容报告。

## 兼容与限制
- 版本号递增不保证原生数据兼容。Build 26466613 已改变部分字段结构和模板；缺少依赖记录或依赖变化的旧工程不能直接改哈希迁移。原文件保留，组合和快捷槽继续按来源隔离。
- 游戏镜头编辑中不开放正交、倒置或翻滚的自由对齐；此类视角仅用于编辑。
- 真实覆盖安装及游戏内机制仍待验证。不关闭用户窗口、不切换原存档。

## 验证
- 本机类型检查、构建通过，自动测试 219/219 通过（包含原生数据测试）。
- 22 项独立界面检查通过，包括撤销、取消、取样、相机导航、固定网格及两种分辨率／125% 缩放。
- GitHub Windows 流程另行检查通用测试和打包；云端没有原游戏，不执行原生或游戏内测试。

## 下载
Windows x64：Setup.exe 为安装版，x64.zip 为完整免安装版，SHA256SUMS.txt 为校验值。程序未签名，不含原游戏资源、个人工程或存档；需自行安装 Steam 版沉星之序。

---

# v0.7.12-beta.3

修复 Steam 更新后，新建关卡试玩仍被旧试玩副本登记拦截的问题；不是关卡设计数据错误。

- 自动识别已登记副本的关卡包、程序和已记录 Build 版本变化。估算阶段只读，显示重新准备的空间；完成新副本校验后，旧副本和登记一起完整保留到 backups/test-copy-*。
- 准备前后均检查游戏是否退出，目录切换失败可恢复旧副本；新副本已提升但登记写入中断时可按来源、程序及原登记指纹恢复。不会采用未登记或链接目录，不绕过当前测试包被外部改动的保护。
- 准备副本不修改关卡工程或测试存档；战役停用延后到副本准备成功之后。旧版 version=1 登记和现有工程继续读取，新增来源 Build 和程序哈希用于后续检查。
- 内置指南、README 和用户验收步骤同步更新。

检查：类型检查、构建通过；22 项文件操作与副本更新测试通过，覆盖升级、仅程序更新、只读估算、空间不足、运行中拦截、外部改动、目录链接、切换回滚和中断恢复。完整回归 213 项通过；无原游戏环境 134 项通过、79 项跳过。对本机旧版工作区完成当前 Steam Build 26249670 副本重新准备和哈希校验，旧副本保留，测试战役登记未改，未启动游戏。此记录不代表游戏内关卡加载或通关通过。

Windows x64 安装版、ZIP 和 SHA-256 校验一同提供，程序未签名。游戏内试玩及安装卸载仍由用户验收。

---
# v0.7.12-beta.2

修复原版水域坐标、水位和地形遮挡。上一测试版的读写检查未覆盖原生空间对应，导致流向显示在地面上、地下水显示到上层；本版增加原版坐标基准验证。

- 正确应用水域局部格角、实体位置和原生朝向；水面使用实体高度及有效 sink，缺省按原生规则下沉 0.1 格。原版上下层和 180° 水域分别正确映射。
- 整片底层水格及流向完整保留；地形只遮挡显示，不自动擦掉水格。箭头、放置虚像和水面不再穿过相交地形；高架桥不被当作下层水域孔洞。
- 修复移动水域时重复位移、区域复制旋转时重复旋转，以及原生孔洞转换中的湿位处理；世界格绘制、范围调整与原生写回使用一致的坐标转换。
- 面板及指南明确玩法高度、水面下沉和地形覆盖关系；工程格式仍为 v3，未修改的原版记录保持不变。

检查：类型检查、构建通过；Steam Build 26249670 的 203 项测试通过，包括全部 1,038 个原生水域的空间映射检查。skipping_stones、skipping_near_beams_v2 和 clone_adjust_mirror 的原版坐标、低层水域及旋转水域检查通过。新增地形遮挡后的完整水格保留与箭头位置检查；水流操作 32 项、原版水域 18 项、旧界面回归 143 项，共 193 项界面自动检查通过。无原游戏环境 124 项通用测试通过、79 项原生测试跳过。公开示例、空白关和原版相机构建检查通过，原安装文件未修改。

上述为静态原生数据、编辑器显示和自动界面检查；未启动原游戏验证漂流或通关，未关闭用户窗口或切换存档。三组原版截图检查中仍可出现既有 default_littleSpec 内置纹理回退提示，不影响本次水格坐标与遮挡检查。Windows 实际 DPI、安装卸载及游戏内机制仍待用户验收。提供未签名 Windows x64 安装版、ZIP 与 SHA-256 校验。

---
# v0.7.12-beta.1

新增原生逐格水流编辑；工程继续兼容 v3。

- 新增可停靠的“水域与水流”面板，工具栏、布局菜单、命令搜索及水域属性均可进入。空白关可创建普通静水，并调整整数位置、高度和范围；扩展后保留交集的水格及流向，新格为静水。
- 支持原生东／北／西／南流向、静水、补水及水面孔洞，连续画线和拖动矩形共用改格结果。R／Shift+R 转向，右键单击退出，右键拖动仍旋转；每笔最多 4,096 格，一步撤销。
- 绘制过程只更新本地实例化虚像和方向箭头，不请求后台预览。松手仅一次原生预览，成功后入历史；取消、失焦、切关及视口外松手不补交。隐藏／锁定的水域不可绘制。
- 水域图卡默认合并为“普通水域／阻挡水域”，原有 26 项原生外观配置仍可展开；缩略图改为水面示意，不将外观数量表现为机制数量。阻挡类型不开放流向绘制。
- 修复水域区域复制丢失显式流向，旋转时同步旋转四向编码；地形编辑不再改动水面孔洞记录。修复单材质选择代理被当成多材质导致的射线选择错误，以及范围调整后的选择边界更新。
- 保存、重开及原生关卡构建使用原生 Ocean_Map 水格，保留无关编码。内置指南、改键命令、README 和用户验收说明已同步；旧布局保留，新面板可从布局打开。

检查：类型检查、构建通过；无游戏环境 122 项通用测试通过、75 项原生测试跳过。Steam Build 26249670 的 197 项测试通过，公开示例／空白关／原版相机读取构建及源文件未修改检查通过。新增 29 项水流界面自动检查，既有界面、浏览记忆、放置、快捷槽地形取景、停靠检查分别 16／24／13／36／54 项通过，共 172 项。已查看 1366×768、1920×1080 及页面 150% 缩放截图；这不替代 Windows DPI 和用户手感验收。

Windows x64 安装版、免安装 ZIP 与 SHA-256 校验一同提供，程序未签名。水面和箭头为编辑示意，传播、转弯与物件运动由原游戏结算。本轮未启动原游戏、部署试玩副本、关闭用户窗口或切换存档；游戏内机制与安装卸载仍待用户操作验收。

---
# v0.7.11-beta.1

新增自由停靠工作区，工程格式继续兼容 v3。

- 22 类面板可独立打开，包括关卡、场景物件、主画布、素材与快捷槽、属性、游戏镜头、原生区域、循环与边界、放置设置、分组、阵列、机关检查与关系、显示、区域复制、组合库、恢复、原版目录、工程检查、快捷键、工作区设置和指南。
- 拖动标题到四边拆分、到中间合并标签，可重排标签；支持窗口内浮动、移动、缩放、重新停靠、最大化和关闭。标题过长时支持滚轮横向浏览，尺寸保护避免操作按钮挤掉标题。
- 提供标准、地形编辑和机关设计预设，命名布局保存、布局锁定、默认恢复和重启恢复；关闭面板后保留原停靠位置及尺寸。Tab 默认最大化主画布／恢复，原有自定义键位优先。
- 原版目录、操作设置和全局指南可从窗口右上角转为停靠页；目录筛选和指南检索得到保留。F1／Ctrl+F 仍打开完整全局指南，停靠阅读时不会误触场景删除。
- 停靠复用原内容节点和 WebGL 画布，布局调整不进入工程和撤销历史，不发起整关原生预览。隐藏页面暂停跟随画布重复渲染，原版目录和操作设置复用稳定组件；素材、目录与属性滚动在隐藏、拆分、缩放后恢复。
- 内置指南、命令搜索、操作设置与 README 已同步。布局数据仅存本机；浮动目前限编辑器窗口内部，不是独立系统窗口。

检查：类型检查、通用测试和构建通过。无原游戏环境 122 项通过、72 项原生测试跳过；Steam Build 26249670 的 189 项测试通过。新增 53 项实际界面自动检查，既有 24 项浏览记忆、13 项放置手势、36 项快捷槽／地形／取景及 16 项界面回归通过，共 142 项。公开示例、空白关与原版相机读取构建检查通过，原游戏源包和程序保持不变。

提供 Windows x64 安装版、免安装 ZIP 及 SHA-256 校验，程序未签名。自动界面检查和页面缩放不等同于人工手感、Windows DPI、安装卸载或游戏内验收；本轮未启动游戏、部署副本或处理用户存档。

---
# v0.7.10-beta.1

新增八个快捷素材槽、精确地形矩形和单场景相机取景；工程格式继续兼容 v3。

- 素材栏提供可折叠的 8 个槽位，1–8 启用、Ctrl+1–8 更新。保存单个玩法物件的完整原生配置，拖入只绑定；支持改名和清空。快照冻结，副本分配独立 ID、频道和角色身份，外部引用清除后提示重新关联。
- 槽位保存在本机独立文件，按原生源包、程序与版本隔离，写入原子替换并保留备份。锁定高度按工程、关卡及槽位分别记忆；快速切换会刷新刚修改的摆放习惯。失败或损坏槽位显示原因。
- 地形支持拖动矩形与固定尺寸，显示工作面、起点和长×宽×厚；三种平面可反向展开，厚度 1–128 层，单笔最多 4,096 格。整片预览与提交共用格子结果，一次撤销完整恢复。大地图仍限定 XY、一层地图格。
- 自由视角可直接保存为单场景游戏镜头，保留原自由编辑视角并支持一步撤销。镜头编辑增加 16:9、4:3、21:9 和跟随视口的构图留边；留边不接受镜头操作，比例不改变游戏分辨率。分屏、总览、翻转与动态引用保留原生限制。
- 新建空白关扩建出框时提供重新取景／忽略，不自动覆盖构图。框住范围保留隐藏玩法物件，排除背景与辅助物；新增命令同步到改键、命令检索与离线指南。

检查：类型检查与构建通过；无游戏环境 109 项通过、72 项原生测试跳过；Steam Build 26249670 的 181 项测试全部通过。新增 36 项界面自动检查、既有 24 项浏览记忆、13 项放置手势及 16 项界面回归通过，共 89 项。六组公开示例、空白关和三组原版相机读取构建检查通过，原包与程序校验保持不变。

Windows x64 安装版、免安装 ZIP 与 SHA-256 校验均提供，程序未签名。自动界面及页面缩放不等同于人工手感、Windows DPI、安装卸载或游戏内验收。本轮未启动游戏、部署副本或切换用户存档；原生机制、实际画幅与通关由用户在专用测试战役中检查。

---

# v0.7.9-beta.3

补齐本机浏览记忆和上次编辑小关恢复；工程格式保持 v3。

- 原版关卡目录保留搜索词、展开区域、辅助场景开关与滚动位置，添加后再打开原位返回；高亮上次添加项。目录记录按原生源包隔离。
- 素材各分类、收藏与最近使用分别保留搜索、变体开关及位置；素材栏折叠和重启后恢复。按物件锚点定位，改变列数或缩略图大小时尽量保持原物件可见；主素材栏与属性配置图卡分别记录。
- 重新打开工程回到上次小关；关卡已不存在时回到大地图。记录使用工程和关卡稳定 ID，不依赖列表顺序。
- 滚动记录延迟合并写入，关闭面板／页面时刷新。浏览与切关记录只存本机，不修改工程数据、未保存状态和撤销历史，不触发原生预览。
- 更新内置操作指南、README 和用户验收步骤。

自动检查：类型检查通过；无游戏环境 100 项通过、70 项原生测试跳过；Steam Build 26249670 的 170 项测试全部通过。新增 24 项真实界面自动检查覆盖目录原位返回、分类隔离、面板隐藏恢复、完整页面重载、窗口变宽、150% 页面缩放和失效小关回退；既有 16 项界面回归及 13 项放置手势检查继续通过。

提供 Windows x64 安装版、免安装 ZIP 与 SHA-256 校验；均未签名，仍需本机原游戏。界面自动检查及页面缩放不等同于人工手感、Windows DPI、安装卸载或游戏内验收。本轮未启动游戏、部署副本或处理用户存档。

---

# v0.7.9-beta.2

修正地形与机关切换、中键取样、虚像材质和自动工作面；工程格式保持 v3。

- 默认中键单击取样：物件进入连续放置，地形回到地形工具并记录高度；超过拖动阈值后只导航，松手不取样。鼠标设置可关闭单击取样；游戏镜头编辑的固定手势保留。
- “地形／机关”直接切换工具并恢复各自上次配置，不再只改变吸附参数。相同物件的原生取样与预览复用缓存，快速换工具或切关时忽略过期结果。
- 自动工作面始终按镜头朝向选择；俯视命中地形侧边也保持水平展开。手动 XY/XZ/YZ 保留指定方向，按下后固定整笔工作面。
- 虚像保留原生材质的世界 UV、着色、配饰遮罩和透明裁切；透明度与裁切阈值同步，关闭透明预览深度写入并避免双面重复绘制。矩形模型更换后清理旧预览，实例化预览使用各自的世界坐标。
- 更新离线指南、当前鼠标配置显示和用户验收步骤。

自动检查：类型检查通过；无游戏环境 96 项通过、70 项原生测试跳过；Steam Build 26249670 的 166 项回归全部通过。实际编辑界面的 13 项放置手势检查及 16 项既有界面回归通过，覆盖中键单击／拖动、切换缓存、水平矩形、取消及过期取样；近景截图用于核对虚像。公开示例、空白关及原生区域相机读取和构建检查通过，原包与程序保持不变。

已生成 Windows x64 安装版、免安装 ZIP 与 SHA-256 校验。自动界面及数据检查不等同于用户手感、Windows DPI、安装卸载或游戏内机制验收；本轮未启动游戏、部署测试副本或处理存档。

---

# v0.7.9-beta.1

操作效率与编辑可靠性升级；工程继续兼容版本 3。

- 原生预览与重型校验移到后台线程，缓存解析模板；常规提交返回实体与地形块差量，旧修订不会覆盖新场景。
- 拖动、地形笔画和微移仅做本地预览，提交后保留当前位置；取消、失焦及打开指南／命令窗口恢复未提交动作。属性提交去掉重复预览，保存和试玩等待已提交修改。
- 物件级隐藏、锁定、隔离、重叠选择；场景、机关和分组列表虚拟化。编辑分组可保存、改名、增减成员、独立复制及撤销，不改变原生存在组、角色控制或构建修订。
- 普通频道使用汇总节点、统一色标；有方向的对象引用标出字段及失效目标，可临时显示关联对象。保留 64 位频道精度，特殊开关与怪物门不纳入普通控制图。
- 局部矩形／连续面拉伸：先选裸露面，再拖法线或输入正负层数；保留孔洞、4,096 格及 128 层限制。
- 长按方向键微移：300ms 后每 80ms 重复，全部释放合为一步撤销；同类原版配置批量切换；玩法阵列最多新增 2,000 个物件，默认副本内部关联独立。
- Ctrl+Shift+P 搜索执行命令，Ctrl+F 继续检索离线指南；保留旧自定义键位。更新指南、README 与格式说明。

检查：从暂存源码导出的干净副本独立安装依赖，类型检查和构建通过；通用测试 93 通过、70 项原生测试明确跳过；连接 Steam Build 26249670 时 163 项自动测试全部通过。六组公开示例及三组原版区域相机读取、保存构建回归通过，未修改相机记录逐字节保留，原包及游戏程序校验未变化。

独立界面脚本通过 16 项检查，覆盖分组保存／撤销、锁定、属性单次预览、命令检索及两种分辨率与 150% 页面缩放。100／1,000／5,000 个简化物件和原版多高度关的预热性能基准见 [性能记录](PERFORMANCE.md)，不将代理物件、自动界面或页面缩放当作全机型、人工手感、Windows DPI 或游戏内验收。

安装版和 ZIP 均为 Windows x64，未签名，需要安装原游戏。未启动游戏、部署副本或切换用户存档。游戏内加载、机制操作与通关，以及安装／卸载仍由用户验收。完整循环大地图、多层世界与解锁进度留待 v0.8。

---

# v0.7.8-beta.1

玩法放置优化；本版不包含完整 v0.8 世界编辑与解锁进度改造。

- 统一地形笔刷和矩形的贴面坐标、竖直工作面与半透明预览；一笔松手只提交一步。
- 新增连续裸露面的拉伸／削减，预览实际影响格，支持取消、负坐标和上限检查。旧版大地图基础地形暂不支持面拉伸。
- 新增世界坐标整数格微移：方向键 X/Y，Shift+PageUp/PageDown 调整 Z；每次按键一步撤销，按住不重复提交。
- 新增普通开关／门闸的点选频道关联（L），拒绝怪物门和特殊开关；目标点击不启动物件拖动，右键可取消。
- 新命令纳入改键设置，保留占用新增默认键的旧自定义键位；更新离线指南。

类型检查通过；当前 Steam Build 26249670 的 141 项自动测试全部通过。无游戏的干净源码检查中，74 项通过、67 项原生测试明确跳过，并完成构建。界面手势及游戏内行为仍需用户操作验收；未启动游戏或切换存档。

---

# v0.7.7-beta.1

原生循环边界与角色同步控制，兼容版本 3 工程。

- 关卡设置新增“循环与逻辑边界”：沿用模板或固定整数边界，使用原生 X/Y 循环，Z 不循环。自定义边界不随物件移动扩张；保留原版遮罩。
- 角色属性新增“原生角色控制”：独立、加入现有控制组、多选同步、同步副本及组成员定位。
- 控制以原生 `Guy.turn_order_id` 为依据；同外观可以独立。更换外观与能力预设保留控制身份。
- 独立复制、区域粘贴及部分组成员复制保留副本内部关联；主动拆组同步处理变形石块中的控制身份。删除原锚角色不擅自改组。
- 更新离线指南、搜索内容和用户验收步骤。

本轮检查：类型检查通过；当前 Steam Build 26249670 的 133 项自动测试全部通过，无跳过。六组公开示例重新生成、读取并构建；原版循环关和显式同步关未修改时实体数据逐字节保留。检查前后原包和游戏程序未变化。

干净源码在不连接原游戏的环境下完成类型检查、构建及通用测试（66 通过、67 项原生集成测试明确跳过）；未使用个人工作区。

本轮没有启动游戏或完成界面、安装卸载及游戏内验收。循环边界穿越、同时行动、遇阻、衣柜／变形和存在状态等需用户在专用测试战役中确认。下载需要已安装原游戏；可执行文件未签名。

---

## v0.7.6-beta.1（历史记录）

首次公开测试版：Windows x64 安装版与免安装 ZIP，MIT 开源。

- 新增 Steam 默认库和额外游戏库发现、首次连接页、目录检查、手动选择与位置记忆。
- 新增工作区位置设置、首次试玩副本空间估算与不足空间拦截。
- 构建不再依赖个人工作区；示例通过设计描述从用户的本机原游戏生成。
- 原生结构和游戏版本分开显示，旧工程来源不匹配时保留原文件并解释原因。
- 保留 3D 编辑、图形素材库、最近使用、地形矩形、多选撤销、机关关联、主画布镜头编辑及离线指南。

需要已安装 Steam 版原游戏，包内无原游戏素材。安装程序与 exe 未签名。下载 Setup.exe 或 x64.zip；GitHub 的 Source code 压缩包供开发者使用。

自动检查针对 Build 26249670；检查结果见发布说明。未进行本次界面操作、安装卸载实测或游戏内机制／通关验收。区域导航候选不等同于原生最终镜头判定；不支持旧工程跨游戏版本自动迁移。

## 本次检查

- 类型检查通过。对本机当前原游戏执行 119 项自动测试，119 通过、0 失败、0 跳过。
- 从 Git 暂存内容导出的干净源码完成依赖安装、类型检查和通用测试：62 通过、57 项原生测试明确跳过、0 失败；该副本未设置原游戏路径，也没有个人工作区。
- 六组公开示例均可从当前游戏生成、保存读取并构建；三组原生区域相机在未修改时保持实体数据逐字节一致。
- 空白关及五种原生相机对象可构建；代表性角色、哥布林、龙和地面网格解析通过；检查前后原游戏源包与程序哈希保持一致。
