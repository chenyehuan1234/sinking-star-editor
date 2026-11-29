# Order of the Sinking Star · Level Workshop

A fan-made 3D level editor for the Windows version of Order of the Sinking Star. Design a puzzle from scratch, start with a template from the original game, or build an overworld connecting several levels.

[Bilingual README / 中英双语说明](README.md) · **English**

**Current version v0.14.3** · [Download for Windows](https://github.com/chenyehuan1234/sinking-star-editor/releases/latest) · [Release notes](docs/RELEASE-NOTES.md#v0143--多物件编辑性能与-ai-素材扩展) · [Report an issue](https://github.com/chenyehuan1234/sinking-star-editor/issues)

## Download and first launch

You need **Windows x64** and a Steam installation of Order of the Sinking Star. The download includes the editor runtime. The editor reads game assets from your local installation.

1. Under **Assets** on the release page, download the `*-Setup.exe` installer or the `*-x64.zip` portable build. Extract the entire ZIP before opening the editor. Select **Source code** if you need the project sources.
2. Use `Get-FileHash -Algorithm SHA256` in PowerShell to compare your download with `SHA256SUMS.txt` on the release page. The application is unsigned, so Windows may display an unknown publisher prompt.
3. On launch, the editor checks saved paths and Steam libraries across your drives. If detection fails, select **Choose Game Folder** (「选择游戏文件夹」) and pick the directory containing `sinking_star.exe`.
4. A new installation uses the `workspace` folder beside the editor executable by default. Click the gear at the bottom left of the home screen, then **Change Location**. Choose an empty folder and restart the editor. The editor verifies the migration before removing the old workspace.

## Build your first level

The menu labels in parentheses match the Chinese interface shown in the screenshots.

1. Open **My Projects** (「我的工程」) and choose **New Single Level** (「新建单关」). For an overworld with multiple level entrances, choose **New Project** (「新建工程」).
2. Drag blocks, switches, gates, and an exit from the asset panel. Select an object to set its direction, height, and links in the properties panel. Drag out a rectangular area to place floor or wall tiles in batches.
3. Press `Ctrl+S`. The editor asks where to save a new file. Existing projects save back to their original paths, with a backup created before the first overwrite after adapting to a different game build.
4. Choose a playtest scope in the top bar and start the game to check routes and mechanics. From **My Projects**, you can also choose **Temporary Playtest** (「临时试玩」) on a level row.

Press `F1` to open the built-in guide, `Ctrl+F` to search it, or `Ctrl+Shift+P` to search commands. You can customize shortcuts in the controls settings.

## Editor features

| Task | What you can do |
| --- | --- |
| Design puzzles | Work on a grid across height layers. Place floors, walls, tile-based water flows, characters, and mechanics. Set channels, object links, loop boundaries, and synchronized character controls. |
| Arrange scenes | Preview objects as you drag, sample with a middle click, select and group objects, copy regions, create arrays, and undo or redo edits. Search assets, mark favorites, revisit recent items, and use quick slots. |
| Build an overworld | Place level entrances and set their unlock conditions. Import the original overworld as one project and browse its surface, underground, and sky layers. |
| Set up cameras | Frame shots directly on the canvas. Configure gameplay cameras, regular split-screen layouts, map overviews, and alternate views. [Camera guide in Chinese](docs/CAMERA-SWITCHING.md) |
| Manage projects | Detach project tabs into separate windows. Edit single levels independently or import them into other projects. Recover drafts and export a selected scope as an editable design or a native runtime pack. |

![Level entrance and properties panel in the editor](docs/screenshots/native-entry-v09.png)

Editing a level entrance in v0.9.

![Browsing the full original overworld in the editor](docs/screenshots/native-world-v09.png)

The original overworld in v0.9.

![Camera list and framing controls](docs/screenshots/camera-workbench-alpha8.png)

The camera workspace in v0.9 alpha.8.

## AI level import

Choose **Import → AI Import** in My Projects or the Level Library. The **AI Level Design** chapter in the built-in guide has prompts and JSON examples for wardrobes, carts, gem sockets, artifacts, and other objects. Paste the result or choose its JSON file, check the top-down preview, and import it to **Level Library → My Levels**. The editor builds the terrain and water described in the JSON and frames the level with a camera.

Use the same `at` for objects that share a cell. The prompts list the supported combinations. A gate with `"inverted": true` closes when all linked ordinary pressure switches are pressed.

Choose a level count in the prompt library to generate up to 20 levels in one JSON document. Preview each level and import them together as separate library entries.

## Level library and community

- **My Projects** (「我的工程」) shows level groups and individual levels. The project row has preview and temporary playtest buttons for the overworld, and each level has its own buttons. Select levels to add them to your library.
- **Level Library** (「关卡库」) has **My Levels** (「我的关卡」) and **Downloaded** (「已下载」) tabs. Edit a collected level on its own or import it into another project. Use the cube icon to open an interactive 3D preview. Drag with the left mouse button to rotate, hold the middle button to pan, and scroll to zoom.
- **Community** (「关卡社区」) in the desktop editor lets you search by work, author, level name, or tag. Download, open a 3D preview, or start a temporary playtest from a single-level listing. Project listings also offer temporary playtesting. The website supports browsing, image previews, and downloads. [Open the community website](https://sinking-star-community-preview.lingxiao-clubhub.workers.dev/)
- **Publishing** supports standalone levels and full projects, descriptions, and preset or custom tags. Enter a username when publishing from the desktop editor for the first time. Credentials are encrypted on your PC. Use **My Published Works** (「我的发布」) to update details, release a new version, or take a work down. A project starts with a cover. When the author expands a level group in the desktop community, the editor uploads missing thumbnails for that group. [Community guide and deployment notes in Chinese](community/README.md)

## Playtesting and saves

The editor runs playtests from a managed copy of the game and verifies its separate save directory before launch. Preparing the copy for the first time or syncing after a game update takes time. The editor reads the original game installation without writing to it.

A temporary playtest starts with fresh progress and clears that session's progress after the game exits. Regular playtests keep progress in the editor's playtest saves. Check the editor's messages if a game update, missing resource, or save path check blocks launch. The release notes describe which automated and in-game checks were completed. [Save isolation notes in Chinese](docs/PLAYTEST-ISOLATION.md) · [Release notes in Chinese](docs/RELEASE-NOTES.md)

## Run and build from source

Use Node.js 22 or later. Run these commands from the repository root to start the development build.

```powershell
npm ci
npm start
```

On Windows, run the checks and build the release packages.

```powershell
npm run typecheck
npm test
npm run package -- --publish never
npm run verify:release
```

Release files are written to `release-public`. General tests run without a game installation. Connect a local Steam installation to run native integration checks. [Project format in Chinese](docs/FORMAT.md) · [Performance notes in Chinese](docs/PERFORMANCE.md)

## License

The editor code and original designs in this repository are available under the MIT License. The game and its assets belong to their respective rights holders. This is an independent fan project. [MIT License](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md)
