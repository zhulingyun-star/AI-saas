import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronDown, FileInput, Folder, Plus, Search, Users } from 'lucide-react';
import { FOLDERS } from './data';
import './home.css';

/** 首页左栏（参考 Wellflow）：新建创作 / 从需求文档创建 / 专家团，下面是项目文件夹和最近创作，底部搜索。 */
export default function HomeSidebar() {
  const { pathname } = useLocation();
  const [projOpen, setProjOpen] = useState(true);
  const [recentOpen, setRecentOpen] = useState(true);
  return (
    <>
      <Link className="gy-side-new" to="/home" title="新建创作">
        <Plus size={16} aria-hidden="true" />
        <span className="lbl">新建创作</span>
      </Link>
      <nav className="gy-snav" aria-label="创作入口">
        <Link to="/p/new" title="从需求文档创建">
          <FileInput size={16} aria-hidden="true" />
          <span className="lbl">从需求文档创建</span>
        </Link>
        <Link
          to="/experts"
          title="专家团"
          aria-current={pathname === '/experts' ? 'page' : undefined}
        >
          <Users size={16} aria-hidden="true" />
          <span className="lbl">专家团</span>
        </Link>
        <div className="gy-side-sec">
          <button
            type="button"
            className="gy-side-sec-t"
            aria-expanded={projOpen}
            onClick={() => setProjOpen(!projOpen)}
          >
            <ChevronDown size={12} className={projOpen ? '' : 'closed'} aria-hidden="true" />
            <span className="lbl">项目</span>
          </button>
          <button
            type="button"
            className="gy-side-sec-add"
            aria-label="新建项目文件夹"
            title="新建项目文件夹"
          >
            <Plus size={14} aria-hidden="true" />
          </button>
        </div>
        {projOpen &&
          FOLDERS.map((f) => (
            <Link
              key={f.id}
              to={`/workspace/${f.id}`}
              title={f.name}
              aria-current={pathname.startsWith(`/workspace/${f.id}`) ? 'page' : undefined}
            >
              <Folder size={16} aria-hidden="true" />
              <span className="lbl">{f.name}</span>
            </Link>
          ))}
        <div className="gy-side-sec">
          <button
            type="button"
            className="gy-side-sec-t"
            aria-expanded={recentOpen}
            onClick={() => setRecentOpen(!recentOpen)}
          >
            <ChevronDown size={12} className={recentOpen ? '' : 'closed'} aria-hidden="true" />
            <span className="lbl">最近创作</span>
          </button>
          <span className="gy-side-sec-n">0</span>
        </div>
        {recentOpen && <p className="gy-side-empty lbl">还没有创作记录</p>}
      </nav>
      <label className="gy-side-search">
        <Search size={14} aria-hidden="true" />
        <input placeholder="搜索名称、操作或类型" aria-label="搜索创作记录" />
      </label>
    </>
  );
}
