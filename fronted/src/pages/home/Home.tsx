import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowUp,
  AtSign,
  Clapperboard,
  Film,
  Lightbulb,
  LayoutTemplate,
  Package,
  Plus,
  WandSparkles,
  BookOpen,
} from 'lucide-react';

/** 创作方式：对应新建项目里的 mode 参数 */
const MODES = [
  { v: 'remake', label: '视频二创' },
  { v: 'oneclick', label: '一键成片' },
  { v: 'story', label: '故事模式' },
] as const;
const RATIOS = ['竖屏 9:16', '横屏 16:9'] as const;

const ENTRIES = [
  {
    to: '/p/new?mode=remake',
    icon: Clapperboard,
    title: '视频二创',
    desc: '照着爆款参考片改成自家商品',
  },
  {
    to: '/p/new?mode=story',
    icon: LayoutTemplate,
    title: '故事模式',
    desc: '先聊剧情，再拆成分镜出片',
  },
  {
    to: '/p/new?mode=oneclick',
    icon: WandSparkles,
    title: '一键成片',
    desc: '给商品和一句话，AI 出整条',
  },
  { to: '/products', icon: Package, title: '商品库', desc: '上传商品图，整理卖点与人群' },
  { to: '/references', icon: Film, title: '参考视频', desc: '收集爆款，自动拆镜头和台词' },
] as const;

/** 首页：居中的大输入框 + 下方入口卡片。布局参考 Wellflow 首页，文案和入口按光影云的业务重写。 */
export default function Home() {
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [mode, setMode] = useState<(typeof MODES)[number]['v']>('remake');
  const [ratio, setRatio] = useState<(typeof RATIOS)[number]>(RATIOS[0]);
  const start = () => navigate(`/p/new?mode=${mode}`);
  return (
    <div className="gy-home gy-new">
      <h1 className="gy-home-title">今天想测哪个商品？</h1>
      <form
        className="gy-composer"
        onSubmit={(e) => {
          e.preventDefault();
          start();
        }}
      >
        <div className="gy-composer-body">
          <Link to="/products" className="gy-composer-ref" title="添加商品图或参考素材">
            <Plus size={16} aria-hidden="true" />
            <span>商品素材</span>
          </Link>
          <textarea
            aria-label="描述这次想拍的视频"
            placeholder="说说这次想怎么拍，输入 @ 引用商品或参考视频…"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={3}
          />
        </div>
        <div className="gy-composer-chips">
          <button type="button" className="gy-composer-chip">
            <AtSign size={11} aria-hidden="true" />
            引用
          </button>
        </div>
        <div className="gy-composer-bar">
          <label className="gy-composer-select">
            <span className="sr-only">创作方式</span>
            <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
              {MODES.map((m) => (
                <option key={m.v} value={m.v}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
          <label className="gy-composer-select">
            <span className="sr-only">画幅</span>
            <select value={ratio} onChange={(e) => setRatio(e.target.value as typeof ratio)}>
              {RATIOS.map((r) => (
                <option key={r}>{r} · 720p</option>
              ))}
            </select>
          </label>
          <Link to="/products" className="gy-composer-select gy-composer-link">
            选商品
          </Link>
          <Link to="/presets" className="gy-composer-ghost">
            <Lightbulb size={13} aria-hidden="true" />
            灵感
          </Link>
          <button type="submit" className="gy-composer-send" aria-label="开始创作">
            <ArrowUp size={16} aria-hidden="true" />
          </button>
        </div>
      </form>
      <nav className="gy-home-entries" aria-label="快捷入口">
        {ENTRIES.map((e) => (
          <Link key={e.title} to={e.to} className="gy-home-entry">
            <e.icon size={18} aria-hidden="true" />
            <strong>{e.title}</strong>
            <span>{e.desc}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}

/** 首页左栏：收起时是一列图标，展开后是新建、快捷入口和最近项目 */
export function HomeSidebar() {
  return (
    <>
      <Link className="gy-side-new" to="/p/new" title="新建项目">
        <Plus size={16} aria-hidden="true" />
        <span className="lbl">新建项目</span>
      </Link>
      <nav className="gy-snav" aria-label="首页快捷入口">
        <Link to="/" title="全部项目">
          <Clapperboard size={16} aria-hidden="true" />
          <span className="lbl">全部项目</span>
        </Link>
        <Link to="/products" title="商品库">
          <Package size={16} aria-hidden="true" />
          <span className="lbl">商品库</span>
        </Link>
        <Link to="/references" title="参考视频">
          <Film size={16} aria-hidden="true" />
          <span className="lbl">参考视频</span>
        </Link>
        <Link to="/presets" title="客户知识">
          <BookOpen size={16} aria-hidden="true" />
          <span className="lbl">客户知识</span>
        </Link>
      </nav>
    </>
  );
}
