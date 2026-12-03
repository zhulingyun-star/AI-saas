import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowUp,
  AtSign,
  Clapperboard,
  Layers,
  FileText,
  Lightbulb,
  LayoutTemplate,
  Package,
  Plus,
  Search,
  WandSparkles,
  X,
} from 'lucide-react';
import { SKILLS, type Skill } from './data';
import './home.css';

/** 创作方式：对应新建项目里的 mode 参数 */
const MODES = [
  { v: 'remake', label: '视频二创' },
  { v: 'oneclick', label: '一键成片' },
  { v: 'story', label: '故事模式' },
] as const;
const RATIOS = ['竖屏 9:16', '横屏 16:9'] as const;

const ENTRIES = [
  { to: '/canvas', icon: Layers, title: '无限画布', desc: '在画布上摆素材、连思路' },
  {
    to: '/p/new?mode=remake',
    icon: Clapperboard,
    title: '视频二创',
    desc: '照着爆款参考片改成自家商品',
  },
  {
    to: '/p/new?mode=oneclick',
    icon: WandSparkles,
    title: '一键成片',
    desc: '给商品和一句话，AI 出整条',
  },
  {
    to: '/p/new?mode=story',
    icon: LayoutTemplate,
    title: '故事模式',
    desc: '先聊剧情，再拆成分镜出片',
  },
  { to: '/product-set', icon: Package, title: '商品套图', desc: '统一一种风格，一次出一整套' },
  { to: '/detail-page', icon: FileText, title: 'AI 详情页', desc: '从卖点排出一屏屏详情页' },
] as const;

/** 首页：居中的大输入框 + 下方入口卡片。布局参考 Wellflow 首页，文案和入口按光影云的业务重写。 */
export default function Home() {
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [mode, setMode] = useState<(typeof MODES)[number]['v']>('remake');
  const [ratio, setRatio] = useState<(typeof RATIOS)[number]>(RATIOS[0]);
  const [skill, setSkill] = useState<Skill | null>(null);
  /** 有文字就进「对话 + 画布」，没写字就去新建项目 */
  const start = () =>
    text.trim() || skill
      ? navigate('/canvas', { state: { q: text.trim() || skill?.title, skill: skill?.title } })
      : navigate(`/p/new?mode=${mode}`);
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
          <SkillPicker
            onPick={(k) => {
              setSkill(k);
              if (!text.trim()) setText(k.desc);
            }}
          />
          {skill && (
            <span className="gy-composer-chip on in-bar">
              {skill.title}
              <button
                type="button"
                aria-label={`取消做法 ${skill.title}`}
                onClick={() => setSkill(null)}
              >
                <X size={11} aria-hidden="true" />
              </button>
            </span>
          )}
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

/** 「做法」菜单（参考 Wellflow 技能菜单）：视频 / 图片 两组，可搜索；示例里的做法先灰着 */
function SkillPicker({ onPick }: { onPick: (s: Skill) => void }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'video' | 'image'>('video');
  const [q, setQ] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  const list = SKILLS.filter((s) => s.kind === tab && (!q || (s.title + s.desc).includes(q)));
  return (
    <div className="sk" ref={ref}>
      <button
        type="button"
        className="gy-composer-ghost"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen(!open)}
      >
        <Lightbulb size={13} aria-hidden="true" />
        做法
      </button>
      {open && (
        <div className="sk-pop" role="dialog" aria-label="选择做法">
          <div className="sk-tabs" role="group" aria-label="做法类型">
            {(
              [
                ['image', '图片'],
                ['video', '视频'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                className={tab === k ? 'on' : ''}
                aria-pressed={tab === k}
                onClick={() => setTab(k)}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="sk-search">
            <Search size={13} aria-hidden="true" />
            <input
              placeholder="搜索做法"
              aria-label="搜索做法"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          <div className="sk-list">
            {list.map((s) => (
              <button
                key={s.title}
                type="button"
                className="sk-item"
                disabled={s.soon}
                onClick={() => {
                  onPick(s);
                  setOpen(false);
                }}
              >
                <span>
                  <strong>{s.title}</strong>
                  {s.need && <small className="sk-need">{s.need}</small>}
                  {s.soon && <small>即将开放</small>}
                </span>
                <span className="sk-desc">{s.desc}</span>
              </button>
            ))}
            {list.length === 0 && <p className="sk-empty">没有找到这个做法</p>}
          </div>
        </div>
      )}
    </div>
  );
}
