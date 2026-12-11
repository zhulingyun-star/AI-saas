import { Link } from 'react-router-dom';
import { Clapperboard, Film, Folder, MessagesSquare, Plus, Sparkles } from 'lucide-react';
import { useProjectLibrary } from '../projects/data';
import './home.css';

const WAYS = [
  ['/p/new?mode=oneclick', '简易', Sparkles],
  ['/create?preset=pro', '专业', MessagesSquare],
  ['/p/new?mode=remake', '复刻', Film],
  ['/p/new?mode=story', '短剧', Clapperboard],
] as const;

/** 入口和首页四张卡片去同一个地方，顺序也一致。 */
/** 首页左栏：新建项目、四种做法、真实的项目文件夹和最近改过的项目。 */
export default function HomeSidebar() {
  const { folders, projects } = useProjectLibrary();
  const recent = [...projects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 6);
  return (
    <>
      <Link className="gy-side-new" to="/p/new" title="新建项目">
        <Plus size={16} aria-hidden="true" />
        <span className="lbl">新建项目</span>
      </Link>
      <nav className="gy-snav" aria-label="首页导航">
        <div className="g">做法</div>
        {WAYS.map(([to, label, Icon]) => (
          <Link key={to} to={to} title={label}>
            <Icon size={16} aria-hidden="true" />
            <span className="lbl">{label}</span>
          </Link>
        ))}
        <div className="g">项目文件夹</div>
        {folders.map((f) => (
          <Link key={f.id} to={`/?folder=${encodeURIComponent(f.id)}`} title={f.name}>
            <Folder size={16} aria-hidden="true" />
            <span className="lbl">{f.name}</span>
          </Link>
        ))}
        {!folders.length && <p className="gy-side-empty lbl">还没有文件夹</p>}
        <div className="g">最近项目</div>
        {recent.map((p) => (
          <Link key={p.id} to={p.flow ? `/p/${p.id}` : p.legacyPath} title={p.name}>
            <span className="gy-dimdot" aria-hidden="true" />
            <span className="lbl">{p.name}</span>
          </Link>
        ))}
        {!recent.length && <p className="gy-side-empty lbl">还没有项目</p>}
      </nav>
    </>
  );
}
