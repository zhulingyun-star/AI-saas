/** 首页相关页面（专家团、项目文件夹、制作台）的示例数据。 */

export const FOLDERS = [
  { id: 'f1', name: '轻羽 · 冬季上新' },
  { id: 'f2', name: '跑跳 · 双十二跑量' },
];

export const DAY_GROUPS = [
  {
    date: '2026-12-02',
    items: [
      {
        id: 'b1',
        title: '轻羽羽绒服 · 主图与卖点',
        cat: '服饰',
        maker: '林晓',
        subs: 4,
        done: 1,
        fail: 0,
        img: '/demo/fashion.jpg',
        shared: true,
        fav: false,
      },
      {
        id: 'b2',
        title: '轻羽连帽马甲 · 场景图',
        cat: '服饰',
        maker: '周一',
        subs: 3,
        done: 3,
        fail: 0,
        img: '/demo/outfit.jpg',
        shared: false,
        fav: true,
      },
    ],
  },
  {
    date: '2026-12-01',
    items: [
      {
        id: 'b3',
        title: '跑跳缓震跑鞋 · 详情页',
        cat: '鞋靴',
        maker: '陈默',
        subs: 6,
        done: 2,
        fail: 1,
        img: '/demo/shoe.jpg',
        shared: false,
        fav: false,
      },
      {
        id: 'b4',
        title: '棉感纯棉衬衫 · 白底图',
        cat: '服饰',
        maker: '林晓',
        subs: 2,
        done: 2,
        fail: 0,
        img: '/demo/shirt.jpg',
        shared: true,
        fav: false,
      },
      {
        id: 'b5',
        title: '露米修护面霜 · 质感图',
        cat: '美妆',
        maker: '周一',
        subs: 5,
        done: 0,
        fail: 0,
        img: '/demo/beauty.jpg',
        shared: false,
        fav: false,
      },
    ],
  },
];

export const SUBTASKS = [
  {
    id: 's1',
    name: '轻羽羽绒服-1',
    count: 18,
    state: '已完成',
    batch: 1,
    time: '12/2 13:40',
    img: '/demo/fashion.jpg',
  },
  {
    id: 's2',
    name: '轻羽羽绒服-2',
    count: 12,
    state: '出片中',
    batch: 1,
    time: '12/2 13:42',
    img: '/demo/outfit.jpg',
  },
  {
    id: 's3',
    name: '轻羽羽绒服-3',
    count: 9,
    state: '失败',
    batch: 1,
    time: '12/2 13:45',
    img: '/demo/model-lin.jpg',
  },
  {
    id: 's4',
    name: '轻羽羽绒服-4',
    count: 0,
    state: '待开始',
    batch: 2,
    time: '12/2 14:10',
    img: '/demo/model-zhou.jpg',
  },
];

export const REF_GROUPS = [
  {
    key: 'main',
    name: '主商品',
    hint: '保持商品原有颜色、版型和细节，可以只选一件。',
    imgs: ['/demo/fashion.jpg', '/demo/outfit.jpg', '/demo/shirt.jpg', '/demo/shoe.jpg'],
    picked: [0, 1],
  },
  { key: 'match', name: '搭配服装', hint: '勾选后和主商品一起使用。', imgs: [], picked: [] },
  {
    key: 'model',
    name: '模特参考',
    hint: '提供人物形象参考；画面里几个人以文字要求为准。',
    imgs: ['/demo/model-lin.jpg'],
    picked: [0],
  },
  {
    key: 'style',
    name: '风格参考',
    hint: '直接用图片表达调性；没有参考就留空。',
    imgs: ['/demo/beauty.jpg', '/demo/model-lin-neutral.jpg'],
    picked: [0],
  },
  {
    key: 'pose',
    name: '动作与视角参考',
    hint: '补充动作或拍摄角度。',
    imgs: ['/demo/model-zhou.jpg'],
    picked: [],
  },
  { key: 'bg', name: '背景参考', hint: '补充场景和环境图片。', imgs: [], picked: [] },
];

