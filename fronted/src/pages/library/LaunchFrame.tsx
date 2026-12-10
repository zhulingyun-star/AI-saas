import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChartNoAxesCombined, Lightbulb, Upload } from 'lucide-react';
import { useOverview } from './campaign';

/**
 * 投放台新框架（设计稿 view-launch）：左栏 = 「导入千川数据」主按钮 + 投流看板/数据导入/投放建议。
 * 路由级包裹 /library/data/* 六个页面（App.tsx 里挂载），页面内部业务逻辑不动。
 */
export default function LaunchFrame({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const overview = useOverview();
  const pending = overview.data?.pendingSuggestions ?? 0;
  const items = [
    {
      to: '/library/data/materials',
      label: '投流看板',
      icon: ChartNoAxesCombined,
      also: ['/library/data/products', '/library/data/accounts', '/library/data/win'],
      count: 0,
    },
    {
      to: '/library/data/import',
      label: '数据导入',
      icon: Upload,
      also: ['/library/import'],
      count: 0,
    },
    {
      to: '/library/data/suggestions',
      label: '投放建议',
      icon: Lightbulb,
      also: [],
      count: pending,
    },
  ];
  return (
    <section className="dz-view view-launch">
      <div className="body-frame">
        <aside className="sidebar" aria-label="投放台导航">
          <Link className="import-btn" to="/library/data/import">
            <Upload size={15} className="ic" aria-hidden="true" />
            <span>导入千川数据</span>
          </Link>
          <div className="side-sec">
            <div className="side-label">数据</div>
            {items.map((it) => {
              const active = [it.to, ...it.also].some(
                (p) => pathname === p || pathname.startsWith(p + '/'),
              );
              return (
                <Link
                  key={it.to}
                  className={`side-item${active ? ' is-active' : ''}`}
                  to={it.to}
                  aria-current={active ? 'page' : undefined}
                >
                  <it.icon size={15} className="ic" aria-hidden="true" />
                  <span className="lbl">{it.label}</span>
                  {it.count > 0 && <span className="cnt is-warn num">{it.count}</span>}
                </Link>
              );
            })}
          </div>
          <div className="side-foot">
            <b>投放台</b>
            <span>成片导出后经二次剪辑投放，数据通过导入接入</span>
          </div>
        </aside>
        <main className="main">{children}</main>
      </div>
    </section>
  );
}
