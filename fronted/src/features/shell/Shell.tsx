import { useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronDown, Clapperboard, LogOut, Plus, Settings, Users } from 'lucide-react';
import type { Client } from '../../types';
import { useHome } from '../home/Home';

const nav = [{ path: '/', label: '首页' }, { path: '/assets', label: '资产库' }, { path: '/ads', label: '投放台' }, { path: '/knowledge', label: '知识库' }];

export default function Shell({ client, clients, displayName, canCreateClient, onSwitch, onCreateClient, onLogout, children }: {
  client: Client; clients: Client[]; displayName: string; canCreateClient: boolean; onSwitch: (id: string) => void; onCreateClient: () => void; onLogout: () => void; children: ReactNode;
}) {
  const { pathname } = useLocation();
  const [menu, setMenu] = useState(false);
  const home = useHome(client.id);
  const current = pathname === '/' || pathname.startsWith('/create') || pathname.startsWith('/projects') || pathname.startsWith('/creations') || pathname.startsWith('/p/') ? '/' : pathname.startsWith('/ads') ? '/ads' : pathname.startsWith('/knowledge') ? '/knowledge' : pathname.startsWith('/settings') || pathname.startsWith('/team') ? '' : '/assets';
  return <div className="gy f1-app">
    <header className="f1-top">
      <Link to="/" className="f1-wordmark"><span className="f1-brand-mark"><Clapperboard size={18} /></span>光影云</Link>
      <nav className="f1-top-nav" aria-label="主导航">{nav.map((item) => <Link key={item.path} to={item.path} aria-current={current === item.path ? 'page' : undefined}>{item.label}</Link>)}</nav>
      <div className="f1-account">
        <label>品牌方<select aria-label="切换品牌方" value={client.id} onChange={(event) => onSwitch(event.target.value)}>{clients.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
        {canCreateClient && <button type="button" className="f1-icon-button" aria-label="新建品牌方" onClick={onCreateClient}><Plus size={16} /></button>}
        <div className="f1-menu"><button type="button" className="f1-profile" aria-expanded={menu} onClick={() => setMenu(!menu)}><span>{displayName.slice(0, 1)}</span><span className="f1-profile-name">{displayName}</span><ChevronDown size={14} /></button>
          {menu && <div className="f1-menu-panel"><Link to="/settings/team" onClick={() => setMenu(false)}><Users size={16} />团队成员</Link><Link to="/settings" onClick={() => setMenu(false)}><Settings size={16} />设置</Link><button type="button" onClick={() => { setMenu(false); onLogout(); }}><LogOut size={16} />退出登录</button></div>}
        </div>
      </div>
    </header>
    <div className="f1-body">
      {current === '/' && <aside className="f1-side" aria-label="首页导航">
        <Link to="/" className="f1-side-create"><Plus size={17} />新建视频</Link>
        <div className="f1-side-group"><div className="f1-side-heading"><Link to="/projects">项目</Link><Link to="/p/new" aria-label="新建项目"><Plus size={15} /></Link></div>
          {home.data?.projects?.length ? home.data.projects.slice(0, 5).map((project) => <Link className="f1-side-link" key={project.id} to={`/projects/${project.id}`}>{project.name}</Link>) : <p className="f1-side-empty">{home.isPending ? '正在加载' : home.error ? '暂时无法加载项目' : '暂无项目'}</p>}
        </div>
        <div className="f1-side-group"><div className="f1-side-heading"><span>最近创作</span></div>
          {home.data?.recent?.length ? home.data.recent.slice(0, 5).map((creation) => <Link className="f1-side-link" key={creation.id} to={`/creations/${creation.id}`}>{creation.title}</Link>) : <p className="f1-side-empty">{home.isPending ? '正在加载' : home.error ? '暂时无法加载创作' : '暂无创作记录'}</p>}
        </div>
      </aside>}
      <main className="f1-main" key={client.id}>{children}</main>
    </div>
  </div>;
}
