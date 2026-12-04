import {aiArtifacts,aiBeamColors,aiHeroPresets,aiLevelBatchFormat,aiLevelFormat,aiLevelVersion,aiLegacyLevelVersion,aiObjectFields,aiSpawnTargets,aiWardrobeEquipment,aiWardrobeRoles,type AiLevel,type AiLayer} from './ai-level';
import type {EditorLanguage} from './language';
import {waterGridCellLimit} from './water-edit';

export const aiPromptIds=['reference','basics','cooperation','optics'] as const;
export const aiPromptLevelLimit=20;
export type AiPromptId=typeof aiPromptIds[number];
export type AiPromptContent='prompt'|'example';

const base={format:aiLevelFormat,version:aiLegacyLevelVersion} as const;
const basics={
  ...base,name:'一石开门',grid:['....##','......','##.###','##.###'],channels:{amber:'#E5A33B'},
  objects:[{type:'hero',role:'warrior',at:[0,1]},{type:'rock',at:[1,1]},
    {type:'switch',channel:'amber',at:[2,1]},{type:'gate',channel:'amber',at:[4,1]},{type:'exit',at:[5,1]}],
} satisfies AiLevel;
const cooperation={
  ...base,name:'两边一起走',grid:['......','#####.','......','######'],channels:{jade:'#45B9A3'},
  objects:[{type:'hero',role:'warrior',group:'pair',at:[1,0]},{type:'hero',role:'warrior',group:'pair',at:[1,2]},
    {type:'rock',at:[2,0]},{type:'switch',channel:'jade',at:[4,0]},
    {type:'gate',channel:'jade',at:[3,2]},{type:'exit',at:[4,2]}],
} satisfies AiLevel;
const optics={
  ...base,name:'折转红光',grid:['.......','.......','.......','####.##','.......'],channels:{jade:'#45B9A3'},
  objects:[{type:'hero',role:'moonman',at:[1,2]},{type:'gem',at:[1,1]},
    {type:'gem_slot',at:[2,2]},{type:'beam',color:'red',facing:'E',at:[1,0]},
    {type:'mirror',facing:'S',at:[4,0]},{type:'gate',channel:'jade',at:[4,3]},{type:'exit',at:[4,4]}],
} satisfies AiLevel;

export const aiPromptExamples:Record<AiPromptId,Extract<AiLevel,{version:1|2}>>={reference:basics,basics,cooperation,optics};
export const aiPromptNames:Record<AiPromptId,string>={reference:'完整规范',basics:'基础推块',cooperation:'角色多控',optics:'光束与镜面'};

