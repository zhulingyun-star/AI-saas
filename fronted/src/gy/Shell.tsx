import GySelect from './Select';
import { useEffect, useRef, useState, type ReactNode, type ComponentType } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { LogOut, PanelLeft, Plus, Receipt } from 'lucide-react';
import type { Client } from '../types';
import ProductSidebar from '../pages/products/Sidebar';
import ReferenceSidebar from '../pages/references/Sidebar';
import ProjectSidebar from '../pages/projects/Sidebar';
import LibrarySidebar, { LaunchSidebar } from '../pages/library/Sidebar';
import TeamSidebar from '../pages/team/Sidebar';
import HomeSidebar from '../pages/home/HomeSidebar';

type Icon = ComponentType<{ size?: number; 'aria-hidden'?: boolean | 'true' }>;
type NavItem = { to: string; label: string; icon: Icon; also?: string[] };
type Section = {
  key: string;
  label: string;
  home: string;
  paths: string[];
  groups?: [string, NavItem[]][];
};

/** 顶部五个主栏目。旧页面先挂在对应栏目下，原有路由都还能直接打开。 */
export const SECTIONS: Section[] = [
  { key: 'home', label: '首页', home: '/home', paths: ['/home', '/create'] },
  {
    key: 'proj',
    label: '项目',
    home: '/',
    paths: ['/', '/p', '/campaigns', '/projects', '/content', '/batch', '/studio'],
  },
  { key: 'goods', label: '商品库', home: '/products', paths: ['/products'] },
  { key: 'refs', label: '参考视频', home: '/references', paths: ['/references', '/reference'] },
  {
    key: 'assets',
    label: '资产库',
    home: '/asset-library',
    paths: [
      '/asset-library',
      '/library',
      '/gallery',
      '/queue',
      '/review',
      '/assets',
      '/models',
      '/wardrobe',
      '/voices',
    ],
  },
  {
    key: 'launch',
    label: '投放台',
    home: '/library/data/materials',
    paths: ['/library/data', '/library/import', '/library/win', '/library/tired', '/analytics'],
  },
  { key: 'kb', label: '知识库', home: '/knowledge', paths: ['/knowledge', '/presets'] },
  { key: 'team', label: '团队管理', home: '/team', paths: ['/team', '/billing'] },
];

const within = (pathname: string, base: string) =>
  base === '/' ? pathname === '/' : pathname === base || pathname.startsWith(base + '/');
/** 一个地址可能同时落在两个栏目的前缀里（/library 和 /library/data），取最长的那个 */
const matchOf = (pathname: string) => {
  let best: Section | undefined;
  let len = -1;
  for (const s of SECTIONS)
    for (const p of s.paths)
      if (within(pathname, p) && p.length > len) {
        best = s;
        len = p.length;
      }
  return best;
};
export const sectionOf = (pathname: string) => matchOf(pathname) ?? SECTIONS[1];

function readCollapsed() {
  try {
    return localStorage.getItem('gy-side-collapsed') === '1';
  } catch {
    return false;
  }
}

