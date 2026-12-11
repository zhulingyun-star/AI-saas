import { useEffect, useRef, useState, type ReactNode, type ComponentType } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { PanelLeft } from 'lucide-react';
import '../dz/dz.css';
import '../dz/shell.css';
import '../dz/extra.css';
import { I } from '../dz/Icon';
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

/**
 * 已按设计稿「光影云-前端」一比一重做的页面：左栏和内容区由页面自己按稿渲染（.dz-view），
 * 内容区在顶栏下面单独滚动，和稿一致。其余旧页面仍用下面的旧框架左栏。
 */
const DZ_PAGES: ((p: string) => boolean)[] = [
  (p) => p === '/home',
  (p) => p === '/',
  (p) => p === '/products' || p === '/products/',
  (p) => p.startsWith('/products/') && p !== '/products/new',
  (p) => p === '/references' || p === '/references/',
  (p) => p.startsWith('/references/'),
  (p) => p === '/asset-library',
  (p) => p === '/products/new',
  (p) => p.startsWith('/library/data'),
  (p) => p === '/p/new',
  (p) => p === '/knowledge',
  (p) => ['/team', '/team/new', '/team/roles', '/team/workload'].includes(p),
  (p) => p.startsWith('/p/') && p !== '/p/new' && !p.slice(3).includes('/'),
];
export const isDzPage = (pathname: string) => DZ_PAGES.some((t) => t(pathname));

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
  const dz = isDzPage(pathname);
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
      className={`dz gy gy-app${dz ? ' dz-fixed' : ''}${collapsed ? ' gy-collapsed' : ''}${bare ? ' gy-bare' : ''}`}
      data-section={section.key}
    >
      <header className="shell-top">
        <div className="st-left">
          <Link to="/home" className="brand" aria-label="光影云首页">
            <img className="brand-logo" src="/logo.svg" alt="" />
            <span>光影云</span>
          </Link>
          <nav className="tnav" aria-label="主栏目">
            {SECTIONS.map((s) => (
              <Link
                key={s.key}
                to={s.home}
                className={`tnav-item${s.key === activeKey ? ' is-active' : ''}`}
                aria-current={s.key === activeKey ? 'page' : undefined}
              >
                {s.label}
              </Link>
            ))}
          </nav>
        </div>
        <div className="st-right">
          <ClientMenu
            current={client}
            clients={clients}
            canCreate={canCreateClient}
            onSwitch={onSwitch}
            onCreate={onCreateClient}
          />
          <UserMenu
            name={displayName ?? username}
            username={username}
            roleLabel={roleLabel}
            team={client.name}
            onLogout={onLogout}
          />
        </div>
      </header>
      {dz ? (
        <div className="shell-main" key={client.id}>
          {children}
        </div>
      ) : (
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
                          const active = [it.to, ...(it.also ?? [])].some((p) =>
                            within(pathname, p),
                          );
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
      )}
    </div>
  );
}

/** 旧页面在新框架里的容器：沿用旧样式，只去掉与左栏重复的页内导航。 */
export function Legacy({ page }: { page: ReactNode }) {
  return <div className="gy-legacy">{page}</div>;
}

/** 客户空间切换（顶栏「客户 Nike 鞋服组 ⌄」）：和头像菜单同款的弹层，不用浏览器原生下拉 */
function ClientMenu({
  current,
  clients,
  canCreate,
  onSwitch,
  onCreate,
}: {
  current: { id: string; name: string };
  clients: { id: string; name: string }[];
  canCreate: boolean;
  onSwitch: (id: string) => void;
  onCreate: () => void;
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
    <div className={`client-menu${open ? ' is-open' : ''}`} ref={ref}>
      <button
        type="button"
        className="client-switch"
        data-client-id={current.id}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`切换客户：当前 ${current.name}`}
        onClick={() => setOpen(!open)}
      >
        <span className="client-label">客户</span>
        <span className="client-name">{current.name}</span>
        <I n="chev-d" size="sm" />
      </button>
      {open && (
        <div className="ume-pop client-pop" role="menu">
          <div className="client-pop-label">切换客户空间</div>
          {clients.map((c) => (
            <button
              key={c.id}
              type="button"
              role="menuitemradio"
              aria-checked={c.id === current.id}
              data-client-id={c.id}
              className={`ume-item${c.id === current.id ? ' is-current' : ''}`}
              onClick={() => {
                setOpen(false);
                if (c.id !== current.id) onSwitch(c.id);
              }}
            >
              <span className="client-pop-name">{c.name}</span>
              {c.id === current.id && <I n="check" size="sm" />}
            </button>
          ))}
          {canCreate && (
            <>
              <div className="client-pop-sep" />
              <button
                type="button"
                role="menuitem"
                className="ume-item"
                onClick={() => {
                  setOpen(false);
                  onCreate();
                }}
              >
                <I n="plus" />
                <span>新建客户空间</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** 头像菜单（设计稿 .ume）：姓名、角色 · 客户、费用明细、设置（改密码）、退出登录；新建客户空间在左边的客户下拉里 */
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
    <div className={`ume${open ? ' is-open' : ''}`} ref={ref}>
      <button
        type="button"
        className="ume-btn"
        aria-label={`账号菜单：${name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        title={`登录账号 ${username}`}
        onClick={() => setOpen(!open)}
      >
        {name.slice(0, 2).toUpperCase()}
      </button>
      {open && (
        <div className="ume-pop" role="menu">
          <div className="ume-head">
            <b>{name}</b>
            <span>{[roleLabel, team].filter(Boolean).join(' · ')}</span>
          </div>
          <Link className="ume-item" to="/billing" role="menuitem" onClick={() => setOpen(false)}>
            <I n="wallet" />
            <span>费用明细</span>
          </Link>
          <Link className="ume-item" to="/team?settings=password" role="menuitem" onClick={() => setOpen(false)}>
            <I n="shield" />
            <span>设置</span>
          </Link>
          <button type="button" className="ume-item is-danger" role="menuitem" onClick={onLogout}>
            <I n="chev-l" />
            <span>退出登录</span>
          </button>
        </div>
      )}
    </div>
  );
}
