import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, Package, X } from 'lucide-react';
import { useWorkspace } from '../../components/UI';
import { productApi, type Dimension, type Dossier, type DossierStatus, type Owner, type Sku, type SpuSummary } from './api';

const statusText: Record<DossierStatus, string> = {
  NONE: '未解析', ANALYZING: '解析中', PENDING_REVIEW: '待审核', APPROVED: '已审核', FAILED: '解析失败',
};

function Completeness({ value }: { value: number }) {
  return <div className="f2-completeness" aria-label={`资料完整度 ${value}%`}><span><i style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></span><small>{value}%</small></div>;
}

function DossierReview({ owner, onClose }: { owner: Owner; onClose: () => void }) {
  const { client } = useWorkspace();
  const cache = useQueryClient();
  const [version, setVersion] = useState('');
  const [dimensions, setDimensions] = useState<Dimension[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const query = useQuery({
    queryKey: ['f2-dossier', client.id, owner.type, owner.id, version],
    queryFn: () => productApi.dossier(client.id, owner, version ? Number(version) : undefined),
  });
  useEffect(() => { if (query.data) setDimensions(query.data.dimensions); }, [query.data]);
  const dossier = query.data;
  const editable = !!dossier && !version && dossier.draftVersion != null;
  const unconfirmed = dimensions.some((dimension) => dimension.items.some((item) => !item.confirmed));
  async function action(operation: () => Promise<Dossier | unknown>, message: string) {
    setBusy(true); setError(''); setNotice('');
    try {
      await operation();
      await Promise.all([query.refetch(), cache.invalidateQueries({ queryKey: ['f2-products', client.id] }), cache.invalidateQueries({ queryKey: ['f2-sku', client.id] })]);
      setNotice(message);
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }
  function updateItem(dimensionKey: string, itemId: string, update: { text?: string; confirmed?: boolean }) {
    setDimensions((current) => current.map((dimension) => dimension.key === dimensionKey
      ? { ...dimension, items: dimension.items.map((item) => item.id === itemId ? { ...item, ...update } : item) } : dimension));
  }
  return <div className="f2-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="f2-dialog f2-review" role="dialog" aria-modal="true" aria-label={`${owner.name}解析档案`}>
      <header className="f2-dialog-head"><div><span className="f2-kicker">{owner.type} 商品档案</span><h2>{owner.name}</h2><p>逐条核对解析结果，确认后用于后续创作。</p></div><button className="f2-icon" aria-label="关闭" onClick={onClose}><X size={19} /></button></header>
      {query.isPending ? <p className="f2-message">正在加载档案…</p> : query.error ? <div className="f2-error">{(query.error as Error).message} <button onClick={() => query.refetch()}>重试</button></div> : dossier && <>
        <div className="f2-review-bar"><div><strong>{statusText[dossier.status]}</strong><span>当前生效 {dossier.currentVersion == null ? '无' : `v${dossier.currentVersion}`} · 草稿 {dossier.draftVersion == null ? '无' : `v${dossier.draftVersion}`}</span></div>
          <label>查看版本 <select aria-label="档案版本" value={version} onChange={(event) => setVersion(event.target.value)}><option value="">当前草稿 / 生效版本</option>{dossier.versions.map((item) => <option key={item.version} value={item.version}>v{item.version} · {statusText[item.status]}</option>)}</select></label>
        </div>
        {version && <p className="f2-note">历史版本仅供查看，不会覆盖当前生效档案。</p>}
        {!dimensions.length && <div className="f2-empty"><Package size={25} /><strong>暂无解析维度</strong><span>可发起解析，生成待审核草稿。</span></div>}
        <div className="f2-dimensions">{dimensions.map((dimension) => <section className="f2-dimension" key={dimension.key}><h3>{dimension.label}</h3>{dimension.items.length ? dimension.items.map((item) => <div className="f2-dimension-item" key={item.id}>
          <label><input type="checkbox" checked={item.confirmed} disabled={!editable} onChange={(event) => updateItem(dimension.key, item.id, { confirmed: event.target.checked })} /><span className="f2-sr">确认{dimension.label}：{item.text}</span></label>
          <div><input aria-label={`${dimension.label}条目`} value={item.text} readOnly={!editable} onChange={(event) => updateItem(dimension.key, item.id, { text: event.target.value })} /><small>{item.source === 'AI' ? 'AI 解析' : '人工填写'} · {item.confirmed ? '已确认' : '待确认'}</small></div>
        </div>) : <p className="f2-muted">暂无条目</p>}</section>)}</div>
        {error && <p className="f2-error" role="alert">{error}</p>}{notice && <p className="f2-notice" role="status">{notice}</p>}
        <footer className="f2-dialog-actions"><button className="f2-button" disabled={busy} onClick={() => action(() => productApi.analyze(client.id, owner), '解析任务已提交，请稍后刷新查看。')}>重新解析</button><span />
          {editable && <><button className="f2-button" disabled={busy} onClick={() => action(() => productApi.save(client.id, owner, dimensions, dossier.draftVersion), '草稿已保存。')}>保存草稿</button><button className="f2-primary" disabled={busy || unconfirmed} title={unconfirmed ? '请先逐条确认' : ''} onClick={() => action(async () => { await productApi.save(client.id, owner, dimensions, dossier.draftVersion); return productApi.approve(client.id, owner); }, '档案已确认并生效。')}>确认并生效</button></>}
        </footer>
      </>}
    </section>
  </div>;
}

function SkuDetail({ id, onClose, onReview }: { id: string; onClose: () => void; onReview: (owner: Owner) => void }) {
  const { client } = useWorkspace();
  const query = useQuery({ queryKey: ['f2-sku', client.id, id], queryFn: () => productApi.sku(client.id, id) });
  const sku: Sku | undefined = query.data;
  return <div className="f2-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="f2-dialog f2-sku-dialog" role="dialog" aria-modal="true" aria-label="SKU 详情">
    <header className="f2-dialog-head"><div><span className="f2-kicker">SKU 详情</span><h2>{sku?.name ?? '商品详情'}</h2><p>{sku?.skuCode} {sku?.specLabel && `· ${sku.specLabel}`}</p></div><button className="f2-icon" aria-label="关闭" onClick={onClose}><X size={19} /></button></header>
    {query.isPending ? <p className="f2-message">正在加载商品…</p> : query.error ? <div className="f2-error">{(query.error as Error).message} <button onClick={() => query.refetch()}>重试</button></div> : sku && <>
      <div className="f2-sku-summary"><div><span>资料完整度</span><Completeness value={sku.completeness} /><small>完整度仅供参考，不阻断创作。</small></div><div><span>生效档案</span><strong>{sku.effectiveDossier ? `${sku.effectiveDossier.ownerType} · v${sku.effectiveDossier.version}` : '无已审核档案'}</strong><small>{sku.effectiveDossier?.ownerType === 'SPU' ? '当前回落使用所属 SPU 档案' : sku.effectiveDossier ? '使用 SKU 自有档案' : '请先审核 SKU 或 SPU 档案'}</small></div></div>
      <h3>资料检查</h3><div className="f2-checks">{sku.completenessItems.map((item) => <div key={item.key}><strong>{item.done ? '已填写' : '待完善'} · {item.label}</strong><small>{item.hint}</small></div>)}</div>
      <h3>商品事实</h3><dl className="f2-facts"><dt>卖点</dt><dd>{sku.facts.sellingPoints.join('、') || '未填写'}</dd><dt>规格</dt><dd>{sku.facts.specs.map((spec) => `${spec.name}：${spec.value}`).join(' / ') || '未填写'}</dd><dt>价格</dt><dd>¥{sku.facts.price.list}{sku.facts.price.promo != null && ` · 活动价 ¥${sku.facts.price.promo}`}</dd><dt>禁用词</dt><dd>{sku.facts.bannedWords.join('、') || '无'}</dd><dt>继承卖点</dt><dd>{sku.inheritedFacts.sellingPoints.join('、') || '无'}</dd><dt>继承禁用词</dt><dd>{sku.inheritedFacts.bannedWords.join('、') || '无'}</dd><dt>关联素材</dt><dd>图片 {sku.assetCounts.image} · 视频 {sku.assetCounts.video} · 参考片 {sku.assetCounts.ref}</dd></dl>
      <footer className="f2-dialog-actions"><span /><button className="f2-primary" onClick={() => onReview({ type: 'SKU', id: sku.id, name: sku.name })}>查看 SKU 档案</button></footer>
    </>}
  </section></div>;
}

export default function Products() {
  const { client } = useWorkspace();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState('');
  const [skuId, setSkuId] = useState('');
  const [owner, setOwner] = useState<Owner | null>(null);
  const query = useQuery({ queryKey: ['f2-products', client.id, search, page], queryFn: () => productApi.list(client.id, new URLSearchParams({ q: search, page: String(page), pageSize: '24' })) });
  const spu = useQuery({ queryKey: ['f2-products', client.id, 'spu', expanded], queryFn: () => productApi.spu(client.id, expanded), enabled: !!expanded });
  function expand(item: SpuSummary) { setExpanded((current) => current === item.id ? '' : item.id); }
  return <div className="f2-products">
    <div className="f2-section-heading"><div><h2>SPU 商品</h2><p>以商品归集 SKU 和已审核的解析档案</p></div><label className="f2-search"><span className="f2-sr">搜索商品</span><input placeholder="搜索商品名称或编码" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} /></label></div>
    {query.isPending ? <p className="f2-message">正在加载商品…</p> : query.error ? <div className="f2-error">商品加载失败：{(query.error as Error).message} <button onClick={() => query.refetch()}>重试</button></div> : !query.data?.items.length ? <div className="f2-empty"><Package size={25} /><strong>暂无商品</strong><span>商品入库后可在这里查看与审核解析档案。</span></div> : <div className="f2-product-table">
      <div className="f2-product-header"><span>商品 / SKU</span><span>品牌 / 店铺</span><span>资料完整度</span><span>档案状态</span><span>操作</span></div>
      {query.data.items.map((item) => <div key={item.id}><div className="f2-product-row">
        <button className="f2-product-name" aria-expanded={expanded === item.id} onClick={() => expand(item)}>{expanded === item.id ? <ChevronDown size={16} /> : <ChevronRight size={16} />}<span className="f2-product-thumb">{item.coverUrl ? <img src={item.coverUrl} alt="" /> : <Package size={20} />}</span><span><strong>{item.name}</strong><small>{item.category || '未分类'} · {item.skuCount} 个 SKU</small></span></button>
        <span>{item.brand || '—'}<small>{item.shop || '未关联店铺'}</small></span><Completeness value={item.completeness} /><span>{statusText[item.dossierStatus]}</span><button className="f2-link" onClick={() => setOwner({ type: 'SPU', id: item.id, name: item.name })}>审核 SPU 档案</button>
      </div>{expanded === item.id && <div className="f2-sku-list">{spu.isPending ? <p>正在加载 SKU…</p> : spu.error ? <p className="f2-error">{(spu.error as Error).message} <button onClick={() => spu.refetch()}>重试</button></p> : spu.data?.skus.map((sku) => <div className="f2-sku-row" key={sku.id}><div><strong>{sku.name}</strong><small>{sku.skuCode || '未设置编码'} {sku.specLabel && `· ${sku.specLabel}`}</small></div><Completeness value={sku.completeness} /><span>{statusText[sku.dossierStatus]}<small>{sku.effectiveDossier?.ownerType === 'SPU' ? '回落 SPU 档案' : sku.effectiveDossier ? 'SKU 档案生效' : '无生效档案'}</small></span><button className="f2-link" onClick={() => setSkuId(sku.id)}>查看 SKU</button><button className="f2-link" onClick={() => setOwner({ type: 'SKU', id: sku.id, name: sku.name })}>审核档案</button></div>)}</div>}</div>)}
    </div>}
    {query.data && query.data.total > query.data.pageSize && <div className="f2-pagination"><button disabled={page <= 1} onClick={() => setPage(page - 1)}>上一页</button><span>第 {page} 页 · 共 {query.data.total} 条</span><button disabled={page * query.data.pageSize >= query.data.total} onClick={() => setPage(page + 1)}>下一页</button></div>}
    {skuId && !owner && <SkuDetail id={skuId} onClose={() => setSkuId('')} onReview={setOwner} />}
    {owner && <DossierReview key={`${owner.type}-${owner.id}`} owner={owner} onClose={() => setOwner(null)} />}
  </div>;
}