export const ROUNDS = Array.from({ length: 8 }, (_, i) => ({
  n: 8 - i,
  state: i === 0 ? '出片中' : i === 3 ? '部分完成' : '已完成',
  time: `12/0${i < 3 ? 3 : 2} 1${(i * 3) % 10}:2${i}`,
  imgs: ['/demo/fashion.jpg', '/demo/outfit.jpg', '/demo/model-lin.jpg', '/demo/beauty.jpg'].slice(
    0,
    (i % 3) + 2,
  ),
}));

/** 专家团：我们自己的岗位设置（视频出片流水线） */
export const HOST = {
  name: '统筹',
  title: '项目统筹',
  desc: '确认需求、安排各岗位、传递成果、安排返工；不替岗位做事，也不代替审片。',
};
export const STAGES = [
  {
    name: '前期',
    roles: [
      ['卖点', '卖点分析', '从商品资料里挑出一个最能打的卖点，并写明出处。', '卖点卡'],
      ['方向', '方向策划', '给卖点定一个表达方向：开头怎么抓人、靠什么证明。', '方向方案'],
      ['台词', '脚本撰写', '只写视频里要说出来的话，控制在时长以内。', '台词定稿'],
      ['视觉', '视觉设定', '统一色调、光线、质感和参考风格。', '视觉规范'],
      ['商品', '商品修图', '做出干净、准确的商品基础图。', '商品标准图'],
    ],
  },
  {
    name: '制作',
    roles: [
      ['分镜', '分镜设计', '把方向和台词拆成每一镜的时长、画面、动作和运镜。', '分镜表'],
      ['画面', '关键帧', '按分镜和视觉规范出每一镜的静态画面。', '关键帧图'],
      ['镜头', '动态镜头', '把关键帧做成按镜号交付的动态镜头。', '无声镜头'],
      ['配音', '配音', '把台词变成干净的人声。', '配音音轨'],
      ['配乐', '配乐', '找到情绪、时长都合适的音乐。', '配乐音轨'],
    ],
  },
  {
    name: '后期',
    roles: [
      ['剪辑', '剪辑', '挑镜头、裁切、排顺序，锁定画面时间线。', '初剪'],
      ['字幕', '字幕花字', '按锁定的时间线做字幕和花字。', '字幕文件'],
      ['混音', '混音', '把配音和配乐混好并对齐画面。', '最终音轨'],
      ['合成', '成片合成', '合成画面、声音和字幕，按规格导出。', '成片'],
      ['审片', '成片检查', '按需求逐条检查成片，标出问题时间点和返工岗位。', '检查报告'],
    ],
  },
] as const;

/** 首页「做法」菜单 */
export interface Skill {
  kind: 'video' | 'image';
  title: string;
  desc: string;
  need?: string;
  soon?: boolean;
}
export const SKILLS: Skill[] = [
  {
    kind: 'video',
    title: '商品图生视频',
    desc: '从商品图、参考片或一句话开始，先确认完整出片词再出片。',
  },
  { kind: 'video', title: '视频二创', desc: '上传爆款参考片，和 AI 一起拆镜头、改台词、换商品。' },
  { kind: 'video', title: '原片换商品', desc: '上传原片和商品图，核对替换方案后再出片。' },
  { kind: 'video', title: '卖点口播', desc: '按卖点写台词和字幕，配成口播视频。', soon: true },
  { kind: 'video', title: '模特走动展示', desc: '用模特图做走动、转身的动态展示。', soon: true },
  { kind: 'video', title: '图集成片', desc: '多张图配上文案和转场，合成一条视频。', soon: true },
  {
    kind: 'image',
    title: '卖点出图',
    desc: '读懂商品卖点、参考爆款，先定方案再出图。',
    need: '需选商品',
  },
  { kind: 'image', title: '五张主图', desc: '白底、场景、细节、模特、卖点一次出齐。', soon: true },
  { kind: 'image', title: '模特试穿', desc: '选模特和搭配，把商品穿到模特身上。', soon: true },
  { kind: 'image', title: '批量换场景', desc: '同一张商品图换成多个场景。', soon: true },
  {
    kind: 'image',
    title: '多平台尺寸',
    desc: '一张图出抖音、小红书、淘宝等平台需要的尺寸。',
    soon: true,
  },
];
