import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { post } from '../../api';
import { useWorkspace } from '../../components/UI';
import { I, type IconName } from '../../dz/Icon';
import { InlineName } from '../../gy/folders';
import {
  inFolder,
  MODE_LABEL,
  projectPath,
  useProjectLibrary,
  useRefreshProjects,
  utc,
} from '../projects/data';
import Assistant from './Assistant';
import './home.css';

/** 四种创作方式（设计稿 .modes-grid）：对应新建项目里的 mode 参数，专业进「对话 + 确认」的界面预览。 */
const MODES: { to: string; icon: IconName; title: string; flow: string }[] = [
  { to: '/p/new?mode=oneclick', icon: 'spark', title: '简易', flow: '选品 › 卖点 › 分镜 › 出片' },
  { to: '/create?preset=pro', icon: 'msg', title: '专业', flow: '方向 › 剧本 › 分镜 › 出片' },
  { to: '/p/new?mode=remake', icon: 'film', title: '复刻', flow: '选品 › 参考片 › 改编 › 出片' },
  { to: '/p/new?mode=story', icon: 'clap', title: '短剧', flow: '选品 › 设定 › 剧本 › 出片' },
];

const day = (v: string) => {
  const d = utc(v);
  return d ? `${d.getMonth() + 1}月${d.getDate()}日` : '';
};

function readCollapsed() {
  try {
    return localStorage.getItem('dz-home-side') === '1';
  } catch {
    return false;
  }
}

/** 首页（设计稿 view-home）：左栏项目文件夹和最近项目，主舞台是数据助手和四种创作方式。 */
export default function Home() {
  const { client, notify } = useWorkspace();
  const navigate = useNavigate();
  const { folders, projects } = useProjectLibrary();
  const refresh = useRefreshProjects();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [creating, setCreating] = useState(false);
  const [hasMessages, setHasMessages] = useState(false);
  const [q, setQ] = useState('');
  const recent = [...projects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 3);
  const top = folders.filter((f) => !f.parentId);

  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem('dz-home-side', next ? '1' : '0');
    } catch {
      /* 浏览器不让存也没关系 */
    }
  };
  const createFolder = async (value: string | null) => {
    setCreating(false);
    const name = value?.trim();
    if (!name) return;
    try {
      await post(`/clients/${client.id}/project-folders`, { name, parentId: null });
      await refresh();
      notify(`已新建文件夹「${name}」`);
    } catch (e) {
      notify((e as Error).message);
    }
  };

  return (
    <section className="dz-view view-home">
      <div className={`body-frame${collapsed ? ' is-collapsed' : ''}`}>
        <aside className="sidebar" aria-label="首页导航">
          <div className="side-head">
            <button
              type="button"
              className="side-tool"
              aria-label={collapsed ? '展开左栏' : '收起左栏'}
              aria-expanded={!collapsed}
              onClick={toggle}
            >
              <I n={collapsed ? 'chev-r' : 'chev-l'} />
            </button>
            <span className="side-tool is-pinned" title="左栏已固定">
              <I n="pin" />
            </span>
          </div>
          <Link className="side-action" to="/p/new">
            <I n="plus" />
            <span>新建项目</span>
          </Link>
          <div className="side-divider" />
          <div className="side-sec">
            <div className="side-sec-head">
              <I n="chev-d" size="xs" />
              <span>项目文件夹</span>
              <button
                type="button"
                className="side-sec-add"
                aria-label="新建文件夹"
                title="新建文件夹"
                onClick={() => setCreating(true)}
              >
                <I n="plus" size="xs" />
              </button>
            </div>
            {top.map((f) => (
              <Link key={f.id} className="side-item" to={`/?folder=${encodeURIComponent(f.id)}`}>
                <I n="folder" />
                <span className="lbl">{f.name}</span>
                <span className="cnt num">{inFolder(projects, folders, f.id).length}</span>
              </Link>
            ))}
            {creating && (
              <div className="side-item is-input">
                <I n="folder" />
                <InlineName
                  label="新文件夹名称"
                  initial=""
                  className="side-rename"
                  onDone={(v) => void createFolder(v)}
                />
              </div>
            )}
            {!top.length && !creating && <p className="side-empty">还没有文件夹</p>}
          </div>
          <div className="side-sec">
            <div className="side-sec-head">
              <I n="chev-d" size="xs" />
              <span>最近项目</span>
              <span className="side-sec-cnt num">{recent.length}</span>
            </div>
            {recent.map((p) => (
              <Link key={p.id} className="recent-item" to={projectPath(p)}>
                <span className="recent-dot" />
                <span className="recent-body">
                  <b title={p.name}>{p.name}</b>
                  <small>
                    {day(p.updatedAt)} · {MODE_LABEL[p.mode] ?? '其他'}
                  </small>
                </span>
              </Link>
            ))}
            {!recent.length && <p className="side-empty">还没有项目</p>}
          </div>
          <form
            className="side-search"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              const t = q.trim();
              navigate(t ? `/?q=${encodeURIComponent(t)}` : '/');
            }}
          >
            <I n="search" size="sm" />
            <input
              aria-label="搜索项目或商品"
              placeholder="搜索项目或商品"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </form>
        </aside>

        <main className={`stage${hasMessages ? ' is-chat' : ''}`}>
          <div className="stage-inner">
            {!hasMessages && <h1 className="stage-title">光影云电商数据助手</h1>}
            <Assistant onThreadChange={(n) => setHasMessages(n > 0)} modes={MODES} />
            {!hasMessages && (
              <nav className="modes-grid" aria-label="创作方式">
                {MODES.map((m) => (
                  <Link key={m.title} className="mode-card" to={m.to}>
                    <div className="mode-top">
                      <I n={m.icon} />
                      <I n="chev-r" size="xs" />
                    </div>
                    <b>{m.title}</b>
                    <span className="mode-flow">{m.flow}</span>
                  </Link>
                ))}
              </nav>
            )}
          </div>
        </main>
      </div>
    </section>
  );
}
