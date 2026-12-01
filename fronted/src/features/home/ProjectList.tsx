import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Folder, Grid2X2, List, Plus } from 'lucide-react';
import { request } from '../../api';
import { useWorkspace } from '../../components/UI';
import type { ProjectSummary } from '../../types';

export default function ProjectList() {
  const { client } = useWorkspace();
  const [view, setView] = useState<'list' | 'grid'>('list');
  const projects = useQuery({
    queryKey: ['projects', client.id],
    queryFn: () => request<ProjectSummary[]>(`/clients/${encodeURIComponent(client.id)}/projects`),
  });
  return <div className="f1-home">
    <div className="f1-page-heading"><div><span className="f1-eyebrow">创作工作台</span><h1>项目</h1><p>按项目归集创作和成片</p></div><Link to="/p/new" className="f1-primary"><Plus size={16} />新建项目</Link></div>
    <div className="f1-project-toolbar"><span>{projects.data ? `${projects.data.length} 个项目` : '项目列表'}</span><div role="group" aria-label="项目视图"><button type="button" aria-label="表格视图" aria-pressed={view === 'list'} onClick={() => setView('list')}><List size={17} /></button><button type="button" aria-label="卡片视图" aria-pressed={view === 'grid'} onClick={() => setView('grid')}><Grid2X2 size={17} /></button></div></div>
    {projects.isPending ? <div className="f1-empty">正在加载项目</div> : projects.error ? <div className="f1-empty">暂时无法加载项目 <button onClick={() => projects.refetch()}>重试</button></div> : !projects.data?.length ? <div className="f1-empty"><Folder size={22} /><span>还没有项目，可新建项目归集创作</span></div> : view === 'list' ? <div className="f1-project-table"><table><thead><tr><th>项目</th><th>创作</th><th>成片</th><th>更新时间</th></tr></thead><tbody>{projects.data.map((project) => <tr key={project.id}><td><Link to={`/projects/${project.id}`}><span className="f1-project-thumb"><Folder size={17} /></span>{project.name}</Link></td><td>{project.creationCount}</td><td>{project.outputCount}</td><td>{project.updatedAt ? project.updatedAt.slice(0, 10) : '—'}</td></tr>)}</tbody></table></div> : <div className="f1-project-grid">{projects.data.map((project) => <Link to={`/projects/${project.id}`} key={project.id} className="f1-project-card"><span className="f1-project-cover"><Folder size={24} /></span><strong>{project.name}</strong><small>{project.creationCount} 个创作 · {project.outputCount} 个成片</small></Link>)}</div>}
  </div>;
}