export default function Shell({
  client,
  clients,
  username,
  displayName,
  roleLabel,
  canCreateClient = true,
  onSwitch,
  onCreateClient,
  onLogout,
  children,
}: {
  client: Client;
  clients: Client[];
  username: string;
  displayName?: string;
  roleLabel?: string;
  /** 只有管理员能新建客户（后端也会拦） */
  canCreateClient?: boolean;
  onSwitch: (id: string) => void;
  onCreateClient: () => void;
  onLogout: () => void;
  children: ReactNode;
}) {
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const section = sectionOf(pathname);
  /** 费用明细等不属于任何栏目的页面，顶部不高亮 */
  const activeKey = matchOf(pathname)?.key;
  /** 这些页面自带左侧分类，不显示框架左栏 */
  const bare =
    ['/asset-library', '/knowledge', '/billing', '/create'].some((p) => pathname.startsWith(p)) ||
    pathname === '/products' ||
    pathname === '/products/';
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem('gy-side-collapsed', next ? '1' : '0');
    } catch {
      /* 浏览器不让存也没关系 */
    }
  };
  return (
    <div
      className={`gy gy-app${collapsed ? ' gy-collapsed' : ''}${bare ? ' gy-bare' : ''}`}
      data-section={section.key}
    >
      <header className="gy-top gy-new">
        <Link to="/home" className="gy-wordmark" aria-label="光影云首页">
          <span className="gy-mark" aria-hidden="true" />
          <span>
            光影<em>云</em>
          </span>
        </Link>
        <nav className="gy-tnav" aria-label="主栏目">
          {SECTIONS.map((s) => (
            <Link key={s.key} to={s.home} aria-current={s.key === activeKey ? 'page' : undefined}>
              {s.label}
            </Link>
          ))}
        </nav>
        <div className="gy-top-right">
          <span className="gy-client">
            客户
            <GySelect
              aria-label="切换客户"
              value={client.id}
              onChange={(e) => onSwitch(e.target.value)}
            >
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </GySelect>
            {canCreateClient && (
              <button
                type="button"
                className="gy-icon-btn"
                aria-label="新建客户"
                title="新建客户"
                onClick={onCreateClient}
              >
                <Plus size={14} />
              </button>
            )}
          </span>
          <UserMenu
            name={displayName ?? username}
            username={username}
            roleLabel={roleLabel}
            team={client.name}
            onLogout={onLogout}
          />
        </div>
      </header>
      <div className="gy-body">
        {!bare && (
          <aside className="gy-side gy-new" aria-label={`${section.label}导航`}>
            <div className="gy-side-toggle">
              <button
                type="button"
                aria-label={collapsed ? '展开左栏' : '收起左栏'}
                aria-expanded={!collapsed}
                onClick={toggle}
              >
                <PanelLeft size={16} />
              </button>
            </div>
            {section.key === 'home' ? (
              <HomeSidebar />
            ) : section.key === 'proj' ? (
              <ProjectSidebar />
            ) : section.key === 'goods' ? (
              <ProductSidebar />
            ) : section.key === 'refs' ? (
              <ReferenceSidebar />
            ) : section.key === 'assets' ? (
              <LibrarySidebar />
            ) : section.key === 'launch' ? (
              <LaunchSidebar />
            ) : section.key === 'team' ? (
              <TeamSidebar />
            ) : (
              <>
                <nav className="gy-snav" aria-label={`${section.label}子页面`}>
                  {section.groups?.map(([group, items]) => (
                    <div key={group} style={{ display: 'contents' }}>
                      <div className="g">{group}</div>
                      {items.map((it) => {
                        const active = [it.to, ...(it.also ?? [])].some((p) => within(pathname, p));
                        return (
                          <Link
                            key={it.to}
                            to={it.to}
                            title={it.label}
                            aria-current={active ? 'page' : undefined}
                          >
                            <it.icon size={16} aria-hidden="true" />
                            <span className="lbl">{it.label}</span>
                          </Link>
                        );
                      })}
                    </div>
                  ))}
                </nav>
                <div className="gy-side-foot">
                  <b>{client.name}</b>
                  {client.category}
                </div>
              </>
            )}
          </aside>
        )}
        <main className={`gy-main${pathname === '/home' ? ' gy-main-home' : ''}`} key={client.id}>
          {children}
        </main>
      </div>
    </div>
  );
}

/** 旧页面在新框架里的容器：沿用旧样式，只去掉与左栏重复的页内导航。 */
export function Legacy({ page }: { page: ReactNode }) {
  return <div className="gy-legacy">{page}</div>;
}

/** 头像菜单（参考 Wellflow）：姓名 · 角色、所属客户、费用明细、退出登录 */
function UserMenu({
  name,
  username,
  roleLabel,
  team,
  onLogout,
}: {
  name: string;
  username: string;
  roleLabel?: string;
  team: string;
  onLogout: () => void;
}) {
  const [open, setOpen] = useState(false);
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
  return (
    <div className="gy-user" ref={ref}>
      <button
        type="button"
        className="gy-avatar"
        aria-label={`账号菜单：${name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        title={`登录账号 ${username}`}
        onClick={() => setOpen(!open)}
      >
        {name.slice(0, 1).toUpperCase()}
      </button>
      {open && (
        <div className="gy-user-pop" role="menu">
          <div className="gy-user-h">
            <b>{name}</b>
            {roleLabel && <span>{roleLabel}</span>}
            <small>{team}</small>
          </div>
          <Link to="/billing" role="menuitem" onClick={() => setOpen(false)}>
            <Receipt size={15} aria-hidden="true" />
            费用明细
          </Link>
          <button type="button" role="menuitem" onClick={onLogout}>
            <LogOut size={15} aria-hidden="true" />
            退出登录
          </button>
        </div>
      )}
    </div>
  );
}
