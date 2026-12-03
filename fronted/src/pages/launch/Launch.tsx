import { Link, NavLink, useLocation } from 'react-router-dom';
import { BarChart3, Bot, Lightbulb, Send, X } from 'lucide-react';
import Dashboard from './Dashboard';
import Plans from './Plans';
import Records from './Records';
import '../assetlib/assetlib.css';
import './launch.css';

const TABS = [
  { to: '/launch/dashboard', label: '数据看板', icon: BarChart3 },
  { to: '/launch/plans', label: '投放计划', icon: Send },
  { to: '/launch/monitoring', label: 'AI 自动盯盘', icon: Bot },
  { to: '/launch/suggestions', label: 'AI 投放建议', icon: Lightbulb },
];
const TITLES: Record<string, [string, string?]> = {
  dashboard: ['数据看板'],
  plans: ['投放计划', '查看和管理当前客户授权账户下的千川计划。'],
  monitoring: ['AI 自动盯盘'],
  suggestions: ['AI 投放建议'],
};

/** 投放台：眉标 + 大标题 + 一排方角页签（右侧单独放投放记录），下面按页切换。 */
export default function Launch() {
  const { pathname } = useLocation();
  const seg = pathname.split('/')[2] || 'dashboard';
  if (seg === 'records') return <RecordsPage />;
  const [title, desc] = TITLES[seg] ?? TITLES.dashboard;
  return (
    <div className="lc gy-new">
      <div className="lc-eyebrow">投放工作台 · 示例数据</div>
      <h1 className="lc-title">{title}</h1>
      {desc && <p className="lc-desc">{desc}</p>}
      <nav className="lc-tabs" aria-label="投放台">
        {TABS.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            className={({ isActive }) =>
              `lc-tab${isActive || (t.to.endsWith('dashboard') && seg === 'dashboard') ? ' on' : ''}`
            }
          >
            <t.icon size={14} aria-hidden="true" />
            {t.label}
          </NavLink>
        ))}
        <Link to="/launch/records" className="lc-tab right">
          投放记录
        </Link>
      </nav>
      {seg === 'plans' ? (
        <Plans />
      ) : seg === 'monitoring' || seg === 'suggestions' ? (
        <section className="lc-panel lc-soon">
          <span className="lc-soon-tag">即将开放</span>
          <h2>{title}</h2>
          <p>{title}正在做，开放后会在这里显示。</p>
          <Link to="/launch/dashboard" className="al-btn">
            返回数据看板
          </Link>
        </section>
      ) : (
        <Dashboard />
      )}
    </div>
  );
}

function RecordsPage() {
  return (
    <div className="lc gy-new lc-narrow">
      <div className="lc-rec-head">
        <div>
          <div className="lc-eyebrow">投放工作台</div>
          <h1 className="lc-title sm">投放记录</h1>
        </div>
        <Link to="/launch/dashboard" className="lc-close" aria-label="关闭，回到投放台">
          <X size={18} aria-hidden="true" />
        </Link>
      </div>
      <Records />
    </div>
  );
}