const variants = {
  'zh-CN':{
    objective:{reference:'设计可独立游玩的《沉星之序》立体谜题。',basics:'设计短小的推块谜题。让战士推动石块压住开关，经过门闸到达出口。',cooperation:'设计强调多人合作的谜题。每关至少有两个同组角色，也可以加入独立角色，利用切换和各自的能力。',optics:'设计强调宝石供电与光束反射的谜题。每关至少用到发射器、宝石、宝石槽与一个水平镜面。'},
    titles:{reference:'完整规范示例',basics:basics.name,cooperation:cooperation.name,optics:optics.name},
    examples:'下面的 JSON 演示可导入的结构。通关路线需要另行验证，请根据设计目标生成自己的布局。',
    rules:[
      "每关必填 name（1–100 字）、size（[宽,高]）、layers（地形和水面层）和 objects（物件数组）。有门闸或开关时加 channels。输出纯 JSON。",
      '可用 splitScreen 启用按房间切换的规则分屏。例如 "splitScreen":{"size":[6,6],"origin":[0,0]}。size 是每屏的 [宽,高]，每项 1–512；origin 是一个房间左上格的 [列,行]，默认 [0,0]，可写负数。网格沿两个方向重复。margins 可选，默认 [0,0]。省略 splitScreen 时使用单屏。',
      '分屏房间决定宝石槽与发射器的供能归属。需要同一宝石供能的对象，应按 splitScreen 网格放在同一房间及同一楼层。可选 floors 如 {"groundZ":0,"underground":{"boundaryZ":-2,"baseZ":-10}}，表示 Z 低于 -2 是地下，地下取景基准为 -10。sky 的 boundaryZ 表示高于该值时属于天空。避免把关键物件放在楼层分界的准确 Z 上。',
      'wrapping 可省略或写 false（不循环），写 true 则使地图 X/Y 首尾相接，范围使用整个地图的宽高，Z 不循环。需要精确环绕范围时，可写 "wrapping":{"origin":[0,0,-1],"size":[24,24,8]}。origin 是循环范围左上格的 [列,行,最低 Z]，size 是 [宽,高,Z 格数]。和分屏同时使用时，建议起点落在房间网格上，宽高为每屏宽高的整数倍。',
      '非循环关也可用 bounds 指定精确逻辑边界，采用同样的 origin 和 size。bounds 可与布尔值 wrapping 一起使用，但不能与 wrapping 边界对象并用。逻辑范围的 X/Y 各不超过 512 格、Z 不超过 128 格，总计不超过 100 万格。改写原版导出时，保留已有的边界和循环参数。',
      'timing 可选，控制全关玩法时序。例如 "timing":{"skipInterval":0.15,"lilyInterval":0.25}。skipInterval、lilyInterval、roverInterval 分别是飞石、荷叶、小推车的移动间隔（秒）；fallingRate 是下落速率倍率。四项允许 0.01–10。lilyStart 是荷叶起动延迟（秒），允许 0–10。省略的字段使用模板默认值。',
      "可选 terrainColors。floor 设置顶面颜色，wall 设置侧面颜色。cells 可逐格覆盖，例如 {\"at\":[0,1,2],\"surface\":\"floor\",\"color\":\"#6189A8\"}，at 中的 2 是已有体素的顶面高度，颜色使用 #RRGGBB。",
      "size 的宽和高都是正整数。layers 中每个整数 Z 只写一次。solid 和 water 可各写一个或都写，均为与 size 同宽高的字符串行。solid 中 # 表示一格实体，顶面位于该层 Z、底面位于 Z-1；. 留空。可以跳过空层，编辑器按图生成地形。",
      'v3 不会自动铺底板或围墙。例：角色站在 [2,1,0] 时，在 z:0 的 solid 第 1 行、第 2 列写 #（从 0 数起），或明确安排同高度的可站立地板；同格的 z:1 若为 #，实体会占据角色站立上方的一格。墙体沿 Z 多层堆叠时，逐层写 #。',
      "objects 数组每项用 type 和 at:[列,行,Z]。从左上角 [0,0] 向右、向下增加；Z 越大越高，物件可用小数 Z。只用 at 的第三项设置摆放高度，请勿添加 height 字段。重叠物件使用相同坐标，逐条填写，各自的参数保留。",
      '编辑现有导出时，保留可选的 origin:[原生X,原生Y]。它指定 [0,0] 的原生位置。物件可用 offset:[横向,纵向] 精确定位，正值向右和向下，每项范围 -0.5 至 0.5。使用 slot 时省略 offset。',
      '列、行必须是地图内的整数，Z 的绝对值小于 9999。小数 Z 与地面之间可能有落差。重叠可以导入，碰撞、上下支撑和机关能否使用要按游戏规则确认。',
      `water 中 . 为干格，~ 为静水，N/E/S/W 为向北/东/南/西流动的水格。每个 Z 的非干格外接矩形面积最多 ${waterGridCellLimit} 格。lily 为荷叶；加 fixed: true 固定。穿越水域时明确设计角色的落点与支撑。`,
      'lily 可设 movingDirection 为 N/E/S/W，省略时不指定方向。多个荷叶共用相同的 movementGroup 文字即可进入原生同组移动规则。改写导出关卡时保留原有移动组。',
      "gate.facing 是开合方向，可用 N/E/S/W/UP/DOWN，省略为 DOWN。inverted 独立控制开关反向响应。",
      "beam 和 switch 可同时加 scale: 0.5 与 slot: NW/NE/SW/SE，格内 XY 依次为 (0.25,0.25)、(0.75,0.25)、(0.25,0.75)、(0.75,0.75)。每个物件写一条。",
      'hero 必填 role，可选 group。每个未填 group 的角色独立控制，即使同职业也如此。相同 group 才一起收到动作，遇阻、攻击和运动按游戏规则。不同组在游戏中可切换。角色出现的先后决定初始选择和切换顺序。',
      '职业使用下列代号。warrior 连推石块，thief 拉动可拉物件，wizard 原生传送，cleric 提供保护，bard 魅惑，druid 石化与还原，trader / castaway 单推，moonman 拾取和放下宝石。queen-warrior、queen-trader、queen-thief 分别选择女王的连推、单推和拉动预设。传送、保护与魅惑遵循游戏的限制，不假设它们能对任意目标生效。',
      `wardrobe 是职业与装备衣柜。只填 role（${Object.keys(aiWardrobeRoles).join('、')}）或 equipment（${Object.keys(aiWardrobeEquipment).join('、')}）其中一项。可选 facing 为 N/E/S/W，默认 E。按原版衣柜规则更换职业或装备，给入口前留出可站立空间。`,
      'cart 是小推车。可选 facing 为 N/E/S/W，默认 E，并可用 mirrorable: true 选择可镜像推车。推车的行进与碰撞由原版规则决定。',
      `artifact 是可拾取的神器，必填 kind（${Object.keys(aiArtifacts).join('、')}，分别为短杖、项环和三棱镜）。沿用原版神器能力，三棱镜使用默认的红、橙、黄、绿轮换范围。`,
      'rock 为普通石块，crystal 可参与魔镜交换。至少放一个 hero。exit 为原生出口，可按设计放置多个，每个出口使用独立的物件条目。可试玩的关卡至少放一个出口，草稿可省略。只使用列表里的物件类型。',
      'exit 默认打开且启用。initialOpen: false 表示初始关闭。state 可为 enabled、broken_soft 或 broken_hard。普通通关出口省略这两项。',
      'exit 可用 appearance: "boat" 作为船形出口，facing 可选 N/E/S/W，默认 E。把 at 放在角色能站立的码头格，抵达后使用标准通关判定。',
      'checkpoint 是关内存档点，角色踩到后可使用游戏的重置操作回到检查点。主点可设 id，附属点用 secondaryTo 引用主点的 id。hidden: true 隐藏提示。原版检查点导出时保留位置和主附关系，统一采用踩格触发。',
      'rock 和 crystal 可以用 color 设置外观颜色，格式为 #RRGGBB，例如 {"type":"crystal","at":[2,1,0],"color":"#44AADD"}。省略时沿用原版预设颜色。',
      'tree 是给德鲁伊设计谜题用的玩法树木。可用 {"type":"tree","at":[2,1,0]} 放置，搭配 role 为 druid 的角色，按原版规则设计树木石化与石块还原路线。需要树根栅栏时，为树填写 id，在竖直 fence 的 rootOf 中引用该 id。',
      'skipping_stone 是飞石。mirrorable: true 选可镜像飞石。speed 可为 normal（默认）、fast 或 slow；color 可填 #RRGGBB。改写导出关卡时保留已有的 flipTarget: true，它对应飞石的原生 FLIPPING_TARGET 标志。给飞石留出足够水面与落点。',
      'rock、crystal 和 skipping_stone 可保留已有文件中的 noRubble: true，表示碎裂时不生成原生碎片。普通物件可省略。',
      'elevator 是一整套升降平台和上下端。at 指下端格及整数 Z，topZ 是同一列和行的上端整数 Z，必须更高。start 可选 bottom（默认）或 top，secondsPerSquare 可填正数来控制每格时间，facing 为 N/E/S/W（默认 E）。请留空井道并安排两端可进出的地面。',
      'teleporter 必填 id 和 target。target 引用本关另一个 teleporter 的 id 或 teleport_target 落点的 id。单向只连一边，双向要两个传送器互填 target。mode 为 small（默认）或 fast_travel；facing 为 N/E/S/W（默认 E），enabled 范围 0–1（默认 1），discovered 默认 true。teleport_target 只需 at 和 id。',
      `spawner 必填 id 和 target。target 指向地图中已有并带 id 的物件，用于生成或复位，常与物件同格。每个目标绑定一个生成器。可引用的类型有 ${[...aiSpawnTargets].join('、')}。activator 的 spawners 是 1–16 个不同的生成器 ID。可选 facing（默认 E）和 discovered（默认 true）。整张图的物件 id 必须唯一，引用只在本关内生效。`,
      'monster_gate 是原生怪物门闸，使用原生怪物房间判定。可设 facing 和 inverted，默认向下开合、非反向。普通 gate 才使用开关频道。',
      'gate 和 switch 必填 channel。channels 是 {"amber":"#E5A33B"} 这样的对象，为每个频道指定 RGB 颜色。group 和 channel 代号用 1–24 个小写字母、数字、下划线或连字符，首字符是字母。门闸高一格。省略 inverted 或设为 false 时，普通门闸默认关闭，同频道普通压力开关全部压下后打开；设为布尔值 true 时，反向响应，同频道普通压力开关全部压下后关门。设计反向门闸时，确认玩家能在关门前离开门口。门闸颜色只用于辨认频道，红色开启光束也可打开门闸。',
      'gate 和 monster_gate 可用 initialOpen: true 指定初始打开。门闸默认一格高；已有文件中的 gateHeight: 1.5 按 1 格处理。改写导出的关卡时保留已有的 zeroChannel，它指定哪个 channels 代号对应原生 0 号频道。',
      'fence 是竖直阻挡栅栏。以 at 指定地面格，以 edge 指定格边：N 上边、E 右边、S 下边、W 左边。可以与该格内的物件共存。例如右格的 W 和左格的 E 是同一条边。',
      'floor_fence 是水平栅栏薄地板，铺满一格。at:[列,行,Z] 是格子中心和表面高度。可架在没有实体体素的格子上，放在它上面的物件可写同一个坐标。可选 facing 为 N、E、S 或 W，默认 E。',
      '两类栅栏均可保留已有文件中的 blocking 和 blocksFlatAbove 布尔值。只需普通栅栏或薄地板时省略这两个字段。使用标准外观。',
      'gem 是宝石，gem_slot 是宝石插槽。空插槽单独放置；开场已放入宝石时，在同一个 at 分别写一条 gem_slot 和一条 gem。供电范围由原版规则决定。beam 必填 color 与 facing。水平四个正向 N、E、S、W 分别指向地图上、右、下、左。UP 和 DOWN 表示沿 Z 竖直向上和向下发射。',
      '光束颜色与原生能力：red 开门，green 穿透，yellow 粉碎，orange 加倍，light_blue 强力，purple 端点，multicolor 改变效果，white 宝石，blue 挤压。只有原生规则允许的光束目标、角色和物件才能产生相应效果。',
      '镜子分为 mirror（普通镜）、magic_mirror（魔法镜）和 mirrorable_mirror（可镜像镜）。可镜像镜可被镜像交换。三种镜子均必填 facing。水平镜面在网格上沿对角线摆放，N 表示镜面朝北与东，E 朝东与南，S 朝南与西，W 朝西与北。从反射面入射的水平光束可转向相邻轴；可加 rotate45: true 按原生角度再转 45°，使反射面分别朝 N、E、S、W 的正向。reflection 可设 horizontal（默认，水平）、up（向上）或 down（向下）。可镜像镜仅支持 horizontal 和 up。魔法镜可进行原生镜像交换。设计时试玩确认光束和镜面反射关系。',
      'goblin 和 dragon 必填初始 facing。哥布林威胁邻近角色，敌对龙按朝向使用原生喷火规则。考虑怪物触发距离和安全路线，避免把角色放到无法逃脱的位置。',
      '在输出前逐关检查行宽、行数、坐标、角色支撑、频道引用和出口。在修改导入错误时，按 $.levels[i].objects[j] 这样的路径只修对应内容，最后重新输出完整 JSON。',
    ],
  },
  en:{
    objective:{reference:'Design standalone three-dimensional puzzles for Order of the Sinking Star.',basics:'Design short block-pushing puzzles. A warrior pushes a rock onto a pressure switch, passes the gate, and reaches the exit.',cooperation:'Design cooperative puzzles. Each level uses at least two characters in the same control group. An independent character may add a reason to switch groups.',optics:'Design puzzles around gem power and beam reflection. Include an emitter, a gem, a gem slot, and a horizontal-reflecting mirror in each level.'},
    titles:{reference:'Format example',basics:'One Rock Opens the Gate',cooperation:'Move Together',optics:'Bending Red Light'},
    examples:'This JSON shows an importable structure. Verify playability separately and create your own layout for the requested puzzle.',
    rules:[
      "Each level requires name (1–100 characters), size ([width,height]), layers (terrain and water), and objects. Define channels for gates and switches. Output raw JSON only.",
      'Optional splitScreen enables room-by-room camera switching. Example: "splitScreen":{"size":[6,6],"origin":[0,0]}. size is [room width,room height], each 1–512. origin is the top-left cell of one room in [column,row], defaults to [0,0], and may be negative. The grid repeats in both directions. Optional margins defaults to [0,0]. Omit splitScreen for a single screen.',
      'Split-screen rooms determine gem socket and beam emitter power membership. Place objects sharing gem power in the same grid room and on the same floor. Optional floors can be {"groundZ":0,"underground":{"boundaryZ":-2,"baseZ":-10}}, placing positions below -2 on the underground floor with a framing reference of -10. sky uses positions above its boundaryZ. Avoid placing key objects at an exact floor boundary.',
      'wrapping defaults to false. Set it to true to connect opposite X/Y edges at the full map width and height. Z never wraps. Use "wrapping":{"origin":[0,0,-1],"size":[24,24,8]} for exact bounds. origin is the top-left cell and lowest Z, as [column,row,minZ]. size is [width,height,Z cells]. With splitScreen, align loop bounds to whole rooms.',
      'Use bounds with the same origin and size to specify exact logical extents for a non-wrapping level. bounds can accompany a boolean wrapping but cannot accompany a wrapping object. Logical extents support up to 512 cells on each X/Y axis, 128 on Z, and 1,000,000 total. Preserve existing bounds and loop parameters when editing a native conversion.',
      'Optional timing controls level-wide gameplay timing. Example: "timing":{"skipInterval":0.15,"lilyInterval":0.25}. skipInterval, lilyInterval, and roverInterval set movement intervals in seconds for skipping stones, lily pads, and carts. fallingRate is a speed multiplier. These four accept 0.01–10. lilyStart is the lily-pad start delay in seconds and accepts 0–10. Omitted fields use the template defaults.',
      "Optional terrainColors defines floor (top) and wall (sides) colors. Use cells to repaint existing voxels, such as {\"at\":[0,1,2],\"surface\":\"floor\",\"color\":\"#6189A8\"}. Use the voxel's top Z and #RRGGBB colors.",
      "Use positive integers for both dimensions in size. List each used integer Z once in layers. Each layer may have solid and/or water, with string rows matching size. In solid, # is one solid voxel with top Z and bottom Z-1; . is empty. Height layers may be skipped. The editor follows the authored terrain.",
      'Version 3 adds no automatic ground or border. To support a hero at [2,1,0], put # in row 1, column 2 of solid at z:0 (zero-based), or explicitly use a walkable floor at the same height. A # at z:1 in the same cell occupies the space directly above that surface. Stack walls by writing # at each intended Z.',
      "Each entry in objects has type and at:[column,row,Z]. Count columns to the right and rows downward from [0,0]. Z increases upward and may be fractional for objects. Set placement elevation using the third value in at and omit the height field. Write one entry per object even when positions exactly overlap.",
      'When editing a converted level, preserve optional origin:[nativeX,nativeY], the native position of [0,0]. For exact placement, offset:[right,down] shifts an object within its cell. Each component ranges from -0.5 to 0.5. Omit offset when using slot.',
      'Columns and rows must be in-bounds integers. The absolute value of Z must be less than 9999. Check support below fractional positions. Overlapping objects can be imported. Native collisions, support and mechanism behavior still apply.',
      `In water, . is dry, ~ is still water, and N/E/S/W are north/east/south/west currents. The bounding rectangle of wet cells at each Z may cover up to ${waterGridCellLimit} cells. Add a lily for a lily pad and set fixed: true to anchor it. Define safe landing and support when crossing water.`,
      'A lily may specify movingDirection as N/E/S/W. Omit it to leave the direction unspecified. Give lily pads the same movementGroup text to use the native group movement rules. Preserve existing movement groups when editing a conversion.',
      "gate.facing selects the opening direction: N, E, S, W, UP, or DOWN. Default: DOWN. inverted independently reverses the response to pressure switches.",
      "A beam or switch may use scale: 0.5 together with slot: NW, NE, SW, or SE. These are the (0.25,0.25), (0.75,0.25), (0.25,0.75), and (0.75,0.75) offsets within a cell. Include one entry per object.",
      'A hero requires role and may specify group. Each hero with no group is independent even if another has the same role. Identical groups receive actions together, with movement, blocking, and threats resolved by the game. Different groups can be selected in game. The order of heroes in objects defines the starting selection and order.',
      'Native roles: warrior pushes multiple blocks, thief pulls eligible objects, wizard teleports, cleric protects, bard charms, druid transmutes and restores, trader / castaway push one block, and moonman picks up and puts down gems. queen-warrior, queen-trader, and queen-thief select the Queen’s multiple-push, single-push, and pull presets. Native restrictions still apply to abilities and targets.',
      `A wardrobe changes a character’s role or equipment under native wardrobe rules. Specify exactly one of role (${Object.keys(aiWardrobeRoles).join(', ')}) and equipment (${Object.keys(aiWardrobeEquipment).join(', ')}). Optional facing accepts N/E/S/W and defaults to E. Leave walkable space in front of it.`,
      'A cart uses the game’s movement and collision rules. Optional facing accepts N/E/S/W and defaults to E. Set mirrorable: true to use the native mirrorable cart.',
      `An artifact is a collectible and requires kind (${Object.keys(aiArtifacts).join(', ')}, for the Displacer Rod, Torc, or Prism). Each uses its native abilities. The Prism uses its default red, orange, yellow, and green cycle.`,
      'rock is a standard pushable rock and crystal can take part in magic mirroring. Add at least one hero. Use a separate exit entry for each native exit the design needs. A playable level needs at least one exit. Drafts may omit exits. Use only listed object types.',
      'An exit starts open and enabled by default. Optional initialOpen: false starts it closed. state accepts enabled, broken_soft, or broken_hard. Omit both fields for a normal exit.',
      'Use appearance: "boat" for a boat-shaped exit. Optional facing accepts N/E/S/W and defaults to E. Place it on a walkable dock cell. Reaching it uses the standard level completion rule.',
      'A checkpoint is a local reset point activated by a character stepping on it. Give a primary checkpoint an id when using secondary checkpoints, and set secondaryTo on each secondary to the primary id. hidden: true hides the marker. Native conversions carry over checkpoint positions and links and use the same step-on trigger.',
      'For rock and crystal, optional color sets the appearance using #RRGGBB, for example {"type":"crystal","at":[2,1,0],"color":"#44AADD"}. Omit it to keep the native preset color.',
      'Place a gameplay tree with {"type":"tree","at":[2,1,0]}. Pair it with a druid for puzzles about turning trees to stone and restoring blocks to trees under the native rules. For a root barrier, give the tree an id and reference it in rootOf on a vertical fence.',
      'Use skipping_stone for a skipping stone. Set mirrorable: true for the mirrorable version. speed is normal (default), fast, or slow. Optional color is #RRGGBB. Preserve flipTarget: true when editing a conversion. It represents the native FLIPPING_TARGET flag. Allow water space and landing points.',
      'rock, crystal, and skipping_stone can preserve an existing noRubble: true flag to suppress native rubble. Omit it for ordinary objects.',
      'One elevator entry builds a platform and both endpoints. at gives the lower endpoint and integer Z. topZ is a higher integer Z in the same column and row. start is bottom (default) or top. secondsPerSquare is an optional positive travel time per cell. facing is N/E/S/W and defaults to E. Leave a clear shaft and give both landings access.',
      'A teleporter requires id and target. target is the id of another teleporter or a teleport_target in that level. Use reciprocal targets for a two-way pair. mode is small (default) or fast_travel. facing defaults to E, enabled ranges from 0 to 1 (default 1), and discovered defaults to true. A teleport_target requires at and id.',
      `A spawner requires id and target. It spawns or resets the named object already listed in the level, commonly in the same cell. An object has one spawner. Supported target types: ${[...aiSpawnTargets].join(', ')}. An activator lists 1–16 distinct spawner IDs in spawners. Optional facing defaults to E and discovered defaults to true. Use unique object ids; references stay within the level.`,
      'monster_gate uses the native monster-room condition. It accepts facing (default DOWN) and inverted. Only ordinary gates use switch channels.',
      'gate and switch require channel. Define every channel and its RGB color in channels, e.g. {"amber":"#E5A33B"}. Group and channel names use 1–24 lowercase letters, digits, underscores or hyphens, starting with a letter. A gate is one unit high. By default (inverted omitted or false), the gate starts closed and opens when all linked ordinary pressure switches are held down. Set inverted to the boolean true to reverse the response: pressing all linked ordinary switches closes the gate. Leave room for the player to clear the gate before closing it. Channel color is visual. The native red Open beam can also open gates.',
      'gate and monster_gate accept initialOpen: true to start open. The standard height is one cell. Existing gateHeight: 1.5 is converted to 1. Preserve zeroChannel in converted levels when present. It identifies the channels key assigned to native channel 0.',
      'fence is a vertical blocking fence. Use at for its floor cell and edge for its boundary: N top, E right, S bottom, or W left. A left cell’s E edge and its right neighbor’s W edge are the same edge.',
      'floor_fence is a horizontal grate that covers a cell. at:[column,row,Z] specifies the cell center and surface height. It can span a cell with no solid voxel. Objects placed on it can use the same coordinates. Optional facing accepts N, E, S, or W and defaults to E.',
      'Both fence types accept optional boolean blocking and blocksFlatAbove from existing levels. Omit them for a standard fence or grate. Both use the standard appearance.',
      'gem is a gem and gem_slot its socket. Place a socket by itself to start empty, or use a separate gem entry at the same position to start it loaded. Native rules determine the powered area. A beam requires color and facing. Horizontal cardinal directions are N up the map, E right, S down the map, W left. UP and DOWN fire vertically along Z.',
      'Native beam colors: red Open, green Through, yellow Smash, orange Double, light_blue Strong, purple Endpoint, multicolor Alter, white Gem, blue Squeeze. Use these effects with appropriate native targets and characters.',
      'The three mirror types are mirror (plain), magic_mirror (magic), and mirrorable_mirror (can itself be exchanged by magic mirroring). All require facing. A mirror is diagonal on the horizontal grid: N faces north and east, E east and south, S south and west, W west and north. Horizontal beams can turn between those two sides when they hit the reflective face. Set rotate45: true to turn the native mirror pose by another 45°, bringing the reflecting side around to face the named cardinal direction. Set reflection to horizontal (default), up, or down. A mirrorable_mirror supports horizontal and up. A magic mirror also supports native mirroring exchanges. Playtest paths designed around beam reflection.',
      'A goblin or dragon requires its initial facing. Goblins threaten nearby characters. Hostile dragons breathe in their native facing direction. Leave a safe route and avoid immediately trapping the starting characters.',
      'Before output, check positions, control groups, goals, and mechanism dependencies. For a playable puzzle, ensure the required exits are reachable under the original game rules and avoid irrecoverable pushes into corners.',
    ],
  },
} as const;

