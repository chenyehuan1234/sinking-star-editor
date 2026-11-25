import {aiBeamColors,aiHeroPresets,aiLevelBatchFormat,aiLevelFormat,aiLevelLimits,aiLevelVersion,type AiLevel} from './ai-level';
import type {EditorLanguage} from './language';

export const aiPromptIds=['reference','basics','cooperation','optics'] as const;
export type AiPromptId=typeof aiPromptIds[number];
export type AiPromptContent='prompt'|'example';

const base={format:aiLevelFormat,version:aiLevelVersion} as const;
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

export const aiPromptExamples:Record<AiPromptId,AiLevel>={reference:basics,basics,cooperation,optics};
export const aiPromptNames:Record<AiPromptId,string>={reference:'完整规范',basics:'基础推块',cooperation:'角色多控',optics:'光束与镜面'};

const variants = {
  'zh-CN':{
    objective:{reference:'设计可独立游玩的《沉星之序》平面谜题。',basics:'设计短小的推块谜题。让战士推动石块压住开关，经过门闸到达出口。',cooperation:'设计强调多人合作的谜题。每关至少有两个同组角色，也可以加入独立角色，利用切换和各自的能力。',optics:'设计强调宝石供电与光束反射的谜题。每关至少用到发射器、宝石、宝石槽与一个水平镜面。'},
    titles:{reference:'完整规范示例',basics:basics.name,cooperation:cooperation.name,optics:optics.name},
    examples:'下面是合法布局示例。请根据设计目标生成自己的布局。',
    rules:[
      '每关必填 name（1–100 字）、grid（字符串数组）和 objects（物件数组）。有门闸或开关时加 channels。输出纯 JSON，不要加其它字段、解释或 Markdown。',
      'grid 是等宽行，每边 4–64 格，建议先用 6–16 格。每个字符是 .（地板）或 #（实墙）。编辑器会自动加连续底层与外圈墙。at 是整数 [列, 行]，左上为 [0, 0]，向右列增加，向下行增加。每关都是单屏平面，边缘不循环。',
      'objects 最多 512 项。每项必填 type 和 at，且只能放在 . 格。共格时分别写每个物件，使用相同的 at。同格内每一对物件都须符合以下规则：exit 可与 hero、rock、crystal 共格；gem_slot 可与 gem、hero、rock、crystal 共格；switch 可与 hero、rock、crystal、gem、mirror、magic_mirror、beam 共格；gate 可与 exit、rock、crystal、switch 共格。反向门闸（inverted: true）还可以与 goblin、dragon 或 beam 共格。共格的门闸和压力开关可以使用不同频道。共格本身不会打开门闸，也不能保证压力板会被触发。',
      'hero 必填 role，可选 group。每个未填 group 的角色独立控制，即使同职业也如此。相同 group 才一起收到动作，遇阻、攻击和运动按游戏规则。不同组在游戏中可切换。角色出现的先后决定初始选择和切换顺序。',
      '职业使用下列代号。warrior 连推石块，thief 拉动可拉物件，wizard 原生传送，cleric 提供保护，bard 魅惑，druid 石化与还原，trader / castaway 单推，moonman 拾取和放下宝石。queen-warrior、queen-trader、queen-thief 分别选择女王的连推、单推和拉动预设。传送、保护与魅惑遵循游戏的限制，不假设它们能对任意目标生效。',
      'rock 为普通石块，crystal 可参与魔镜交换。exit 为原生出口。至少放一个 hero，必须有且只有一个 exit。避免用台阶、飞石、水、传送器及其它未列出物件。',
      'gate 和 switch 必填 channel。channels 是 {"amber":"#E5A33B"} 这样的对象，为每个频道指定 RGB 颜色。group 和 channel 代号用 1–24 个小写字母、数字、下划线或连字符，首字符是字母。门闸高一格。省略 inverted 或设为 false 时，普通门闸默认关闭，同频道普通压力开关全部压下后打开；设为布尔值 true 时，反向响应，同频道普通压力开关全部压下后关门。设计反向门闸时，确认玩家能在关门前离开门口。门闸颜色只用于辨认频道，红色开启光束也可打开门闸。',
      'gem 是宝石，gem_slot 是插槽。将宝石放在槽上为这一关的发射器供电；也可以让宝石开场就位。beam 必填 color 与 facing。所有光束水平发射，按 N、E、S、W 指向上、右、下、左。',
      '光束颜色与原生能力：red 开门，green 穿透，yellow 粉碎，orange 加倍，light_blue 强力，purple 端点，multicolor 改变效果，white 宝石，blue 挤压。只有原生规则允许的光束目标、角色和物件才能产生相应效果。',
      'mirror 和 magic_mirror 必填 facing。水平镜面在网格上沿对角线摆放，N 表示镜面朝北与东，E 朝东与南，S 朝南与西，W 朝西与北。从反射面入射的水平光束可转向相邻轴；魔镜另有原生镜像交换能力。',
      'goblin 和 dragon 必填初始 facing。哥布林威胁邻近角色，敌对龙按朝向使用原生喷火规则。考虑怪物触发距离和安全路线，避免把角色放到无法逃脱的位置。',
      '在输出前检查坐标、角色分组、目标和机关依赖。构造一条按游戏规则可以到达出口的路线，避免必须推回死角里的石块。',
    ],
  },
  en:{
    objective:{reference:'Design standalone, flat puzzles for Order of the Sinking Star.',basics:'Design short block-pushing puzzles. A warrior pushes a rock onto a pressure switch, passes the gate, and reaches the exit.',cooperation:'Design cooperative puzzles. Each level uses at least two characters in the same control group. An independent character may add a reason to switch groups.',optics:'Design puzzles around gem power and beam reflection. Include an emitter, a gem, a gem slot, and a horizontal-reflecting mirror in each level.'},
    titles:{reference:'Format example',basics:'One Rock Opens the Gate',cooperation:'Move Together',optics:'Bending Red Light'},
    examples:'This example shows a valid layout. Create your own board for the requested puzzle.',
    rules:[
      'Each level requires name (1–100 characters), grid (array of strings), and objects (array of entities). Add channels for gates and switches. Output raw JSON. Omit extra fields, explanations, and Markdown.',
      'Each side of grid must be 4–64 cells, with equally long rows. Start with 6–16 cells per side. Use . for floor and # for solid walls. The editor adds a continuous ground layer and a perimeter wall. at is integer [column, row] with [0, 0] in the top-left. Columns increase right, rows increase down. Each level has a flat, single-screen board with no wrapping.',
      'objects can contain up to 512 items. Each item requires type and at, and must occupy a . cell. Write stacked objects as separate entries with the same at. Every pair in a stack must follow these rules. An exit can share a cell with a hero, rock, or crystal. A gem_slot can share a cell with a gem, hero, rock, or crystal. A switch can share a cell with a hero, rock, crystal, gem, mirror, magic_mirror, or beam. A gate can share a cell with an exit, rock, crystal, or switch. An inverted gate (inverted: true) can also share a cell with a goblin, dragon, or beam. A gate and a colocated switch may use different channels. Sharing a cell alone neither opens the gate nor guarantees that the switch is pressed.',
      'A hero requires role and may specify group. Each hero with no group is independent even if another has the same role. Identical groups receive actions together, with movement, blocking, and threats resolved by the game. Different groups can be selected in game. The order of heroes in objects defines the starting selection and order.',
      'Native roles: warrior pushes multiple blocks, thief pulls eligible objects, wizard teleports, cleric protects, bard charms, druid transmutes and restores, trader / castaway push one block, and moonman picks up and puts down gems. queen-warrior, queen-trader, and queen-thief select the Queen’s multiple-push, single-push, and pull presets. Native restrictions still apply to abilities and targets.',
      'rock is a standard pushable rock, crystal can take part in magic mirroring, and exit is the native exit. Add at least one hero and exactly one exit. Stairs, skipping stones, water, teleport pads, and unlisted objects are outside this format.',
      'gate and switch require channel. Define every channel and its RGB color in channels, e.g. {"amber":"#E5A33B"}. Group and channel names use 1–24 lowercase letters, digits, underscores or hyphens, starting with a letter. A gate is one unit high. By default (inverted omitted or false), the gate starts closed and opens when all linked ordinary pressure switches are held down. Set inverted to the boolean true to reverse the response: pressing all linked ordinary switches closes the gate. Leave room for the player to clear the gate before closing it. Channel color is visual. The native red Open beam can also open gates.',
      'gem is a gem and gem_slot its receiver. A gem in the slot powers emitters in the level. They may start on the same cell. A beam requires color and facing. All beams fire horizontally: N up, E right, S down, W left.',
      'Native beam colors: red Open, green Through, yellow Smash, orange Double, light_blue Strong, purple Endpoint, multicolor Alter, white Gem, blue Squeeze. Use these effects with appropriate native targets and characters.',
      'A mirror or magic_mirror requires facing. A mirror is diagonal on the horizontal grid: N faces north and east, E east and south, S south and west, W west and north. Horizontal beams can turn between those two sides when they hit the reflective face. A magic mirror also supports native mirroring exchanges.',
      'A goblin or dragon requires its initial facing. Goblins threaten nearby characters. Hostile dragons breathe in their native facing direction. Leave a safe route and avoid immediately trapping the starting characters.',
      'Before output, check positions, control groups, goals, and mechanism dependencies. Ensure there is a plausible route to the exit under the original game rules and avoid irrecoverable pushes into corners.',
    ],
  },
} as const;

