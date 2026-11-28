import {aiArtifacts,aiBeamColors,aiHeroPresets,aiLevelBatchFormat,aiLevelFormat,aiLevelLimits,aiLevelVersion,aiLegacyLevelVersion,aiWardrobeEquipment,aiWardrobeRoles,type AiLevel,type AiLayer} from './ai-level';
import type {EditorLanguage} from './language';

export const aiPromptIds=['reference','basics','cooperation','optics'] as const;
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
    objective:{reference:'设计可独立游玩的《沉星之序》立体单屏谜题。',basics:'设计短小的推块谜题。让战士推动石块压住开关，经过门闸到达出口。',cooperation:'设计强调多人合作的谜题。每关至少有两个同组角色，也可以加入独立角色，利用切换和各自的能力。',optics:'设计强调宝石供电与光束反射的谜题。每关至少用到发射器、宝石、宝石槽与一个水平镜面。'},
    titles:{reference:'完整规范示例',basics:basics.name,cooperation:cooperation.name,optics:optics.name},
    examples:'下面是合法布局示例。请根据设计目标生成自己的布局。',
    rules:[
      "每关必填 name（1–100 字）、size（[宽,高]）、layers（地形和水面层）和 objects（物件数组）。有门闸或开关时加 channels。输出纯 JSON。",
      "可选 terrainColors。floor 设置顶面颜色，wall 设置侧面颜色。cells 可逐格覆盖，例如 {\"at\":[0,1,2],\"surface\":\"floor\",\"color\":\"#6189A8\"}，at 中的 2 是已有体素的顶面高度，颜色使用 #RRGGBB。",
      "size 的宽和高都是正整数。layers 中每个整数 Z 只写一次。solid 和 water 可各写一个或都写，均为与 size 同宽高的字符串行。solid 中 # 表示一格实体，顶面位于该层 Z、底面位于 Z-1；. 留空。可以跳过空层，编辑器按图生成地形。",
      "objects 数组每项用 type 和 at:[列,行,Z]。从左上角 [0,0] 向右、向下增加；Z 越大越高，物件可用小数 Z。只用 at 的第三项设置摆放高度，请勿添加 height 字段。重叠物件使用相同坐标，逐条填写，各自的参数保留。",
      "water 中 . 为干格，~ 为静水，N/E/S/W 为向北/东/南/西流动的水格。lily 为荷叶；加 fixed: true 固定。",
      "gate.facing 是开合方向，可用 N/E/S/W/UP/DOWN，省略为 DOWN。inverted 独立控制开关反向响应。",
      "beam 和 switch 可同时加 scale: 0.5 与 slot: NW/NE/SW/SE，格内 XY 依次为 (0.25,0.25)、(0.75,0.25)、(0.25,0.75)、(0.75,0.75)。每个物件写一条。",
      'hero 必填 role，可选 group。每个未填 group 的角色独立控制，即使同职业也如此。相同 group 才一起收到动作，遇阻、攻击和运动按游戏规则。不同组在游戏中可切换。角色出现的先后决定初始选择和切换顺序。',
      '职业使用下列代号。warrior 连推石块，thief 拉动可拉物件，wizard 原生传送，cleric 提供保护，bard 魅惑，druid 石化与还原，trader / castaway 单推，moonman 拾取和放下宝石。queen-warrior、queen-trader、queen-thief 分别选择女王的连推、单推和拉动预设。传送、保护与魅惑遵循游戏的限制，不假设它们能对任意目标生效。',
      `wardrobe 是职业与装备衣柜。只填 role（${Object.keys(aiWardrobeRoles).join('、')}）或 equipment（${Object.keys(aiWardrobeEquipment).join('、')}）其中一项。可选 facing 为 N/E/S/W，默认 E。按原版衣柜规则更换职业或装备，给入口前留出可站立空间。`,
      'cart 是小推车。可选 facing 为 N/E/S/W，默认 E，并可用 mirrorable: true 选择可镜像推车。推车的行进与碰撞由原版规则决定。',
      `artifact 是可拾取的神器，必填 kind（${Object.keys(aiArtifacts).join('、')}，分别为短杖、项环和三棱镜）。沿用原版神器能力，三棱镜使用默认的红、橙、黄、绿轮换范围。`,
      'rock 为普通石块，crystal 可参与魔镜交换。至少放一个 hero。exit 为原生出口，可按设计放置多个，每个出口使用独立的物件条目。可试玩的关卡至少放一个出口，草稿可省略。避免用台阶、飞石、传送器及其它未列出物件。',
      'rock 和 crystal 可以用 color 设置外观颜色，格式为 #RRGGBB，例如 {"type":"crystal","at":[2,1,0],"color":"#44AADD"}。省略时沿用原版预设颜色。',
      'gate 和 switch 必填 channel。channels 是 {"amber":"#E5A33B"} 这样的对象，为每个频道指定 RGB 颜色。group 和 channel 代号用 1–24 个小写字母、数字、下划线或连字符，首字符是字母。门闸高一格。省略 inverted 或设为 false 时，普通门闸默认关闭，同频道普通压力开关全部压下后打开；设为布尔值 true 时，反向响应，同频道普通压力开关全部压下后关门。设计反向门闸时，确认玩家能在关门前离开门口。门闸颜色只用于辨认频道，红色开启光束也可打开门闸。',
      'fence 是竖直阻挡栅栏。以 at 指定地面格，以 edge 指定格边：N 上边、E 右边、S 下边、W 左边。可以与该格内的物件共存。例如右格的 W 和左格的 E 是同一条边。',
      'floor_fence 是水平栅栏薄地板，铺满一格。at:[列,行,Z] 是格子中心和表面高度。可架在没有实体体素的格子上，放在它上面的物件可写同一个坐标。可选 facing 为 N、E、S 或 W，默认 E。',
      'gem 是宝石，gem_slot 是宝石插槽。空插槽单独放置；开场已放入宝石时，在同一个 at 分别写一条 gem_slot 和一条 gem。供电范围由原版规则决定。beam 必填 color 与 facing。所有光束水平发射，四个正向 N、E、S、W 分别指向上、右、下、左。',
      '光束颜色与原生能力：red 开门，green 穿透，yellow 粉碎，orange 加倍，light_blue 强力，purple 端点，multicolor 改变效果，white 宝石，blue 挤压。只有原生规则允许的光束目标、角色和物件才能产生相应效果。',
      '镜子分为 mirror（普通镜）、magic_mirror（魔法镜）和 mirrorable_mirror（可镜像镜）。可镜像镜可被镜像交换。三种镜子均必填 facing。水平镜面在网格上沿对角线摆放，N 表示镜面朝北与东，E 朝东与南，S 朝南与西，W 朝西与北。从反射面入射的水平光束可转向相邻轴；可加 rotate45: true 按原生角度再转 45°，使反射面分别朝 N、E、S、W 的正向。reflection 可设 horizontal（默认，水平）、up（向上）或 down（向下）。可镜像镜仅支持 horizontal 和 up。魔法镜可进行原生镜像交换。设计时试玩确认光束和镜面反射关系。',
      'goblin 和 dragon 必填初始 facing。哥布林威胁邻近角色，敌对龙按朝向使用原生喷火规则。考虑怪物触发距离和安全路线，避免把角色放到无法逃脱的位置。',
      '在输出前检查坐标、角色分组、目标和机关依赖。设计可通关的谜题时，按原版规则构造通往所需出口的路线，避免必须推回死角里的石块。',
    ],
  },
  en:{
    objective:{reference:'Design standalone, three-dimensional single-screen puzzles for Order of the Sinking Star.',basics:'Design short block-pushing puzzles. A warrior pushes a rock onto a pressure switch, passes the gate, and reaches the exit.',cooperation:'Design cooperative puzzles. Each level uses at least two characters in the same control group. An independent character may add a reason to switch groups.',optics:'Design puzzles around gem power and beam reflection. Include an emitter, a gem, a gem slot, and a horizontal-reflecting mirror in each level.'},
    titles:{reference:'Format example',basics:'One Rock Opens the Gate',cooperation:'Move Together',optics:'Bending Red Light'},
    examples:'This example shows a valid layout. Create your own board for the requested puzzle.',
    rules:[
      "Each level requires name (1–100 characters), size ([width,height]), layers (terrain and water), and objects. Define channels for gates and switches. Output raw JSON only.",
      "Optional terrainColors defines floor (top) and wall (sides) colors. Use cells to repaint existing voxels, such as {\"at\":[0,1,2],\"surface\":\"floor\",\"color\":\"#6189A8\"}. Use the voxel's top Z and #RRGGBB colors.",
      "Use positive integers for both dimensions in size. List each used integer Z once in layers. Each layer may have solid and/or water, with string rows matching size. In solid, # is one solid voxel with top Z and bottom Z-1; . is empty. Height layers may be skipped. The editor follows the authored terrain.",
      "Each entry in objects has type and at:[column,row,Z]. Count columns to the right and rows downward from [0,0]. Z increases upward and may be fractional for objects. Set placement elevation using the third value in at and omit the height field. Write one entry per object even when positions exactly overlap.",
      "In water, . is dry, ~ is still water, and N/E/S/W are north/east/south/west currents. Add a lily for a lily pad or set fixed: true to anchor it.",
      "gate.facing selects the opening direction: N, E, S, W, UP, or DOWN. Default: DOWN. inverted independently reverses the response to pressure switches.",
      "A beam or switch may use scale: 0.5 together with slot: NW, NE, SW, or SE. These are the (0.25,0.25), (0.75,0.25), (0.25,0.75), and (0.75,0.75) offsets within a cell. Include one entry per object.",
      'A hero requires role and may specify group. Each hero with no group is independent even if another has the same role. Identical groups receive actions together, with movement, blocking, and threats resolved by the game. Different groups can be selected in game. The order of heroes in objects defines the starting selection and order.',
      'Native roles: warrior pushes multiple blocks, thief pulls eligible objects, wizard teleports, cleric protects, bard charms, druid transmutes and restores, trader / castaway push one block, and moonman picks up and puts down gems. queen-warrior, queen-trader, and queen-thief select the Queen’s multiple-push, single-push, and pull presets. Native restrictions still apply to abilities and targets.',
      `A wardrobe changes a character’s role or equipment under native wardrobe rules. Specify exactly one of role (${Object.keys(aiWardrobeRoles).join(', ')}) and equipment (${Object.keys(aiWardrobeEquipment).join(', ')}). Optional facing accepts N/E/S/W and defaults to E. Leave walkable space in front of it.`,
      'A cart uses the game’s movement and collision rules. Optional facing accepts N/E/S/W and defaults to E. Set mirrorable: true to use the native mirrorable cart.',
      `An artifact is a collectible and requires kind (${Object.keys(aiArtifacts).join(', ')}, for the Displacer Rod, Torc, or Prism). Each uses its native abilities. The Prism uses its default red, orange, yellow, and green cycle.`,
      'rock is a standard pushable rock and crystal can take part in magic mirroring. Add at least one hero. Use a separate exit entry for each native exit the design needs. A playable level needs at least one exit. Drafts may omit exits. Stairs, skipping stones, teleport pads, and unlisted objects are outside this format.',
      'For rock and crystal, optional color sets the appearance using #RRGGBB, for example {"type":"crystal","at":[2,1,0],"color":"#44AADD"}. Omit it to keep the native preset color.',
      'gate and switch require channel. Define every channel and its RGB color in channels, e.g. {"amber":"#E5A33B"}. Group and channel names use 1–24 lowercase letters, digits, underscores or hyphens, starting with a letter. A gate is one unit high. By default (inverted omitted or false), the gate starts closed and opens when all linked ordinary pressure switches are held down. Set inverted to the boolean true to reverse the response: pressing all linked ordinary switches closes the gate. Leave room for the player to clear the gate before closing it. Channel color is visual. The native red Open beam can also open gates.',
      'fence is a vertical blocking fence. Use at for its floor cell and edge for its boundary: N top, E right, S bottom, or W left. A left cell’s E edge and its right neighbor’s W edge are the same edge.',
      'floor_fence is a horizontal grate that covers a cell. at:[column,row,Z] specifies the cell center and surface height. It can span a cell with no solid voxel. Objects placed on it can use the same coordinates. Optional facing accepts N, E, S, or W and defaults to E.',
      'gem is a gem and gem_slot its socket. Place a socket by itself to start empty, or use a separate gem entry at the same position to start it loaded. Native rules determine the powered area. A beam requires color and facing. All beams fire horizontally. Cardinal directions are N up, E right, S down, W left.',
      'Native beam colors: red Open, green Through, yellow Smash, orange Double, light_blue Strong, purple Endpoint, multicolor Alter, white Gem, blue Squeeze. Use these effects with appropriate native targets and characters.',
      'The three mirror types are mirror (plain), magic_mirror (magic), and mirrorable_mirror (can itself be exchanged by magic mirroring). All require facing. A mirror is diagonal on the horizontal grid: N faces north and east, E east and south, S south and west, W west and north. Horizontal beams can turn between those two sides when they hit the reflective face. Set rotate45: true to turn the native mirror pose by another 45°, bringing the reflecting side around to face the named cardinal direction. Set reflection to horizontal (default), up, or down. A mirrorable_mirror supports horizontal and up. A magic mirror also supports native mirroring exchanges. Playtest paths designed around beam reflection.',
      'A goblin or dragon requires its initial facing. Goblins threaten nearby characters. Hostile dragons breathe in their native facing direction. Leave a safe route and avoid immediately trapping the starting characters.',
      'Before output, check positions, control groups, goals, and mechanism dependencies. For a playable puzzle, ensure the required exits are reachable under the original game rules and avoid irrecoverable pushes into corners.',
    ],
  },
} as const;

