import { useEffect, useRef, useState, type ReactNode, type ComponentType } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  BookOpen,
  ChartNoAxesCombined,
  ChevronDown,
  Receipt,
  Film,
  Images,
  LayoutDashboard,
  ListTodo,
  LogOut,
  Mic,
  PanelLeft,
  Plus,
  Shirt,
  User,
} from 'lucide-react';
import type { Client } from '../types';
import ProductSidebar from '../pages/products/Sidebar';
import ReferenceSidebar from '../pages/references/Sidebar';
import ProjectSidebar from '../pages/projects/Sidebar';
import LibrarySidebar from '../pages/library/Sidebar';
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
  {
    key: 'home',
    label: '首页',
    home: '/home',
    paths: ['/home', '/experts', '/workspace', '/workbench', '/product-set', '/detail-page'],
  },
  {
    key: 'proj',
    label: '项目',
    home: '/',
    paths: [
      '/',
      '/p',
      '/campaigns',
      '/projects',
      '/tasks',
      '/content',
      '/batch',
      '/studio',
      '/presets',
    ],
    groups: [
      [
        '项目',
        [
          { to: '/', label: '全部项目', icon: LayoutDashboard, also: ['/projects'] },
          { to: '/tasks', label: '我的待办', icon: ListTodo },
        ],
      ],
      ['资料', [{ to: '/presets', label: '客户知识', icon: BookOpen }]],
    ],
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
      '/analytics',
      '/assets',
      '/models',
      '/wardrobe',
      '/voices',
    ],
    groups: [
      ['成片', [{ to: '/library', label: '全部成片', icon: Film }]],
      [
        '数据',
        [
          {
            to: '/library/data/materials',
            label: '投流看板',
            icon: ChartNoAxesCombined,
            also: ['/library/data'],
          },
          {
            to: '/library/data/import',
            label: '数据导入',
            icon: ChartNoAxesCombined,
            also: ['/library/import'],
          },
          { to: '/library/data/suggestions', label: '投放建议', icon: ChartNoAxesCombined },
        ],
      ],
      [
        '生产资料',
        [
          { to: '/assets', label: '全部素材', icon: Images },
          { to: '/models', label: '模特', icon: User },
          { to: '/wardrobe', label: '服装搭配', icon: Shirt },
          { to: '/voices', label: '声音', icon: Mic },
        ],
      ],
    ],
  },
  { key: 'launch', label: '投放台', home: '/launch/dashboard', paths: ['/launch'] },
  { key: 'kb', label: '知识库', home: '/knowledge', paths: ['/knowledge'] },
  {
    key: 'team',
    label: '团队管理',
    home: '/team',
    paths: ['/team'],
  },
];

const within = (pathname: string, base: string) =>
  base === '/' ? pathname === '/' : pathname === base || pathname.startsWith(base + '/');
export const sectionOf = (pathname: string) =>
  SECTIONS.find((s) => s.paths.some((p) => within(pathname, p))) ?? SECTIONS[1];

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
  const activeKey = SECTIONS.find((s) => s.paths.some((p) => within(pathname, p)))?.key;
  /** 这些页面自带左侧分类，不显示框架左栏 */
  const bare = ['/asset-library', '/launch', '/knowledge', '/workbench', '/billing'].some((p) =>
    pathname.startsWith(p),
  );
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem('gy-side-collapsed', next ? '1' : '0');
    } catch {
      /* 浏览器不让存也没关系 */
    }
  };
  if (pathname.startsWith('/canvas')) return <div className="gy">{children}</div>;
  return (
    <div className={`gy gy-app${collapsed ? ' gy-collapsed' : ''}${bare ? ' gy-bare' : ''}`}>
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
            <select
              aria-label="切换客户"
              value={client.id}
              onChange={(e) => onSwitch(e.target.value)}
            >
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <ChevronDown size={12} className="chev" aria-hidden="true" />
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
        <main
          className={`gy-main${pathname === '/home' || pathname === '/experts' ? ' gy-main-home' : ''}`}
          key={client.id}
        >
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
