import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Download, File, Film, Grid2X2, Heart, Image, List, Mic, Package, Search, Shirt, Sparkles, Upload, User, X } from 'lucide-react';
import { useWorkspace } from '../../components/UI';
import Products from '../products/Products';
import { assetApi, exportSingle, type Asset, type Category, type Section, type Tab } from './api';
import './assets.css';

const tabs: { key: Tab; label: string }[] = [{ key: 'PLATFORM', label: '平台生产' }, { key: 'UPLOAD', label: '我的上传' }, { key: 'FAVORITE', label: '我的收藏' }, { key: 'PRODUCT', label: 'SPU 商品' }];
const categories: { key: Category; label: string; icon: typeof Image }[] = [
  { key: 'GENERAL', label: '全部素材', icon: Image }, { key: 'MODEL', label: '模特库', icon: User },
  { key: 'OUTFIT', label: '穿搭库', icon: Shirt }, { key: 'SCENE', label: '场景库', icon: Image },
  { key: 'TEMPLATE', label: '套版模板', icon: Sparkles }, { key: 'VOICE', label: '声音', icon: Mic },
];
const groupTypes = [{ key: 'product', label: '按商品' }, { key: 'project', label: '按项目' }, { key: 'mode', label: '按创作方式' }] as const;
type GroupBy = typeof groupTypes[number]['key'];
const modeNames: Record<string, string> = { REMAKE: '复刻', QUICK: '简易', PRO: '专业' };
const date = (value: string | null) => value ? new Date(value).toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
const exportText = (asset: Asset) => asset.export.status === 'EXPORTED' ? `已导出 · ${date(asset.export.exportedAt)}` : '未导出';

function UploadDialog({ category, onClose, onDone }: { category: Category; onClose: () => void; onDone: (category: Category) => void }) {
  const { client } = useWorkspace();
  const [selected, setSelected] = useState<Category>(category);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.set('section', 'MATERIAL');
    form.set('category', selected);
    setError(''); setBusy(true);
    try { await assetApi.upload(client.id, form); onDone(selected); } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  }
  return <div className="f2-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="f2-dialog f2-upload-dialog" role="dialog" aria-modal="true" aria-label="上传生产资料">
    <header className="f2-dialog-head"><div><h2>上传生产资料</h2><p>上传后可在「我的上传」中管理和复用。</p></div><button className="f2-icon" aria-label="关闭" onClick={onClose}><X size={19} /></button></header>
    <form onSubmit={submit}><label className="f2-field">资料分类<select value={selected} onChange={(event) => setSelected(event.target.value as Category)}>{categories.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}</select></label>
      <label className="f2-field">选择文件<input name="file" type="file" multiple required /></label>
      <label className="f2-field">标签（可选）<input name="tags" placeholder="例如：春季、棚拍" /></label>
      {error && <p className="f2-error" role="alert">{error}</p>}<footer className="f2-dialog-actions"><span /><button className="f2-button" type="button" onClick={onClose}>取消</button><button className="f2-primary" disabled={busy} type="submit">{busy ? '上传中…' : '上传资料'}</button></footer>
    </form>
  </section></div>;
}

