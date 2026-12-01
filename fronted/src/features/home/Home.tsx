import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Clapperboard, FileVideo, Layers, MessageSquareText, Play, Search, Video } from 'lucide-react';
import { request } from '../../api';
import { useWorkspace } from '../../components/UI';
import type { CreationMode, CreationStage, HomeData, PageResult, ProductSummary } from '../../types';

const modes: { id: CreationMode; title: string; description: string; icon: typeof Video }[] = [
  { id: 'REMAKE', title: '复刻', description: '参考视频，替换自己的商品', icon: Clapperboard },
  { id: 'QUICK', title: '简易', description: '选择卖点，快速生成方案', icon: Video },
  { id: 'PRO', title: '专业', description: '对话确定方向，精细调整', icon: MessageSquareText },
  { id: 'STORY', title: '故事', description: '以短剧叙事呈现商品', icon: Layers },
];
const stageLabels: Record<CreationStage, string> = {
  DRAFT: '草稿', GUIDING: '选择创作方向', PLANNING: '方案生成中', PLAN_READY: '方案待确认',
  STORYBOARDING: '分镜生成中', STORYBOARD_READY: '分镜待确认', ESTIMATING: '费用估算中',
  AWAITING_COST_CONFIRM: '费用待确认', RENDERING: '出片中', DONE: '已完成', FAILED: '处理失败', CANCELED: '已取消',
};
export const useHome = (clientId: string) => useQuery({
  queryKey: ['home', clientId],
  queryFn: () => request<HomeData>(`/clients/${encodeURIComponent(clientId)}/home`),
});

function weekStart() {
  const now = new Date();
  const day = (now.getDay() + 6) % 7;
  now.setHours(0, 0, 0, 0);
  now.setDate(now.getDate() - day);
  return now.toISOString();
}

