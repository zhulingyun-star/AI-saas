import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { I, type IconName } from '../../dz/Icon';
import { ROLES, useMe, useTeam } from './data';

/** 团队管理的页面框（设计稿 v-team）：左栏新增成员、成员与权限三项、账单，右边放各页内容 */
export default function TeamFrame({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const team = useTeam();
  const me = useMe();
  const members = team.data?.members ?? [];
  const views: [string, string, IconName, number | null][] = [
    ['/team', '成员与权限', 'user', team.data ? members.length : null],
    ['/team/roles', '角色与权限', 'shield', ROLES.length],
    ['/team/workload', '工作负荷', 'chart', null],
  ];
  const item = (to: string, label: string, icon: IconName, n: number | null, on: boolean) => (
    <Link
      key={to}
      to={to}
      className={`side-item${on ? ' is-active' : ''}`}
      aria-current={on ? 'page' : undefined}
    >
      <I n={icon} />
      <span className="lbl">{label}</span>
      {n != null && <span className="cnt num">{n}</span>}
    </Link>
  );
  return (
    <section className="dz-view view-team">
      <div className="body-frame">
        <aside className="sidebar">
          {me.data?.canManage && (
            <Link className="side-cta" to="/team/new">
              <I n="plus" size="sm" />
              <span>新增成员</span>
            </Link>
          )}
          <nav aria-label="团队管理">
            <div className="side-sec">
              <div className="side-sec-head">
                <I n="chev-d" size="xs" />
                <span>成员与权限</span>
              </div>
              {views.map(([to, label, icon, n]) =>
                item(
                  to,
                  label,
                  icon,
                  n,
                  pathname === to || (to === '/team' && pathname === '/team/new'),
                ),
              )}
            </div>
            <div className="side-sec">
              <div className="side-sec-head">
                <I n="chev-d" size="xs" />
                <span>账单</span>
              </div>
              {item('/billing', '费用明细', 'wallet', null, false)}
              {item('/team/contacts', '分工联系人', 'user', null, false)}
            </div>
          </nav>
        </aside>
        <main className="main">{children}</main>
      </div>
    </section>
  );
}