function AssetDetail({ id, query, onClose, onSelect, onChanged }: { id: string; query: URLSearchParams; onClose: () => void; onSelect: (id: string) => void; onChanged: () => void }) {
  const { client } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const detail = useQuery({ queryKey: ['f2-detail', client.id, id, query.toString()], queryFn: () => assetApi.detail(client.id, id, query) });
  const asset = detail.data;
  async function run(operation: () => Promise<unknown>) {
    setBusy(true); setError('');
    try { await operation(); await detail.refetch(); onChanged(); } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  }
  async function remove(asset: Asset) {
    if (!window.confirm(`确定删除「${asset.name}」？`)) return;
    setBusy(true); setError('');
    try { await assetApi.remove(client.id, asset.id); onChanged(); onClose(); } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  }
  return <div className="f2-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="f2-dialog f2-detail" role="dialog" aria-modal="true" aria-label="素材详情">
    <header className="f2-dialog-head"><div><span className="f2-kicker">素材详情</span><h2>{asset?.name ?? '素材详情'}</h2></div><button className="f2-icon" aria-label="关闭" onClick={onClose}><X size={19} /></button></header>
    {detail.isPending ? <p className="f2-message">正在加载详情…</p> : detail.error ? <p className="f2-error">{(detail.error as Error).message} <button onClick={() => detail.refetch()}>重试</button></p> : asset && <>
      <div className="f2-detail-body"><div className="f2-preview">
        {asset.type === 'VIDEO' && asset.url ? <video src={asset.url} controls poster={asset.thumbUrl ?? undefined} /> : asset.type === 'IMAGE' && (asset.url || asset.thumbUrl) ? <img src={asset.url || asset.thumbUrl || ''} alt={asset.name} /> : asset.type === 'AUDIO' && asset.url ? <audio src={asset.url} controls /> : <File size={42} />}
        <div className="f2-preview-nav"><button disabled={!asset.prevId} onClick={() => asset.prevId && onSelect(asset.prevId)}><ChevronLeft size={16} /> 上一个</button><button disabled={!asset.nextId} onClick={() => asset.nextId && onSelect(asset.nextId)}>下一个 <ChevronRight size={16} /></button></div>
      </div><div className="f2-detail-info"><h3>文件信息</h3><dl className="f2-facts"><dt>类型</dt><dd>{asset.type} · {asset.mime}</dd><dt>关联商品</dt><dd>{asset.sku?.name || asset.spu?.name || '未关联'}</dd><dt>项目</dt><dd>{asset.project?.name || '未关联'}</dd><dt>创作方式</dt><dd>{asset.creationMode ? modeNames[asset.creationMode] : '—'}</dd><dt>创建人</dt><dd>{asset.creator || '—'}</dd><dt>入库时间</dt><dd>{date(asset.createdAt)}</dd><dt>交付时间</dt><dd>{date(asset.deliveredAt)}</dd><dt>导出状态</dt><dd>{exportText(asset)} · {asset.export.count} 次</dd><dt>标签</dt><dd>{[...asset.tags.system, ...asset.tags.custom].join('、') || '暂无标签'}</dd></dl></div></div>
      {error && <p className="f2-error" role="alert">{error}</p>}
      <footer className="f2-dialog-actions"><button className="f2-button" disabled={busy} onClick={() => run(() => assetApi.favorite(client.id, asset))}><Heart size={15} fill={asset.favorite ? 'currentColor' : 'none'} />{asset.favorite ? '取消收藏' : '收藏'}</button><button className="f2-button" disabled={busy} onClick={() => { const value = window.prompt('编辑自定义标签，使用逗号分隔', asset.tags.custom.join('，')); if (value != null) run(() => assetApi.update(client.id, asset, value.split(/[,，]/).map((tag) => tag.trim()).filter(Boolean))); }}>编辑标签</button><button className="f2-button" disabled={busy} onClick={() => remove(asset)}>删除</button><span /><button className="f2-button" disabled title="剪映工程导出即将支持">剪映工程 · 即将支持</button><button className="f2-primary" disabled={busy} onClick={() => run(() => exportSingle(client.id, asset))}><Download size={15} />下载文件</button></footer>
    </>}
  </section></div>;
}

