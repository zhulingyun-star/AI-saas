import { useMemo, useState } from 'react';
import {
  ChevronDown,
  Download,
  Film,
  Heart,
  Image as ImageIcon,
  LayoutGrid,
  Layers,
  List,
  Search,
  SlidersHorizontal,
  Upload,
  CheckSquare,
  FolderOpen,
} from 'lucide-react';
import { useWorkspace } from '../../components/UI';
import { CATEGORY_TREE, MATERIALS, type Kind, type Material } from './data';
import { ChipRow, Empty, Pager, Select } from './parts';
import AssetDetail from './AssetDetail';

type Mode = 'production' | 'uploads' | 'favorites';
const KINDS: [Kind, string, typeof ImageIcon][] = [
  ['image', '图片', ImageIcon],
  ['video', '视频', Film],
  ['album', '图文', Layers],
];

/** 素材视图：左侧分类 + 右侧 搜索/筛选/工具条/卡片网格/分页。成片产出、我的上传、我的收藏共用。 */
export default function MaterialView({ mode }: { mode: Mode }) {
  const { notify } = useWorkspace();
  const [cat, setCat] = useState('all');
  const [open, setOpen] = useState<string[]>([CATEGORY_TREE[0].series]);
  const [q, setQ] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [entry, setEntry] = useState('全部');
  const [status, setStatus] = useState('全部');
  /** 这一页里刚导出的：素材 id → 导出时间 */
  const [exported, setExported] = useState<Record<string, string>>({});
  const [kind, setKind] = useState<Kind>(mode === 'uploads' ? 'video' : 'image');
  const [layout, setLayout] = useState<'grid' | 'list'>('grid');
  const [sort, setSort] = useState(mode === 'uploads' ? '最早' : '最新');
  const [picked, setPicked] = useState<string[]>([]);
  const [favs, setFavs] = useState(() => MATERIALS.filter((m) => m.fav).map((m) => m.id));
  const [detail, setDetail] = useState<number | null>(null);

  const base = useMemo(
    () =>
      (mode === 'favorites'
        ? MATERIALS.filter((m) => favs.includes(m.id))
        : mode === 'uploads'
          ? MATERIALS.slice(0, 12)
          : MATERIALS
      ).map((m) =>
        exported[m.id] ? { ...m, status: '已导出' as const, exportedAt: exported[m.id] } : m,
      ),
    [mode, favs, exported],
  );
  /** 导出：单个或批量下载，记下导出时间。现在是示例数据，不会真的下载文件 */
  const doExport = (ids: string[]) => {
    const d = new Date();
    const at = `${d.getMonth() + 1}/${String(d.getDate()).padStart(2, '0')} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
    setExported((x) => ({ ...x, ...Object.fromEntries(ids.map((id) => [id, at])) }));
    notify(`已导出 ${ids.length} 个素材（示例数据，未生成下载文件）`);
    setPicked([]);
  };
  const counts = useMemo(
    () => Object.fromEntries(KINDS.map(([k]) => [k, base.filter((m) => m.kind === k).length])),
    [base],
  );
  const list = useMemo(() => {
    const r = base.filter(
      (m) =>
        m.kind === kind &&
        (cat === 'all' || cat === m.product || cat === m.series) &&
        (!q || (m.name + m.file + m.product).includes(q)) &&
        (entry === '全部' || m.entry === entry) &&
        (status === '全部' || m.status === status),
    );
    return sort === '最早' ? [...r].reverse() : r;
  }, [base, kind, cat, q, entry, status, sort]);
  const allPicked = list.length > 0 && list.every((m) => picked.includes(m.id));
  const reset = () => {
    setEntry('全部');
    setStatus('全部');
    setQ('');
  };
  const togglePick = (id: string) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  return (
    <>
      {mode !== 'production' && (
        <header className="al-head">
          <div>
            <h1>{mode === 'uploads' ? '我的上传' : '我的收藏'}</h1>
            <p>
              {mode === 'uploads'
                ? '上传并管理图片、视频，随时筛选和复用'
                : '集中查看团队在当前客户下收藏的素材'}
            </p>
          </div>
          {mode === 'uploads' && (
            <button type="button" className="al-btn dark">
              <Upload size={14} aria-hidden="true" />
              上传素材
            </button>
          )}
        </header>
      )}
      <div className="al-work">
        <aside className="al-cats" aria-label="素材分类">
          <div className="al-cats-h">素材分类</div>
          <button
            type="button"
            className={`al-cat${cat === 'all' ? ' on' : ''}`}
            onClick={() => setCat('all')}
          >
            <Layers size={15} aria-hidden="true" />
            <span>全部素材</span>
            <small>{base.length}</small>
          </button>
          <button
            type="button"
            className={`al-cat${cat === 'none' ? ' on' : ''}`}
            onClick={() => setCat('none')}
          >
            <FolderOpen size={15} aria-hidden="true" />
            <span>未分类</span>
            <small>0</small>
          </button>
          <div className="al-cats-g">系列 / 商品</div>
          {CATEGORY_TREE.map((s) => {
            const isOpen = open.includes(s.series);
            return (
              <div key={s.series}>
                <button
                  type="button"
                  className={`al-cat series${cat === s.series ? ' on' : ''}`}
                  aria-expanded={isOpen}
                  onClick={() => {
                    setCat(s.series);
                    setOpen((o) => (isOpen ? o.filter((x) => x !== s.series) : [...o, s.series]));
                  }}
                >
                  <ChevronDown size={13} className={isOpen ? '' : 'closed'} aria-hidden="true" />
                  <span>{s.series}</span>
                  <small>{base.filter((m) => m.series === s.series).length}</small>
                </button>
                {isOpen &&
                  s.products.map((p) => (
                    <button
                      key={p}
                      type="button"
                      className={`al-cat sub${cat === p ? ' on' : ''}`}
                      onClick={() => setCat(p)}
                    >
                      <span className="al-cat-thumb" aria-hidden="true" />
                      <span>{p}</span>
                      <small>{base.filter((m) => m.product === p).length}</small>
                    </button>
                  ))}
              </div>
            );
          })}
        </aside>

        <section className="al-main" aria-label="素材列表">
          <div className="al-searchrow">
            <label className="al-search">
              <Search size={15} aria-hidden="true" />
              <input
                placeholder="搜索素材名称、ID、商品"
                aria-label="搜索素材"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </label>
            <button
              type="button"
              className={`al-more${showFilters ? ' on' : ''}`}
              aria-expanded={showFilters}
              onClick={() => setShowFilters(!showFilters)}
            >
              <SlidersHorizontal size={14} aria-hidden="true" />
              {showFilters ? '收起筛选' : '展开筛选'}
              <ChevronDown size={13} className={showFilters ? 'up' : ''} aria-hidden="true" />
            </button>
          </div>
          {showFilters && (
            <>
              <div className="al-fields">
                <Select
                  label={mode === 'production' ? '店铺' : '素材用途'}
                  value={mode === 'production' ? '全部店铺' : '全部用途'}
                  options={
                    mode === 'production'
                      ? ['全部店铺', '轻羽旗舰店', '跑跳官方店']
                      : ['全部用途', '商品图', '参考片', '口播']
                  }
                />
                <DateField label="入库时间" />
                {mode !== 'uploads' && <DateField label="交付时间" />}
                <button type="button" className="al-btn ghost al-reset" onClick={reset}>
                  重置
                </button>
              </div>
              <div className="al-groups">
                {mode !== 'uploads' && (
                  <ChipRow
                    label="入库类型"
                    options={['全部', '已选用', '其他']}
                    value={entry}
                    onChange={setEntry}
                  />
                )}
                <ChipRow
                  label="导出状态"
                  options={['全部', '未导出', '已导出', '已归档']}
                  value={status}
                  onChange={setStatus}
                />
              </div>
            </>
          )}
          <div className="al-toolbar">
            <div className="al-seg" role="group" aria-label="素材类型">
              {KINDS.map(([k, label, Icon]) => (
                <button
                  key={k}
                  type="button"
                  className={kind === k ? 'on' : ''}
                  aria-pressed={kind === k}
                  onClick={() => setKind(k)}
                >
                  <Icon size={13} aria-hidden="true" />
                  {label}
                  <small>{counts[k] ?? 0}</small>
                </button>
              ))}
            </div>
            <div className="al-toolbar-r">
              <Select
                label="批量操作"
                hideLabel
                pill
                value="批量操作"
                options={['批量操作', '加入收藏', '归档', '改商品']}
              />
              <button
                type="button"
                className="al-btn dark"
                disabled={!picked.length}
                onClick={() => doExport(picked)}
              >
                <Download size={14} aria-hidden="true" />
                导出{picked.length ? ` · ${picked.length}` : ''}
              </button>
            </div>
          </div>
          <div className="al-results">
            <div className="al-results-l">
              <label className="al-check">
                <input
                  type="checkbox"
                  checked={allPicked}
                  onChange={() => setPicked(allPicked ? [] : list.map((m) => m.id))}
                />
                全选
              </label>
              <span>已选 {picked.length} 个</span>
              <span>
                共 {list.length} 个{KINDS.find(([k]) => k === kind)?.[1]}
              </span>
            </div>
            <div className="al-results-r">
              <div className="al-switch" role="group" aria-label="展示方式">
                <button
                  type="button"
                  aria-label="列表"
                  aria-pressed={layout === 'list'}
                  className={layout === 'list' ? 'on' : ''}
                  onClick={() => setLayout('list')}
                >
                  <List size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="网格"
                  aria-pressed={layout === 'grid'}
                  className={layout === 'grid' ? 'on' : ''}
                  onClick={() => setLayout('grid')}
                >
                  <LayoutGrid size={14} aria-hidden="true" />
                </button>
              </div>
              <Select
                label="排序"
                hideLabel
                pill
                value={sort}
                options={['最新', '最早']}
                onChange={setSort}
              />
            </div>
          </div>
          {list.length === 0 ? (
            <Empty
              title="没有找到符合条件的素材"
              hint="请调整筛选条件或切换素材类型。"
              action={
                <button type="button" className="al-btn" onClick={reset}>
                  清空筛选条件
                </button>
              }
            />
          ) : layout === 'grid' ? (
            <div className="al-grid">
              {list.map((m, i) => (
                <Card
                  key={m.id}
                  m={m}
                  picked={picked.includes(m.id)}
                  fav={favs.includes(m.id)}
                  onPick={() => togglePick(m.id)}
                  onFav={() =>
                    setFavs((f) => (f.includes(m.id) ? f.filter((x) => x !== m.id) : [...f, m.id]))
                  }
                  onOpen={() => setDetail(i)}
                  showSource={mode === 'favorites'}
                />
              ))}
            </div>
          ) : (
            <div className="al-tablewrap">
              <table className="al-table">
                <thead>
                  <tr>
                    <th aria-label="选择" />
                    <th>素材</th>
                    <th>商品</th>
                    <th>状态</th>
                    <th>入库时间</th>
                    <th>大小</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((m, i) => (
                    <tr key={m.id}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`选择 ${m.name}`}
                          checked={picked.includes(m.id)}
                          onChange={() => togglePick(m.id)}
                        />
                      </td>
                      <td>
                        <button type="button" className="al-rowlink" onClick={() => setDetail(i)}>
                          <img src={m.img} alt="" />
                          <span>
                            <b>{m.name}</b>
                            <small>{m.file}</small>
                          </span>
                        </button>
                      </td>
                      <td>{m.product}</td>
                      <td>
                        <StatusPill s={m.status} at={m.exportedAt} />
                      </td>
                      <td>{m.date}</td>
                      <td>{m.size}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pager total={list.length} unit="份素材" />
        </section>
      </div>
      {picked.length > 0 && (
        <div className="al-selbar" role="region" aria-label="已选素材操作">
          <CheckSquare size={15} aria-hidden="true" />
          <b>已选 {picked.length} 个</b>
          <button type="button" className="al-btn">
            加入收藏
          </button>
          <button type="button" className="al-btn ghost" onClick={() => setPicked([])}>
            取消选择
          </button>
          <button type="button" className="al-btn dark" onClick={() => doExport(picked)}>
            <Download size={14} aria-hidden="true" />
            导出 · {picked.length}
          </button>
        </div>
      )}
      {detail != null && list[detail] && (
        <AssetDetail
          list={list}
          index={detail}
          onIndex={setDetail}
          fav={favs.includes(list[detail].id)}
          onFav={() => {
            const id = list[detail].id;
            setFavs((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id]));
          }}
          onClose={() => setDetail(null)}
        />
      )}
    </>
  );
}

function DateField({ label }: { label: string }) {
  return (
    <div className="al-field al-date">
      <span>{label}</span>
      <div className="al-date-c">
        <Select
          label={`${label}范围`}
          hideLabel
          value="全部"
          options={['全部', '今天', '近 7 天', '近 30 天']}
        />
        <div className="al-range">
          <input type="date" aria-label={`${label}开始`} />
          <span aria-hidden="true">→</span>
          <input type="date" aria-label={`${label}结束`} />
        </div>
      </div>
    </div>
  );
}

export function StatusPill({ s, at }: { s: string; at?: string }) {
  const cls = s === '已导出' ? 'ok' : s === '已归档' ? 'mute' : 'wait';
  return (
    <span className={`al-status ${cls}`}>
      <i aria-hidden="true" />
      {s}
      {at ? ` · ${at}` : ''}
    </span>
  );
}

function Card({
  m,
  picked,
  fav,
  onPick,
  onFav,
  onOpen,
  showSource,
}: {
  m: Material;
  picked: boolean;
  fav: boolean;
  onPick: () => void;
  onFav: () => void;
  onOpen: () => void;
  showSource?: boolean;
}) {
  return (
    <article className={`al-card${picked ? ' picked' : ''}`}>
      <div className="al-cover">
        <button
          type="button"
          className="al-cover-btn"
          onClick={onOpen}
          aria-label={`查看 ${m.name}`}
        >
          <img src={m.img} alt="" loading="lazy" />
          {m.kind === 'video' && <span className="al-dur">0:15</span>}
        </button>
        <label className="al-card-check">
          <input type="checkbox" checked={picked} onChange={onPick} aria-label={`选择 ${m.name}`} />
        </label>
        <button
          type="button"
          className={`al-heart${fav ? ' on' : ''}`}
          aria-label={fav ? '取消收藏' : '收藏'}
          aria-pressed={fav}
          onClick={onFav}
        >
          <Heart size={14} aria-hidden="true" />
        </button>
      </div>
      <div className="al-card-b">
        <span className="al-card-name" title={m.name}>
          {m.name}
        </span>
        <small className="al-card-file">
          <span>{m.file}</span>
          <span>{m.size}</span>
        </small>
        <small>
          {showSource ? '成片产出 · ' : ''}
          {m.date}
        </small>
        <div className="al-card-tags">
          <StatusPill s={m.status} at={m.exportedAt} />
          <span className="al-entry">{m.entry}</span>
        </div>
      </div>
    </article>
  );
}