export function validAiPromptCount(count:unknown):count is number {
  return typeof count==='number'&&Number.isInteger(count)&&count>=1&&count<=aiLevelLimits.levels;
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
      spatial.terrainColors={floor:'#D6DAD6',wall:'#6B8795',cells:[{at:[1,0,0],surface:'floor',color:'#A9C2D6'}]};
    }
    if(template==='optics')objects.push(
      {type:'mirror',at:[5,1,0],facing:'E',rotate45:true},
      {type:'magic_mirror',at:[6,1,0],facing:'N',reflection:'down'},
      {type:'mirrorable_mirror',at:[5,2,0],facing:'W',reflection:'up'},
    );
    return spatial;
  }
  const exampleLevel=exampleFor(id);
  if(diagonal){
    // Keep the examples playable by starting the added emitter unpowered.
    const objects=exampleLevel.objects;
    exampleLevel.objects=objects.some(o=>o.type==='beam')?objects.map(o=>o.type==='beam'?{...o,facing:'SE'}:o):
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
  const directions=diagonal?[language==='zh-CN'?'仅 beam.facing 也可使用 45° 斜向：NE 右上、NW 左上、SW 左下、SE 右下。镜面和怪物的 facing 仍只用 N、E、S、W；镜面的额外转角用 rotate45。':'Only beam.facing also accepts the 45° diagonals: NE upper right, NW upper left, SW lower left, SE lower right. The facing field for mirrors and monsters still uses N, E, S, and W. Use rotate45 for the additional mirror turn.']:[language==='zh-CN'?'本次只为发射器生成四个正向。':'For this generation, use only the four cardinal directions for emitters.'];
  return [header,locale.objective[id],'',...locale.rules,...directions,'',`role: ${Object.keys(aiHeroPresets).join(', ')}`,
    `color: ${Object.keys(aiBeamColors).join(', ')}`,'',locale.examples,example].join('\n');
}