export function validAiPromptCount(count:unknown):count is number {
  return typeof count==='number'&&Number.isInteger(count)&&count>=1&&count<=aiPromptLevelLimit;
}

export function aiPromptMaterial(language:EditorLanguage,id:AiPromptId,kind:AiPromptContent,count=1,diagonal=false) {
  const locale=variants[language];
  const single=count===1;
  function exampleFor(template:AiPromptId):Extract<AiLevel,{version:3}>{
    const source=aiPromptExamples[template],width=source.grid[0].length,height=source.grid.length;
    const floor=source.grid.map(row=>'#'.repeat(row.length)),walls=[...source.grid];
    const layers:AiLayer[]=[{z:0,solid:floor},{z:1,solid:walls}];
    const objects:AiLevel['objects']=source.objects.map(object=>({...object,at:[object.at[0],object.at[1],0]}));
    const spatial:Extract<AiLevel,{version:3}>={format:aiLevelFormat,version:aiLevelVersion,name:locale.titles[template],size:[width,height],layers,objects,channels:source.channels};
    if(template==='reference'){
      const rock=objects.find(object=>object.type==='rock');
      if(rock?.type==='rock')rock.color='#B86A46';
      layers.unshift({z:-1,water:['......','......','......','~E....']});
      floor[3]='..####';
      walls[3]='..####';
      objects.push({type:'fence',at:[0,1,0],edge:'W'},{type:'floor_fence',at:[1,3,0],facing:'N'},{type:'lily',at:[0,3,-1]},{type:'gate',at:[4,1,0],channel:'amber',facing:'E'},{type:'switch',at:[2,1,0],channel:'amber',scale:0.5,slot:'NW'});
      objects.push({type:'wardrobe',at:[3,0,0],role:'thief',facing:'S'},{type:'wardrobe',at:[4,3,1],equipment:'wand',facing:'W'},
        {type:'cart',at:[2,2,0],facing:'N',mirrorable:true},{type:'gem_slot',at:[1,0,0]},
        {type:'artifact',at:[3,2,1],kind:'prism'});
      objects.push(
        {type:'skipping_stone',id:'stone_a',at:[0,3,-1],mirrorable:true},
        {type:'skipping_stone',id:'stone_b',at:[1,3,0],speed:'fast'},
        {type:'spawner',id:'reset_a',at:[0,3,-1],target:'stone_a'},
        {type:'spawner',id:'reset_b',at:[1,3,0],target:'stone_b'},
        {type:'activator',at:[3,1,0],spawners:['reset_a','reset_b']},
        {type:'elevator',at:[5,1,0],topZ:2,secondsPerSquare:.1},
        {type:'teleporter',id:'pad',at:[0,0,0],target:'landing'},
        {type:'teleport_target',id:'landing',at:[2,0,0]},
        {type:'monster_gate',at:[0,2,1]},
        {type:'beam',color:'red',facing:'UP',at:[4,2,1]},
        {type:'beam',color:'green',facing:'DOWN',at:[5,2,1]},
        {type:'hero',role:'druid',at:[5,0,1]},
        {type:'tree',id:'oak',at:[4,0,1]},
        {type:'fence',edge:'W',rootOf:'oak',at:[4,0,1]},
      );
      spatial.terrainColors={floor:'#D6DAD6',wall:'#6B8795',cells:[{at:[1,0,0],surface:'floor',color:'#A9C2D6'}]};
    }
    if(template==='optics'){
      spatial.splitScreen={size:[5,5]};
      objects.push(
      {type:'mirror',at:[5,1,0],facing:'E',rotate45:true},
      {type:'magic_mirror',at:[6,1,0],facing:'N',reflection:'down'},
      {type:'mirrorable_mirror',at:[5,2,0],facing:'W',reflection:'up'},
      );
    }
    return spatial;
  }
  const exampleLevel=exampleFor(id);
  if(diagonal){
    const objects=exampleLevel.objects;
    exampleLevel.objects=objects.some(o=>o.type==='beam'&&o.facing!=='UP'&&o.facing!=='DOWN')?objects.map(o=>o.type==='beam'&&o.facing!=='UP'&&o.facing!=='DOWN'?{...o,facing:'SE'}:o):
      [...objects,{type:'beam',color:'red',facing:'SE',at:id==='cooperation'?[0,2,0]:[0,0,0]}];
  }
  const extra=id==='cooperation'?'basics':'cooperation';
  const example=JSON.stringify(single?exampleLevel:{format:aiLevelBatchFormat,version:aiLevelVersion,
    levels:[exampleLevel,exampleFor(extra)].map(({format,version,...level})=>level)},null,2);
  if(kind==='example')return example;
  const header=language==='zh-CN'?(single
    ?`生成 1 关。根对象的 format 固定为 ${aiLevelFormat}，version 固定为数值 ${aiLevelVersion}。其余字段直接放在根对象。`
    :`必须正好生成 ${count} 关。把全部关卡写入同一份 JSON 的 levels 数组，数组长度必须为 ${count}。根对象只含 format（${aiLevelBatchFormat}）、version（数值 ${aiLevelVersion}）和 levels。每关可独立游玩，使用自己的名字、布局、频道和控制组，按从易到难排列。下面的两关示例只用于说明结构。`)
    :(single
      ?`Generate 1 level. Put format (${aiLevelFormat}), version (the number ${aiLevelVersion}), and the remaining level fields in the root object.`
      :`Generate exactly ${count} levels. Put all ${count} levels in the levels array of a single JSON document. The root object contains only format (${aiLevelBatchFormat}), version (the number ${aiLevelVersion}), and levels. Make each level independently playable with its own name, layout, channels, and groups. Order the levels from easiest to hardest. The two-level example shows the structure.`);
  const directions=diagonal?[language==='zh-CN'?'仅 beam.facing 也可使用 45° 斜向：NE 右上、NW 左上、SW 左下、SE 右下。镜面和怪物的 facing 仍只用 N、E、S、W；镜面的额外转角用 rotate45。':'Only beam.facing also accepts the 45° diagonals: NE upper right, NW upper left, SW lower left, SE lower right. The facing field for mirrors and monsters still uses N, E, S, and W. Use rotate45 for the additional mirror turn.']:[language==='zh-CN'?'发射器的水平朝向使用四个正向，也可以用 UP 和 DOWN 竖直发射。':'Use cardinal directions for horizontal emitters, or UP and DOWN for vertical emitters.'];
  const fields=Object.entries(aiObjectFields).map(([type,keys])=>'- '+type+(keys.length?': '+keys.join(', '):''));
  const fieldHeading=language==='zh-CN'?'物件字段白名单。每项固定使用 type 和 at。v3 可加本关唯一的 id，其余字段见下表。必填项、取值和默认值见上文。'
    :'Object field allowlist. Each object has type and at. Version 3 also allows a level-local id. Add only the other fields listed for its type. See the rules above for required fields, values and defaults.';
  return [header,locale.objective[id],'',...locale.rules,...directions,'',fieldHeading,...fields,'',`role: ${Object.keys(aiHeroPresets).join(', ')}`,
    `color: ${Object.keys(aiBeamColors).join(', ')}`,'',locale.examples,example].join('\n');
}