export function validAiPromptCount(count:unknown):count is number {
  return typeof count==='number'&&Number.isInteger(count)&&count>=1&&count<=aiLevelLimits.levels;
}

export function aiPromptMaterial(language:EditorLanguage,id:AiPromptId,kind:AiPromptContent,count=1) {
  const locale=variants[language];
  const single=count===1;
  const exampleLevel={...aiPromptExamples[id],name:locale.titles[id]};
  const extra=id==='cooperation'?'basics':'cooperation';
  const example=JSON.stringify(single?exampleLevel:{format:aiLevelBatchFormat,version:aiLevelVersion,
    levels:[exampleLevel,{...aiPromptExamples[extra],name:locale.titles[extra]}].map(({format,version,...level})=>level)},null,2);
  if(kind==='example')return example;
  const header=language==='zh-CN'?(single
    ?`生成 1 关。根对象的 format 固定为 ${aiLevelFormat}，version 固定为数值 ${aiLevelVersion}。其余字段直接放在根对象。`
    :`必须正好生成 ${count} 关。把全部关卡写入同一份 JSON 的 levels 数组，数组长度必须为 ${count}。根对象只含 format（${aiLevelBatchFormat}）、version（数值 ${aiLevelVersion}）和 levels。每关可独立游玩，使用自己的名字、布局、频道和控制组，按从易到难排列。下面的两关示例只用于说明结构。`)
    :(single
      ?`Generate 1 level. Put format (${aiLevelFormat}), version (the number ${aiLevelVersion}), and the remaining level fields in the root object.`
      :`Generate exactly ${count} levels. Put all ${count} levels in the levels array of a single JSON document. The root object contains only format (${aiLevelBatchFormat}), version (the number ${aiLevelVersion}), and levels. Make each level independently playable with its own name, layout, channels, and groups. Order the levels from easiest to hardest. The two-level example shows the structure.`);
  return [header,locale.objective[id],'',...locale.rules,'',`role: ${Object.keys(aiHeroPresets).join(', ')}`,
    `color: ${Object.keys(aiBeamColors).join(', ')}`,'',locale.examples,example].join('\n');
}