export default function AssetsPage() {
  const { client } = useWorkspace();
  const cache = useQueryClient();
  const [tab, setTab] = useState<Tab>('PLATFORM');
  const [section, setSection] = useState<Section>('OUTPUT');
  const [category, setCategory] = useState<Category>('GENERAL');
  const [by, setBy] = useState<GroupBy | ''>('');
  const [group, setGroup] = useState('');
  const [view, setView] = useState<'asset' | 'task'>('asset');
  const [layout, setLayout] = useState<'grid' | 'list'>('grid');
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [exportStatus, setExportStatus] = useState('');
  const [shop, setShop] = useState('');
  const [createdFrom, setCreatedFrom] = useState('');
  const [createdTo, setCreatedTo] = useState('');
  const [deliveredFrom, setDeliveredFrom] = useState('');
  const [deliveredTo, setDeliveredTo] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [detailId, setDetailId] = useState('');
  const [upload, setUpload] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [exportTaskId, setExportTaskId] = useState('');
  const params = useMemo(() => {
    const query = new URLSearchParams({ tab: tab === 'PRODUCT' ? 'PLATFORM' : tab, section, view, sort: 'createdAt:desc', page: String(page), pageSize: '24' });
    if (section === 'MATERIAL' && category !== 'GENERAL') query.set('category', category);
    if (section === 'OUTPUT' && by && group) query.set(({ product: 'spuId', project: 'projectId', mode: 'creationMode' })[by], group);
    for (const [key, value] of Object.entries({ q: search, type, exportStatus, shop, createdFrom, createdTo, deliveredFrom, deliveredTo })) if (value) query.set(key, value);
    return query;
  }, [tab, section, view, category, by, group, page, search, type, exportStatus, shop, createdFrom, createdTo, deliveredFrom, deliveredTo]);
  const counts = useQuery({ queryKey: ['f2-counts', client.id], queryFn: () => assetApi.counts(client.id) });
  const groups = useQuery({ queryKey: ['f2-groups', client.id, by], queryFn: () => assetApi.groups(client.id, 'OUTPUT', by || undefined), enabled: !!by && section === 'OUTPUT' && tab !== 'PRODUCT' });
  const materials = useQuery({ queryKey: ['f2-material-groups', client.id], queryFn: () => assetApi.groups(client.id, 'MATERIAL'), enabled: tab !== 'PRODUCT' });
  const assets = useQuery({ queryKey: ['f2-assets', client.id, params.toString()], queryFn: () => assetApi.list(client.id, params), enabled: tab !== 'PRODUCT' });
  const exportTask = useQuery({ queryKey: ['f2-export', client.id, exportTaskId], queryFn: () => assetApi.exportStatus(client.id, exportTaskId), enabled: !!exportTaskId, refetchInterval: (query) => ['SUCCEEDED', 'FAILED', 'CANCELED'].includes(query.state.data?.status ?? '') ? false : 2000 });
  useEffect(() => { if (exportTask.data?.status === 'SUCCEEDED') { cache.invalidateQueries({ queryKey: ['f2-assets', client.id] }); } }, [exportTask.data?.status, cache, client.id]);
  function changed() { cache.invalidateQueries({ queryKey: ['f2-assets', client.id] }); cache.invalidateQueries({ queryKey: ['f2-counts', client.id] }); cache.invalidateQueries({ queryKey: ['f2-groups', client.id] }); cache.invalidateQueries({ queryKey: ['f2-material-groups', client.id] }); }
  function resetSelection() { setPage(1); setSelected([]); setError(''); setNotice(''); }
  function chooseSection(next: Section, nextCategory: Category = 'GENERAL') { setSection(next); setCategory(nextCategory); setBy(''); setGroup(''); if (tab === 'PRODUCT') setTab('PLATFORM'); resetSelection(); }
  async function run(operation: () => Promise<void>) { setError(''); setNotice(''); setBusy(true); try { await operation(); changed(); } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); } }
  const rows = assets.data?.items ?? [];
  const allSelected = rows.length > 0 && rows.every((asset) => selected.includes(asset.id));
  function toggle(id: string) { setSelected((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]); }
  async function batch(action: string) {
    if (action === 'delete' && !window.confirm(`确定删除选中的 ${selected.length} 个素材？`)) return;
    let params: object = {};
    if (action === 'tag') {
      const value = window.prompt('输入标签，使用逗号分隔');
      if (value == null || !value.trim()) return;
      params = { tags: value.split(/[,，]/).map((tag) => tag.trim()).filter(Boolean) };
    }
    await run(async () => {
      const result = await assetApi.batch(client.id, selected, action, params);
      setNotice(`已处理 ${result.succeeded} 项${result.failed.length ? `，${result.failed.length} 项失败：${result.failed.map((item) => `${item.id} (${item.code})`).join('、')}` : ''}。`);
      setSelected(result.failed.map((item) => item.id));
    });
  }
  const heading = section === 'MATERIAL' ? categories.find((item) => item.key === category)?.label : by ? groupTypes.find((item) => item.key === by)?.label : '全部成片';
  return <div className="f2-layout">
    <aside className="f2-sidebar" aria-label="资产库分类"><div className="f2-sidebar-title"><span>资源中心</span><strong>资产库</strong></div><nav>
      <h2>成片</h2><button className={section === 'OUTPUT' && !by && tab !== 'PRODUCT' ? 'active' : ''} onClick={() => chooseSection('OUTPUT')}><Film size={16} />全部成片</button>
      {groupTypes.map((item) => <div key={item.key}><button className={section === 'OUTPUT' && by === item.key && tab !== 'PRODUCT' ? 'active' : ''} onClick={() => { setTab(tab === 'PRODUCT' ? 'PLATFORM' : tab); setSection('OUTPUT'); setBy(item.key); setGroup(''); resetSelection(); }}><span className="f2-side-dot" />{item.label}</button>
        {section === 'OUTPUT' && by === item.key && tab !== 'PRODUCT' && <div className="f2-groups">{groups.isPending ? <small>正在加载…</small> : groups.error ? <button onClick={() => groups.refetch()}>加载失败，重试</button> : !groups.data?.length ? <small>暂无分组</small> : groups.data.map((entry) => <button key={entry.key} className={group === entry.key ? 'active' : ''} onClick={() => { setGroup(group === entry.key ? '' : entry.key); resetSelection(); }}><span>{entry.label}</span><small>{entry.count}</small></button>)}</div>}
      </div>)}
      <h2>生产资料</h2>{categories.map((item) => { const Icon = item.icon; const count = materials.data?.find((entry) => entry.key === item.key)?.count; return <button key={item.key} className={section === 'MATERIAL' && category === item.key && tab !== 'PRODUCT' ? 'active' : ''} onClick={() => chooseSection('MATERIAL', item.key)}><Icon size={16} />{item.label}{count != null && <small>{count}</small>}</button>; })}
    </nav><div className="f2-sidebar-foot">素材与成片统一管理<br />支持下载后继续编辑</div></aside>
    <div className="f2-content"><div className="f2-heading"><div><span className="f2-kicker">LIBRARY / 资源中心</span><h1>资产库</h1><p>管理成片、生产资料与商品档案</p></div><button className="f2-primary" onClick={() => setUpload(true)}><Upload size={16} />上传资料</button></div>
      <div className="f2-tabs" role="tablist" aria-label="资产分库">{tabs.map((item) => <button role="tab" aria-selected={tab === item.key} key={item.key} onClick={() => { setTab(item.key); resetSelection(); }}>{item.label}<span>{counts.data ? counts.data[item.key === 'PRODUCT' ? 'SPU' : item.key] : '—'}</span></button>)}</div>
      {counts.error && <p className="f2-error">分库计数加载失败 <button onClick={() => counts.refetch()}>重试</button></p>}
      {tab === 'PRODUCT' ? <Products /> : <>
        <div className="f2-section-heading"><div><h2>{heading}</h2><p>{section === 'OUTPUT' ? '查看和导出团队制作的成片' : '将常用生产资料归集在一起'}</p></div><div className="f2-switch" role="group" aria-label="视图类型"><button aria-pressed={view === 'asset'} onClick={() => { setView('asset'); resetSelection(); }}>素材视图</button><button aria-pressed={view === 'task'} onClick={() => { setView('task'); resetSelection(); }}>任务视图</button></div></div>
        <div className="f2-filters"><label className="f2-search"><Search size={16} /><span className="f2-sr">搜索素材</span><input value={search} onChange={(event) => { setSearch(event.target.value); resetSelection(); }} placeholder="搜索名称、ID 或商品" /></label>
          <label>类型<select value={type} onChange={(event) => { setType(event.target.value); resetSelection(); }}><option value="">全部类型</option><option value="IMAGE">图片</option><option value="VIDEO">视频</option><option value="DOC">文档</option><option value="AUDIO">音频</option></select></label>
          <label>导出状态<select value={exportStatus} onChange={(event) => { setExportStatus(event.target.value); resetSelection(); }}><option value="">全部状态</option><option value="NOT_EXPORTED">未导出</option><option value="EXPORTED">已导出</option></select></label>
          <label>店铺<input value={shop} onChange={(event) => { setShop(event.target.value); resetSelection(); }} placeholder="全部店铺" /></label>
          <details><summary>更多筛选</summary><div className="f2-date-filters"><label>入库开始<input type="date" value={createdFrom} onChange={(event) => { setCreatedFrom(event.target.value); resetSelection(); }} /></label><label>入库结束<input type="date" value={createdTo} onChange={(event) => { setCreatedTo(event.target.value); resetSelection(); }} /></label><label>交付开始<input type="date" value={deliveredFrom} onChange={(event) => { setDeliveredFrom(event.target.value); resetSelection(); }} /></label><label>交付结束<input type="date" value={deliveredTo} onChange={(event) => { setDeliveredTo(event.target.value); resetSelection(); }} /></label></div></details>
        </div>
        <div className="f2-toolbar"><label><input type="checkbox" checked={allSelected} onChange={() => setSelected(allSelected ? selected.filter((id) => !rows.some((asset) => asset.id === id)) : [...new Set([...selected, ...rows.map((asset) => asset.id)])])} /> 全选本页</label><span>已选 {selected.length} 项</span>
          <button className="f2-button" disabled={!selected.length || busy} onClick={() => batch(tab === 'FAVORITE' ? 'unfavorite' : 'favorite')}><Heart size={14} />{tab === 'FAVORITE' ? '取消收藏' : '收藏'}</button><button className="f2-button" disabled={!selected.length || busy} onClick={() => batch('tag')}>打标签</button><button className="f2-button" disabled={!selected.length || busy} onClick={() => batch('delete')}>删除</button><button className="f2-button" disabled={!selected.length || busy} onClick={() => run(async () => { const result = await assetApi.exportBatch(client.id, selected); setExportTaskId(result.taskId); setNotice('批量导出任务已提交。'); })}><Download size={14} />批量导出</button>
          <span className="f2-spacer" /><span>共 {assets.data?.total ?? '—'} 条</span><div className="f2-layout-switch"><button aria-label="网格视图" aria-pressed={layout === 'grid'} onClick={() => setLayout('grid')}><Grid2X2 size={16} /></button><button aria-label="列表视图" aria-pressed={layout === 'list'} onClick={() => setLayout('list')}><List size={16} /></button></div>
        </div>
        {error && <p className="f2-error" role="alert">{error}</p>}{notice && <p className="f2-notice" role="status">{notice}</p>}
        {exportTaskId && <div className="f2-export-status" role="status">批量导出：{exportTask.error ? `查询失败：${(exportTask.error as Error).message}` : exportTask.data ? `${exportTask.data.status} · ${exportTask.data.progress}%` : '正在查询…'} {exportTask.data?.failed.length ? `· 失败：${exportTask.data.failed.map((item) => `${item.id} (${item.code})`).join('、')}` : ''} {exportTask.data?.downloadUrl && exportTask.data.status === 'SUCCEEDED' && <a href={exportTask.data.downloadUrl} download>下载压缩包</a>}{exportTask.error && <button onClick={() => exportTask.refetch()}>重试</button>}</div>}
        {assets.isPending ? <p className="f2-message">正在加载素材…</p> : assets.error ? <div className="f2-error">素材加载失败：{(assets.error as Error).message} <button onClick={() => assets.refetch()}>重试</button></div> : !rows.length ? <div className="f2-empty"><Package size={26} /><strong>暂无符合条件的{section === 'OUTPUT' ? '成片' : '资料'}</strong><span>{section === 'OUTPUT' ? '成片入库后会显示在这里。' : '上传自有资料，方便后续创作复用。'}</span>{section === 'MATERIAL' && <button className="f2-button" onClick={() => setUpload(true)}>上传资料</button>}</div> : <div className={layout === 'grid' ? 'f2-asset-grid' : 'f2-asset-list'}>{rows.map((asset) => <article className="f2-asset-card" key={asset.id}>
          <div className="f2-asset-image"><button className="f2-asset-preview" onClick={() => setDetailId(asset.id)} aria-label={`查看${asset.name}`}>{asset.thumbUrl ? <img src={asset.thumbUrl} alt="" /> : asset.type === 'VIDEO' ? <Film size={30} /> : asset.type === 'AUDIO' ? <Mic size={30} /> : <Image size={30} />}</button><label className="f2-card-check"><input aria-label={`选择${asset.name}`} type="checkbox" checked={selected.includes(asset.id)} onChange={() => toggle(asset.id)} /></label><span className="f2-type">{asset.type}</span></div>
          <div className="f2-asset-copy"><button className="f2-asset-title" onClick={() => setDetailId(asset.id)}>{asset.name}</button><p>{asset.sku?.name || asset.spu?.name || asset.project?.name || '未关联商品'}</p><small>{exportText(asset)}</small></div><div className="f2-card-actions"><button aria-label={`${asset.favorite ? '取消收藏' : '收藏'}${asset.name}`} disabled={busy} onClick={() => run(async () => { await assetApi.favorite(client.id, asset); })}><Heart size={15} fill={asset.favorite ? 'currentColor' : 'none'} /></button><button aria-label={`导出${asset.name}`} disabled={busy} onClick={() => run(async () => { await exportSingle(client.id, asset); setNotice('文件已导出。'); })}><Download size={15} /></button></div>
        </article>)}</div>}
        {assets.data && assets.data.total > assets.data.pageSize && <div className="f2-pagination"><button disabled={page <= 1} onClick={() => { setPage(page - 1); setSelected([]); }}>上一页</button><span>第 {page} 页</span><button disabled={page * assets.data.pageSize >= assets.data.total} onClick={() => { setPage(page + 1); setSelected([]); }}>下一页</button></div>}
      </>}
    </div>
    {upload && <UploadDialog category={section === 'MATERIAL' ? category : 'GENERAL'} onClose={() => setUpload(false)} onDone={(uploadedCategory) => { setUpload(false); setTab('UPLOAD'); setSection('MATERIAL'); setCategory(uploadedCategory); resetSelection(); setNotice('资料上传成功。'); changed(); }} />}
    {detailId && <AssetDetail id={detailId} query={params} onClose={() => setDetailId('')} onSelect={setDetailId} onChanged={changed} />}
  </div>;
}
