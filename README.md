# Order of the Sinking Star · Level Workshop

**沉星之序 · 关卡工作台**

A fan-made 3D level editor for the Windows version of Order of the Sinking Star. Design a puzzle from scratch, start with a template from the original game, or build an overworld connecting several levels.

面向 Windows 的《沉星之序》（Order of the Sinking Star）非官方 3D 关卡编辑器。你可以从空白场景设计一道谜题，也可以导入原版模板，或制作串联多个小关的大地图。

**Current version v0.14.3** · [Download for Windows](https://github.com/chenyehuan1234/sinking-star-editor/releases/latest) · [Release notes / 更新记录](docs/RELEASE-NOTES.md#v0143--多物件编辑性能与-ai-素材扩展) · [Report an issue](https://github.com/chenyehuan1234/sinking-star-editor/issues)

**当前版本 v0.14.3** · [下载 Windows 版](https://github.com/chenyehuan1234/sinking-star-editor/releases/latest) · [更新记录](docs/RELEASE-NOTES.md#v0143--多物件编辑性能与-ai-素材扩展) · [问题反馈](https://github.com/chenyehuan1234/sinking-star-editor/issues)

## Download and first launch / 下载与首次启动

You need **Windows x64** and a Steam installation of Order of the Sinking Star. The download includes the editor runtime. The editor reads game assets from your local installation.

需要 **Windows x64** 和通过 Steam 安装的《沉星之序》。发行包提供编辑器所需的运行环境，游戏素材从本机安装读取。

1. Under **Assets** on the release page, download the `*-Setup.exe` installer or the `*-x64.zip` portable build. Extract the entire ZIP before opening the editor. Select **Source code** if you need the project sources.<br>
   在发布页的 **Assets** 下载 `*-Setup.exe` 安装版，或下载 `*-x64.zip` 免安装版。使用 ZIP 时完整解压，再打开文件夹里的编辑器。`Source code` 是源码入口。

2. Use `Get-FileHash -Algorithm SHA256` in PowerShell to compare your download with `SHA256SUMS.txt` on the release page. The application is unsigned, so Windows may display an unknown publisher prompt.<br>
   可以用 PowerShell 的 `Get-FileHash -Algorithm SHA256` 核对下载文件和同页 `SHA256SUMS.txt` 里的值。程序目前未签名，Windows 可能提示未知发布者。

3. On launch, the editor checks saved paths and Steam libraries across your drives. If detection fails, select **Choose Game Folder** (「选择游戏文件夹」) and pick the directory containing `sinking_star.exe`.<br>
   启动后，编辑器会检查已连接的目录和 Steam 各磁盘的库。自动检测失败时，点击「选择游戏文件夹」，选中包含 `sinking_star.exe` 的游戏安装目录。

4. A new installation uses the `workspace` folder beside the editor executable by default. Click the gear at the bottom left of the home screen, then **Change Location**. Choose an empty folder and restart the editor. The editor verifies the migration before removing the old workspace.<br>
   新安装默认使用编辑器 EXE 同目录下的 `workspace`。点首页左下角的小齿轮，再点「更换位置」，选择空文件夹并重启编辑器。工作区迁移校验成功后会清理旧目录。

## Build your first level / 做一个小关

1. Open **My Projects** (「我的工程」) and choose **New Single Level** (「新建单关」). For an overworld with multiple level entrances, choose **New Project** (「新建工程」).<br>
   在「我的工程」点「新建单关」。单关适合单独设计一道谜题，需要多个关卡入口时可用「新建工程」。

2. Drag blocks, switches, gates, and an exit from the asset panel. Select an object to set its direction, height, and links in the properties panel. Drag out a rectangular area to place floor or wall tiles in batches.<br>
   从素材栏拖入方块、开关、门闸和出口。选中物件后，在属性面板调整方向、高度和关联。地面与墙体可拖出矩形区域批量铺设。

3. Press `Ctrl+S`. The editor asks where to save a new file. Existing projects save back to their original paths, with a backup created before the first overwrite after adapting to a different game build.<br>
   用 `Ctrl+S` 保存。新文件会询问保存位置。已有工程直接保存到原路径，跨游戏 Build 适配后首次覆盖会保留备份。

4. Choose a playtest scope in the top bar and start the game to check routes and mechanics. From **My Projects**, you can also choose **Temporary Playtest** (「临时试玩」) on a level row.<br>
   在顶栏选择试玩范围，启动游戏检验通路和机关。也可以回到「我的工程」，在小关行上点击「临时试玩」。

Press `F1` to open the built-in guide, `Ctrl+F` to search it, or `Ctrl+Shift+P` to search commands. You can customize shortcuts in the controls settings.

按 `F1` 打开内置指南，或按 `Ctrl+F` 搜索操作说明。`Ctrl+Shift+P` 打开命令搜索，快捷键可在操作设置中调整。

## Editor features / 编辑器功能

| Task / 任务 | What you can do / 工作台支持 |
| --- | --- |
| Design puzzles<br>设计谜题 | Work on a grid across height layers. Place floors, walls, tile-based water flows, characters, and mechanics. Set channels, object links, loop boundaries, and synchronized character controls.<br>整数格与分层编辑、地面和墙体、逐格水流、原生角色与机关、频道和对象关联、循环边界、角色同步控制。 |
| Arrange scenes<br>调整场景 | Preview objects as you drag, sample with a middle click, select and group objects, copy regions, create arrays, and undo or redo edits. Search assets, mark favorites, revisit recent items, and use quick slots.<br>拖放虚像、中键单击取样、多选和分组、区域复制、阵列、撤销与重做。素材支持搜索、收藏、最近使用和快捷槽。 |
| Build an overworld<br>制作大地图 | Place level entrances and set their unlock conditions. Import the original overworld as one project and browse its surface, underground, and sky layers.<br>在自制世界中布置小关入口和解锁条件。完整原版世界可作为一个工程导入，地表、地下与天空可分层浏览。 |
| Set up cameras<br>设置镜头 | Frame shots directly on the canvas. Configure gameplay cameras, regular split-screen layouts, map overviews, and alternate views. [Camera guide in Chinese](docs/CAMERA-SWITCHING.md)<br>在主画布取景，配置普通游玩镜头、规则分屏、总览和辅助视角。 [镜头操作说明](docs/CAMERA-SWITCHING.md) |
| Manage projects<br>管理工程 | Detach project tabs into separate windows. Edit single levels independently or import them into other projects. Recover drafts and export a selected scope as an editable design or a native runtime pack.<br>多工程标签可拖出为独立窗口。支持单关独立编辑及导入其他工程、草稿恢复，以及按范围导出可编辑设计或原生运行包。 |

![Level entrance and properties panel in the editor](docs/screenshots/native-entry-v09.png)

Editing a level entrance in v0.9.

统一工作台的小关入口编辑，摄于 v0.9。

![Browsing the full original overworld in the editor](docs/screenshots/native-world-v09.png)

The original overworld in v0.9.

完整原版世界浏览，摄于 v0.9。

![Camera list and framing controls](docs/screenshots/camera-workbench-alpha8.png)

The camera workspace in v0.9 alpha.8.

镜头工作台，摄于 v0.9 alpha.8。

## AI level import / AI 关卡导入

Use **Import → AI Import** in My Projects or the Level Library. Copy a prompt or JSON example from **AI Level Design** in the built-in guide. Paste the output or choose its JSON file, check the top-down preview, and import it to **Level Library → My Levels**. The editor builds the terrain and water described in the JSON and frames the level with a camera. The prompts include wardrobes, carts, gem sockets, and artifacts.

在「我的工程」或「关卡库」选择「导入 → AI 导入」。可以从内置指南的「AI 设计关卡」复制提示词或 JSON 示例。粘贴结果或选择文件，检查俯视预览后导入「关卡库 → 我的关卡」。编辑器按 JSON 生成地形、水域与镜头。提示词包含衣柜、推车、宝石插槽和神器的写法。

Choose a level count in the prompt library to generate up to 20 levels in a single JSON document. You can preview each level and import them together as separate library entries.

在提示词库可选择让 AI 一次生成 1–20 关。导入整组 JSON 时可逐关预览，一次收录为多个独立关卡条目。

Use the same `at` for objects that share a cell. The prompts list the supported combinations. A gate with `"inverted": true` closes when all linked ordinary pressure switches are pressed.

共格的物件分别写入 `objects`，使用相同的 `at`。支持的组合见提示词。门闸设为 `"inverted": true` 后，在同频道普通压力开关全部压下时关闭。

The v3 format also covers skipping stones, elevators, linked teleporters, spawners and multi-target activators, monster gates, and vertical beam emitters. Use the Full Format Reference prompt for fields and examples.

v3 也可以写飞石和可镜像飞石、升降平台、带目标的传送器、生成器和多目标激活器、怪物门闸、上下发射的光束。具体字段和示例可从提示词库的「完整规范」复制。

**Export Entire Level Group** writes a single AI Level JSON v3 file for the group. Reopen it with AI Import to import the whole batch. The conversion report lists features that need manual restoration. To examine original coordinates and native properties, choose **Level Reference JSON for AI** in **Export and Share** and use the [AI level study guide](docs/AI-LEVEL-STUDY.md).

「导出整组关卡」默认将可转换的关卡集中保存到一份 AI 关卡 JSON v3，可以用「AI 导入」整批打开。转换报告会列出需要手工补回的内容。需要查看原生坐标和属性时，可在「导出与分享」中选择「关卡资料 JSON（供 AI 阅读）」，并参考[关卡资料阅读指南](docs/AI-LEVEL-STUDY.md)。

## Level library and community / 关卡库与社区

- **My Projects** (「我的工程」) shows level groups and individual levels. The project row has preview and temporary playtest buttons for the overworld, and each level has its own buttons. Select levels to add them to your library.<br>
   **我的工程**可展开查看分组和小关。工程行提供大地图预览和临时试玩，每个小关行也有独立入口。可勾选小关加入本机关卡库。

- **Level Library** (「关卡库」) has **My Levels** (「我的关卡」) and **Downloaded** (「已下载」) tabs. Edit a collected level on its own or import it into another project. Use the cube icon to open an interactive 3D preview. Drag with the left mouse button to rotate, hold the middle button to pan, and scroll to zoom.<br>
   **关卡库**分为「我的关卡」和「已下载」。收录的单关可独立编辑，也能导入其他工程。立方体图标打开 3D 弹窗，左键旋转、中键平移、滚轮缩放。

- **Community** (「关卡社区」) in the desktop editor lets you search by work, author, level name, or tag. Download, open a 3D preview, or start a temporary playtest from a single-level listing. Project listings also offer temporary playtesting. The website and desktop editor share the published catalog, with filters, likes, bookmarks, comments, and version history. [Open the community website](https://sinking-star-community-preview.lingxiao-clubhub.workers.dev/)<br>
   **桌面关卡社区**可按作品、作者、关卡名或标签检索。单关列表可直接下载、打开 3D 或临时试玩，工程列表也可临时试玩。桌面与网页共用正式作品目录，支持筛选、点赞、收藏、评论和版本记录。 [打开网页版社区](https://sinking-star-community-preview.lingxiao-clubhub.workers.dev/)

- **Publishing** supports standalone levels and full projects, descriptions, and preset or custom tags. Enter a username when publishing from the desktop editor for the first time. Credentials are encrypted on your PC. Use **My Published Works** (「我的发布」) to update details, release a new version, or take a work down. A project starts with a cover. When the author expands a level group in the desktop community, the editor uploads missing thumbnails for that group. [Community guide and deployment notes in Chinese](community/README.md)<br>
   **发布作品**可选择单关或完整工程，填写简介并添加预设或自定义标签。首次在桌面端发布需填写用户名，登录凭据在本机加密保存。「我的发布」可修改说明、更新版本或下架。工程先传封面，作者在桌面社区展开关卡组时补传该组缺少的缩略图。 [社区使用与部署说明](community/README.md)

## Playtesting and saves / 试玩与存档

The editor runs playtests from a managed copy of the game and verifies its separate save directory before launch. Preparing the copy for the first time or syncing after a game update takes time. The editor reads the original game installation without writing to it.

编辑器从受管游戏副本启动试玩，并在启动前检查副本实际使用的独立存档路径。首次准备或游戏更新后同步副本需要时间。原游戏安装供编辑器只读使用。

A temporary playtest starts with fresh progress and clears that session's progress after the game exits. Regular playtests keep progress in the editor's playtest saves. Check the editor's messages if a game update, missing resource, or save path check blocks launch. The release notes describe which automated and in-game checks were completed. [Save isolation notes in Chinese](docs/PLAYTEST-ISOLATION.md) · [Release notes in Chinese](docs/RELEASE-NOTES.md)

「临时试玩」每次从初始进度开始，游戏退出后清理这次的试玩进度。常规试玩的进度保存在编辑器的试玩存档中。遇到原游戏更新、缺少资源或存档路径校验失败，可在编辑器中查看具体提示。版本的自动检查和游戏内验收范围见发布说明。 [试玩隔离说明](docs/PLAYTEST-ISOLATION.md) · [更新记录](docs/RELEASE-NOTES.md)

## Run and build from source / 从源码运行与构建

Use Node.js 22 or later. Run these commands from the repository root to start the development build.

使用 Node.js 22 或更高版本。在仓库根目录运行以下命令，启动开发版。

```powershell
npm ci
npm start
```

On Windows, run the checks and build the release packages.

在 Windows 上执行检查并打包。

```powershell
npm run typecheck
npm test
npm run package -- --publish never
npm run verify:release
```

Release files are written to `release-public`. General tests run without a game installation. Connect a local Steam installation to run native integration checks. [Project format in Chinese](docs/FORMAT.md) · [Performance notes in Chinese](docs/PERFORMANCE.md)

发行文件生成在 `release-public`。通用检查可在未安装游戏的环境执行。连接本机 Steam 安装后可运行原生集成检查。 [工程格式](docs/FORMAT.md) · [性能记录](docs/PERFORMANCE.md)

## License / 许可

The editor code and original designs in this repository are available under the MIT License. The game and its assets belong to their respective rights holders. This is an independent fan project. [MIT License](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md)

编辑器代码和仓库内的原创设计描述采用 MIT 许可。原游戏及其素材的权利归各自权利人所有。本项目由玩家独立维护，与 Thekla, Inc. 无隶属或授权关系。 [MIT 许可](LICENSE) · [第三方许可](THIRD_PARTY_NOTICES.md)