export default function Home() {
  const { client } = useWorkspace();
  const navigate = useNavigate();
  const home = useHome(client.id);
  const [mode, setMode] = useState<CreationMode>('REMAKE');
  const [query, setQuery] = useState('');
  const [product, setProduct] = useState<ProductSummary | null>(null);
  const [idea, setIdea] = useState('');
  const [preview, setPreview] = useState<HomeData['recentOutputs'][number] | null>(null);
  const products = useQuery({
    queryKey: ['home-products', client.id, query],
    queryFn: () => request<PageResult<ProductSummary>>(`/clients/${encodeURIComponent(client.id)}/products?q=${encodeURIComponent(query)}&page=1&pageSize=8`),
    enabled: query.trim().length > 0 && !product,
  });
  const pending = useQuery({
    queryKey: ['home-pending-products', client.id],
    queryFn: () => request<PageResult<ProductSummary>>(`/clients/${encodeURIComponent(client.id)}/products?dossierStatus=PENDING_REVIEW&page=1&pageSize=1`),
  });
  const usage = useQuery({
    queryKey: ['home-week-usage', client.id],
    queryFn: () => request<{ totalEst: string; totalActual: string | null }>(`/clients/${encodeURIComponent(client.id)}/usage?from=${encodeURIComponent(weekStart())}`),
  });
  const start = () => {
    const params = new URLSearchParams();
    if (product) params.set('productId', product.id);
    if (idea.trim()) params.set('idea', idea.trim());
    navigate(`/create/${mode.toLowerCase()}${params.size ? `?${params}` : ''}`);
  };
  const creations = home.data?.recent ?? [];
  const missingTasks = (home.data?.running ?? []).filter((task) => !creations.some((creation) => creation.id === task.creationId));
  return <div className="f1-home">
    <div className="f1-page-heading"><div><span className="f1-eyebrow">创作工作台</span><h1>新建视频</h1><p>从商品和想法开始，选择适合的创作方式</p></div><Link to="/projects" className="f1-text-link">查看全部项目 <ArrowRight size={15} /></Link></div>
    <div className="f1-home-grid">
      <div className="f1-home-main">
        <section className="f1-create-panel">
          <div className="f1-mode-grid" role="group" aria-label="创作方式">
            {modes.map((item) => <button type="button" key={item.id} className={`f1-mode ${mode === item.id ? 'is-selected' : ''}`} disabled={item.id === 'STORY'} onClick={() => setMode(item.id)} aria-pressed={mode === item.id}>
              <item.icon size={19} /><span><strong>{item.title}</strong><small>{item.description}</small></span>{item.id === 'STORY' && <em>即将上线</em>}
            </button>)}
          </div>
          <div className="f1-create-fields">
            <div className="f1-product-search"><label htmlFor="f1-product">商品 SKU <span>可稍后选择</span></label><div className="f1-input-wrap"><Search size={16} /><input id="f1-product" value={product ? `${product.name}${product.specLabel ? ` · ${product.specLabel}` : ''}` : query} onChange={(event) => { setProduct(null); setQuery(event.target.value); }} placeholder="搜索商品名称或 SKU" /></div>
              {query.trim() && !product && <div className="f1-search-results">{products.isPending ? <p>正在搜索</p> : products.error ? <p>商品暂时无法加载</p> : products.data?.items?.length ? products.data.items.map((item) => <button type="button" key={item.id} onClick={() => { setProduct(item); setQuery(''); }}>{item.name}<small>{[item.skuCode, item.specLabel].filter(Boolean).join(' · ')}</small></button>) : <p>未找到商品 <Link to="/products">前往商品库</Link></p>}</div>}
            </div>
            <label className="f1-idea">创作想法 <span>选填</span><input value={idea} onChange={(event) => setIdea(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') start(); }} placeholder="用一句话描述这条视频想表达什么" /></label>
            <button className="f1-primary f1-start" onClick={start}>开始创作 <ArrowRight size={16} /></button>
          </div>
          <p className="f1-create-hint">复刻可从参考视频开始；商品和细节可在后续步骤中补充</p>
        </section>
        <section className="f1-section"><div className="f1-section-head"><div><h2>进行中的创作</h2><p>继续查看进度与下一步</p></div></div>
          {home.isPending ? <div className="f1-empty">正在加载创作</div> : home.error ? <div className="f1-empty">暂时无法加载创作 <button onClick={() => home.refetch()}>重试</button></div> : !creations.length && !missingTasks.length ? <div className="f1-empty"><FileVideo size={22} /><span>还没有创作，从上方选择一种方式开始</span></div> : <div className="f1-creation-list">
            {creations.slice(0, 5).map((item) => <Link key={item.id} to={`/creations/${item.id}`} className="f1-creation-row"><div className="f1-thumb">{item.coverUrl ? <img src={item.coverUrl} alt="" /> : <FileVideo size={18} />}</div><div className="f1-creation-title"><strong>{item.title}</strong><small>{modes.find((entry) => entry.id === item.mode)?.title ?? item.mode}{item.productName ? ` · ${item.productName}` : ''}</small></div><span className="f1-stage">{stageLabels[item.stage] ?? item.stage}</span><div className="f1-progress"><span><i style={{ width: `${Math.max(0, Math.min(100, item.progress || 0))}%` }} /></span><small>{item.progress || 0}%</small></div><ArrowRight size={15} /></Link>)}
            {missingTasks.slice(0, Math.max(0, 5 - creations.length)).map((task) => <Link key={task.id} to={`/creations/${task.creationId}`} className="f1-creation-row"><div className="f1-thumb"><FileVideo size={18} /></div><div className="f1-creation-title"><strong>创作任务</strong><small>{task.message || '正在处理'}</small></div><span className="f1-stage">{task.status === 'QUEUED' ? '排队中' : task.status === 'RUNNING' ? '处理中' : task.status}</span><div className="f1-progress"><span><i style={{ width: `${Math.max(0, Math.min(100, task.progress || 0))}%` }} /></span><small>{task.progress || 0}%</small></div><ArrowRight size={15} /></Link>)}
          </div>}
        </section>
        <section className="f1-section"><div className="f1-section-head"><div><h2>最近成片</h2><p>预览或导出，继续完成后期制作</p></div><Link to="/assets" className="f1-text-link">进入资产库 <ArrowRight size={15} /></Link></div>
          {home.isPending ? <div className="f1-empty">正在加载成片</div> : home.error ? <div className="f1-empty">暂时无法加载成片</div> : !home.data?.recentOutputs?.length ? <div className="f1-empty"><FileVideo size={22} /><span>成片将在出片完成后显示在这里</span></div> : <div className="f1-output-grid">{home.data.recentOutputs.slice(0, 4).map((output) => <article key={output.id} className="f1-output"><button className="f1-output-image" type="button" onClick={() => setPreview(output)} aria-label={`预览${output.name}`}>{output.thumbUrl ? <img src={output.thumbUrl} alt="" /> : <FileVideo size={24} />}<span><Play size={14} fill="currentColor" /></span></button><strong>{output.name}</strong><a href={`/api/clients/${encodeURIComponent(client.id)}/assets/${encodeURIComponent(output.id)}/export?format=FILE`}>导出</a></article>)}</div>}
        </section>
      </div>
      <aside className="f1-insights" aria-label="工作台信息">
        <section><h2>商品库状态</h2><p>待审核档案</p><strong>{pending.isPending ? '—' : pending.error ? '暂不可用' : pending.data?.total ?? '—'} <small>个 SKU</small></strong><Link to="/products">前往商品库 <ArrowRight size={14} /></Link></section>
        <section><h2>本周模型调用</h2><p>预估费用</p><strong>{usage.isPending ? '—' : usage.error ? '暂不可用' : `¥ ${usage.data?.totalEst ?? '0.00'}`}</strong><small>实际费用以供应商核对为准</small></section>
        <section><h2>知识库热点</h2><p>品牌知识与平台规则将在这里汇总</p><Link to="/knowledge">了解知识库 <ArrowRight size={14} /></Link></section>
      </aside>
    </div>
    {preview && <div className="f1-modal-backdrop" onClick={() => setPreview(null)}><section className="f1-preview" role="dialog" aria-modal="true" aria-label={`预览${preview.name}`} onClick={(event) => event.stopPropagation()}><div><strong>{preview.name}</strong><button onClick={() => setPreview(null)}>关闭</button></div>{preview.url ? <video controls autoPlay src={preview.url} /> : <p>暂无可预览文件</p>}</section></div>}
  </div>;
}
