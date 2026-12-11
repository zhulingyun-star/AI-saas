import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { del, fileUrl, jobUrl, request } from '../../api';
import { useWorkspace } from '../../components/UI';
import type { Asset } from '../../types';
import { I, type IconName } from '../../dz/Icon';
import { A } from '../../dz/Pager';
import { MODE_LABEL, utc } from '../projects/data';
import { reviewState, useVideoLibrary, videoName, type VideoItem } from '../library/data';
import SubLib from './SubLib';
import './assetlib.css';

type LibTab =
  | 'all'
  | 'production'
  | 'uploads'
  | 'favorites'
  | 'templates'
  | 'models'
  | 'outfits'
  | 'scenes'
  | 'voices'
  | 'ip';
const TABS: { key: LibTab; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'production', label: '成片' },
  { key: 'uploads', label: '我的上传' },
  { key: 'favorites', label: '我的收藏' },
  { key: 'templates', label: '套版模板' },
  { key: 'models', label: '模特库' },
  { key: 'outfits', label: '穿搭库' },
  { key: 'scenes', label: '场景库' },
  { key: 'voices', label: '声音库' },
  { key: 'ip', label: 'IP 库' },
];
const SIZES = [12, 24];

const KIND_LABEL: Record<string, string> = {
  PRODUCT: '商品图',
  REFERENCE: '参考视频',
  RULE: '规范文档',
};
const kindLabel = (k: string) => KIND_LABEL[k] ?? '其他';
const mb = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
const day = (iso: string) => {
  const d = utc(iso);
  return d ? `${d.getMonth() + 1}月${d.getDate()}日` : '';
};
const clock = (s: number) => {
  const n = Math.max(0, Math.round(s));
  return `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
};

function useAssets() {
  const { client } = useWorkspace();
  return useQuery({
    queryKey: [client.id, 'assets'],
    queryFn: () => request<Asset[]>(`/clients/${client.id}/assets`),
  });
}

/**
 * 资产库（设计稿 v-assets）：顶上分库胶囊 + 素材 / 任务视图，左栏素材分类，右边类型筛选、卡片网格、翻页。
 * 「成片」是各项目出好的每一版视频，「我的上传」是这个客户上传过的图片和视频；收藏还没有后端，显示空状态。
 */
export default function AssetLibrary() {
  const { client } = useWorkspace();
  const cache = useQueryClient();
  const [params, setParams] = useSearchParams();
  const raw = params.get('library') as LibTab | null;
  const tab: LibTab = TABS.some((t) => t.key === raw) ? raw! : 'all';
  const view = params.get('view') === 'tasks' ? 'tasks' : 'materials';
  const videos = useVideoLibrary();
  const assets = useAssets();
  const favorites = useQuery({
    queryKey: [client.id, 'favorites'],
    queryFn: () => request<string[]>(`/clients/${client.id}/favorites`),
  });
  const voiceCount = (assets.data ?? []).filter((a) => a.kind === 'VOICE').length;
  const counts: Partial<Record<LibTab, number>> = {
    all: videos.videos.length + (assets.data?.length ?? 0),
    production: videos.videos.length,
    uploads: assets.data?.length ?? 0,
    favorites: favorites.data?.length ?? 0,
    voices: voiceCount,
  };
  const set = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams();
    const merged = { library: params.get('library'), view: params.get('view'), ...changes };
    for (const [k, v] of Object.entries(merged)) if (v) next.set(k, v);
    setParams(next, { replace: true });
  };
  const refresh = () =>
    Promise.all([
      cache.invalidateQueries({ queryKey: [client.id, 'video-library'] }),
      cache.invalidateQueries({ queryKey: [client.id, 'assets'] }),
    ]);

  let body;
  if (tab === 'all')
    body = (
      <AllGrid
        videos={videos.videos}
        assets={assets.data ?? []}
        pending={videos.isPending || assets.isPending}
        error={videos.query.error ?? assets.error}
      />
    );
  else if (tab === 'production' && view === 'tasks')
    body = <TaskView videos={videos.videos} pending={videos.isPending} />;
  else if (tab === 'production')
    body = (
      <VideoGrid videos={videos.videos} pending={videos.isPending} error={videos.query.error} />
    );
  else if (tab === 'uploads')
    body = (
      <UploadGrid assets={assets.data ?? []} pending={assets.isPending} error={assets.error} />
    );
  else if (tab === 'favorites') body = <FavoritesGrid assets={assets.data ?? []} />;
  else
    body = (
      <main className="main">
        <div className="gy-sublib al gy-new">
          <SubLib key={tab} kind={tab} />
        </div>
      </main>
    );

  return (
    <section className="dz-view view-assets">
      <div className="page-head">
        <div className="lib-row">
          <nav className="lib-pills" aria-label="资产库分类">
            {TABS.map((t) => (
              <A
                key={t.key}
                className={`lib-pill${t.key === tab ? ' is-active' : ''}`}
                pressed={t.key === tab}
                onClick={() => set({ library: t.key === 'production' ? null : t.key, view: null })}
              >
                <span>{t.label}</span>
                {counts[t.key] != null && <span className="cnt num">{counts[t.key]}</span>}
              </A>
            ))}
          </nav>
          <A className="icon-btn" label="刷新" onClick={() => void refresh()}>
            <I n="refresh" size="sm" />
          </A>
        </div>
        {tab === 'production' && (
          <div className="view-switch" role="group" aria-label="视图">
            <A
              className={`view-item${view === 'materials' ? ' is-active' : ''}`}
              pressed={view === 'materials'}
              onClick={() => set({ view: null })}
            >
              素材视图
            </A>
            <A
              className={`view-item${view === 'tasks' ? ' is-active' : ''}`}
              pressed={view === 'tasks'}
              onClick={() => set({ view: 'tasks' })}
            >
              任务视图
            </A>
          </div>
        )}
      </div>
      <div
        className={`body-frame${['production', 'uploads'].includes(tab) && view === 'materials' ? '' : ' is-single'}`}
      >
        {body}
      </div>
    </section>
  );
}

/** 左栏「素材分类」：全部 + 按一个维度分组（成片按商品，上传按用途） */
function SideTree({
  total,
  groupTitle,
  groups,
  current,
  onSelect,
}: {
  total: number;
  groupTitle: string;
  groups: { key: string; label: string; count: number; icon: IconName }[];
  current: string;
  onSelect: (key: string) => void;
}) {
  const [open, setOpen] = useState(true);
  return (
    <aside className="sidebar">
      <div className="side-title">素材分类</div>
      <nav className="side-tree" aria-label="素材分类">
        <button
          type="button"
          className={`tree-item${current === 'all' ? ' is-active' : ''}`}
          aria-current={current === 'all' ? 'true' : undefined}
          onClick={() => onSelect('all')}
        >
          <I n="layers" size="sm" />
          <span className="lbl">全部素材</span>
          <span className="cnt num">{total}</span>
        </button>
        {!!groups.length && (
          <button
            type="button"
            className="tree-group-head"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <I n={open ? 'chev-d' : 'chev-r'} size="xs" />
            <span>{groupTitle}</span>
          </button>
        )}
        {open &&
          groups.map((g) => (
            <button
              key={g.key}
              type="button"
              className={`tree-item${current === g.key ? ' is-active' : ''}`}
              aria-current={current === g.key ? 'true' : undefined}
              title={g.label}
              onClick={() => onSelect(g.key)}
            >
              <I n={g.icon} size="sm" />
              <span className="lbl">{g.label}</span>
              <span className="cnt num">{g.count}</span>
            </button>
          ))}
      </nav>
    </aside>
  );
}

function usePaged<T>(rows: T[]) {
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(SIZES[0]);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const cur = Math.min(page, pages);
  const start = (cur - 1) * size;
  return {
    rows: rows.slice(start, start + size),
    reset: () => setPage(1),
    footer: rows.length ? (
      <footer className="pager">
        <span className="pager-info num">
          共 {rows.length} 条 · 第 {start + 1}–{Math.min(start + size, rows.length)} 条
        </span>
        <div className="pager-pages" role="navigation" aria-label="翻页">
          <A
            className={`page-btn${cur <= 1 ? ' is-disabled' : ''}`}
            label="上一页"
            disabled={cur <= 1}
            onClick={() => setPage(cur - 1)}
          >
            <I n="chev-l" size="sm" />
          </A>
          {Array.from({ length: pages }, (_, i) => i + 1)
            .filter((n) => n === 1 || n === pages || Math.abs(n - cur) <= 1)
            .map((n, i, arr) => (
              <span key={n} style={{ display: 'contents' }}>
                {i > 0 && n - arr[i - 1] > 1 && <span className="page-gap">…</span>}
                <A
                  className={`page-btn num${n === cur ? ' is-active' : ''}`}
                  label={`第 ${n} 页`}
                  pressed={n === cur}
                  onClick={() => setPage(n)}
                >
                  {n}
                </A>
              </span>
            ))}
          <A
            className={`page-btn${cur >= pages ? ' is-disabled' : ''}`}
            label="下一页"
            disabled={cur >= pages}
            onClick={() => setPage(cur + 1)}
          >
            <I n="chev-r" size="sm" />
          </A>
        </div>
        <div className="pager-size num" role="group" aria-label="每页条数">
          {SIZES.map((n, i) => (
            <span key={n} style={{ display: 'contents' }}>
              {i > 0 && <span className="sep">/</span>}
              <A
                className={`sz${n === size ? ' is-on' : ''}`}
                pressed={n === size}
                onClick={() => {
                  setSize(n);
                  setPage(1);
                }}
              >
                {n}
              </A>
            </span>
          ))}
          <span>条/页</span>
        </div>
      </footer>
    ) : null,
  };
}

const STATES = ['待审片', '已审片', '可投放', '不用了', '出片中'];
const badgeOf = (tone: string, label: string) =>
  label === '可投放' || label === '已审片'
    ? 'badge-exported'
    : label === '不用了' || label === '没出好'
      ? 'badge-archived'
      : tone === 'wait'
        ? 'badge-pending'
        : 'badge-type';

/** 成片：每一版出片一张卡；点卡片进成片详情，勾选后可以批量下载 */
function VideoGrid({
  videos,
  pending,
  error,
}: {
  videos: VideoItem[];
  pending: boolean;
  error: unknown;
}) {
  const { client, notify } = useWorkspace();
  const navigate = useNavigate();
  const [group, setGroup] = useState('all');
  const [state, setState] = useState('全部');
  const [picked, setPicked] = useState<string[]>([]);
  const productOf = (v: VideoItem) => v.product?.name || '没选商品';
  const groups = useMemo(() => {
    const m = new Map<string, number>();
    for (const v of videos) m.set(productOf(v), (m.get(productOf(v)) ?? 0) + 1);
    return [...m].map(([label, count]) => ({ key: label, label, count, icon: 'box' as IconName }));
  }, [videos]);
  const inGroup = videos.filter((v) => group === 'all' || productOf(v) === group);
  const rows = inGroup.filter((v) => state === '全部' || reviewState(v)[0] === state);
  const paged = usePaged(rows);
  const downloadable = picked.filter((id) => videos.find((v) => v.id === id)?.hasOutput);
  const exportPicked = () => {
    for (const id of downloadable) {
      const a = document.createElement('a');
      a.href = jobUrl(client.id, id, 'mp4', true);
      a.download = '';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    notify(`开始下载 ${downloadable.length} 条成片`);
    setPicked([]);
  };
  return (
    <>
      <SideTree
        total={videos.length}
        groupTitle="系列 / 商品"
        groups={groups}
        current={group}
        onSelect={(g) => {
          setGroup(g);
          paged.reset();
        }}
      />
      <main className="main">
        <div className="toolbar">
          <nav className="type-pills" aria-label="类型筛选">
            {['全部', ...STATES].map((s) => {
              const n = s === '全部' ? null : inGroup.filter((v) => reviewState(v)[0] === s).length;
              if (n === 0 && s === '出片中') return null;
              return (
                <A
                  key={s}
                  className={`type-pill${state === s ? ' is-active' : ''}`}
                  pressed={state === s}
                  onClick={() => {
                    setState(s);
                    paged.reset();
                  }}
                >
                  <span>{s}</span>
                  {n != null && <span className="cnt num">{n}</span>}
                </A>
              );
            })}
          </nav>
          <A
            className={`btn-dark${downloadable.length ? '' : ' is-disabled'}`}
            disabled={!downloadable.length}
            onClick={exportPicked}
          >
            <I n="download" size="sm" />
            <span>{downloadable.length ? `批量导出 ${downloadable.length}` : '批量导出'}</span>
          </A>
        </div>
        <section className="cards-grid" aria-label="成片">
          {paged.rows.map((v) => {
            const [label, tone] = reviewState(v);
            const on = picked.includes(v.id);
            const title = v.standardName || videoName(v);
            return (
              <article key={v.id} className="asset-card">
                <div className="card-cover">
                  <button
                    type="button"
                    className={`pick${on ? ' is-on' : ''}`}
                    aria-label={`选择 ${title}`}
                    aria-pressed={on}
                    onClick={() =>
                      setPicked((p) => (on ? p.filter((x) => x !== v.id) : [...p, v.id]))
                    }
                  />
                  {v.hasOutput ? (
                    <video
                      src={`${jobUrl(client.id, v.id)}#t=0.5`}
                      preload="metadata"
                      muted
                      playsInline
                    />
                  ) : v.product?.coverId ? (
                    <img src={fileUrl(client.id, v.product.coverId)} alt="" loading="lazy" />
                  ) : (
                    <span className="cover-none" />
                  )}
                  <span className={`badge ${badgeOf(tone, label)}`}>
                    {label !== '待审片' && label !== '出片中' && <i className="dot" />}
                    {label}
                  </span>
                  {v.duration > 0 && <span className="duration num">{clock(v.duration)}</span>}
                </div>
                <button
                  type="button"
                  className="card-body"
                  aria-label={`查看成片 ${title}`}
                  onClick={() => navigate(`/library/${v.id}`)}
                >
                  <b className="card-title" title={title}>
                    {title}
                  </b>
                  <span className="card-meta">
                    <span>{v.naming?.creator || MODE_LABEL[v.mode] || '成片'}</span>
                    <span className="sep">·</span>
                    <span className="num">{v.ratio}</span>
                    <span className="sep">·</span>
                    <span>{day(v.createdAt)}</span>
                  </span>
                </button>
              </article>
            );
          })}
          {!paged.rows.length && (
            <p className="cards-empty">
              {error
                ? `成片加载失败：${(error as Error).message}`
                : pending
                  ? '正在加载成片…'
                  : !videos.length
                    ? '还没有成片。项目出片后，每一版都会出现在这里。'
                    : '这个筛选下没有成片'}
            </p>
          )}
        </section>
        {paged.footer}
      </main>
    </>
  );
}

/** 我的上传：这个客户上传过的图片和视频，按用途分；点开看原文件 */
function UploadGrid({
  assets,
  pending,
  error,
}: {
  assets: Asset[];
  pending: boolean;
  error: unknown;
}) {
  const { client } = useWorkspace();
  const [group, setGroup] = useState('all');
  const [type, setType] = useState('全部');
  const media = assets.filter((a) => /^(image|video)\//.test(a.mime));
  const groups = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of media) m.set(a.kind, (m.get(a.kind) ?? 0) + 1);
    return [...m].map(([k, count]) => ({
      key: k,
      label: kindLabel(k),
      count,
      icon: (k === 'REFERENCE' ? 'film' : k === 'PRODUCT' ? 'box' : 'folder') as IconName,
    }));
  }, [media]);
  const inGroup = media.filter((a) => group === 'all' || a.kind === group);
  const isVideo = (a: Asset) => a.mime.startsWith('video/');
  const rows = inGroup.filter((a) => type === '全部' || (type === '视频') === isVideo(a));
  const paged = usePaged(rows);
  return (
    <>
      <SideTree
        total={media.length}
        groupTitle="素材用途"
        groups={groups}
        current={group}
        onSelect={(g) => {
          setGroup(g);
          paged.reset();
        }}
      />
      <main className="main">
        <div className="toolbar">
          <nav className="type-pills" aria-label="类型筛选">
            {['全部', '视频', '图片'].map((s) => (
              <A
                key={s}
                className={`type-pill${type === s ? ' is-active' : ''}`}
                pressed={type === s}
                onClick={() => {
                  setType(s);
                  paged.reset();
                }}
              >
                <span>{s}</span>
                {s !== '全部' && (
                  <span className="cnt num">
                    {inGroup.filter((a) => (s === '视频') === isVideo(a)).length}
                  </span>
                )}
              </A>
            ))}
          </nav>
        </div>
        <section className="cards-grid" aria-label="我的上传">
          {paged.rows.map((a) => (
            <article key={a.id} className="asset-card">
              <a
                className="card-cover"
                href={fileUrl(client.id, a.id)}
                target="_blank"
                rel="noreferrer"
                aria-label={`打开 ${a.name}`}
              >
                {isVideo(a) ? (
                  <video
                    src={`${fileUrl(client.id, a.id)}#t=0.5`}
                    preload="metadata"
                    muted
                    playsInline
                  />
                ) : (
                  <img src={fileUrl(client.id, a.id)} alt="" loading="lazy" />
                )}
                <span className="badge badge-type">
                  {isVideo(a) ? '视频' : '图片'} · {kindLabel(a.kind)}
                </span>
              </a>
              <div className="card-body">
                <b className="card-title" title={a.name}>
                  {a.name}
                </b>
                <span className="card-meta">
                  <span className="num">{mb(a.sizeBytes)}</span>
                  <span className="sep">·</span>
                  <span>{day(a.createdAt)}</span>
                </span>
              </div>
            </article>
          ))}
          {!paged.rows.length && (
            <p className="cards-empty">
              {error
                ? `上传记录加载失败：${(error as Error).message}`
                : pending
                  ? '正在加载…'
                  : !media.length
                    ? '还没有上传过图片或视频。商品图、参考视频上传后会出现在这里。'
                    : '这个筛选下没有素材'}
            </p>
          )}
        </section>
        {paged.footer}
      </main>
    </>
  );
}

/** 任务视图：按项目看成片，每个项目出了几版、几版待审、几版可投放 */
function TaskView({ videos, pending }: { videos: VideoItem[]; pending: boolean }) {
  const navigate = useNavigate();
  const projects = useMemo(() => {
    const m = new Map<string, VideoItem[]>();
    for (const v of videos) m.set(v.projectId, [...(m.get(v.projectId) ?? []), v]);
    return [...m.values()]
      .map((vs) => ({
        first: vs[0],
        count: vs.length,
        wait: vs.filter((v) => reviewState(v)[0] === '待审片').length,
        ok: vs.filter((v) => reviewState(v)[0] === '可投放').length,
        last:
          vs
            .map((v) => v.updatedAt)
            .sort()
            .pop() ?? '',
      }))
      .sort((a, b) => b.last.localeCompare(a.last));
  }, [videos]);
  return (
    <main className="main">
      <table className="task-table">
        <thead>
          <tr>
            <th>项目</th>
            <th>方式</th>
            <th>成片版本</th>
            <th>待审片</th>
            <th>可投放</th>
            <th>最近更新</th>
          </tr>
        </thead>
        <tbody>
          {projects.map((p) => (
            <tr
              key={p.first.projectId}
              tabIndex={0}
              aria-label={`打开项目 ${p.first.projectName}`}
              onClick={() => navigate(p.first.projectPath)}
              onKeyDown={(e) => e.key === 'Enter' && navigate(p.first.projectPath)}
            >
              <td className="t-name">{p.first.projectName}</td>
              <td>{MODE_LABEL[p.first.mode] ?? p.first.mode}</td>
              <td className="num">{p.count}</td>
              <td className="num">{p.wait}</td>
              <td className="num">{p.ok}</td>
              <td>{day(p.last)}</td>
            </tr>
          ))}
          {!projects.length && (
            <tr>
              <td colSpan={6} className="t-empty">
                {pending ? '正在加载…' : '还没有出过片的项目'}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </main>
  );
}

/** 全部：成片 + 上传素材合并视图——单一「素材分类」树 + 单一工具栏 + 单一高密度网格 + 单一分页 */
function AllGrid({
  videos,
  assets,
  pending,
  error,
}: {
  videos: VideoItem[];
  assets: Asset[];
  pending: boolean;
  error: unknown;
}) {
  const { client } = useWorkspace();
  const navigate = useNavigate();
  const [group, setGroup] = useState('all');
  const [kind, setKind] = useState('全部');
  type Row = { type: 'video'; v: VideoItem } | { type: 'asset'; a: Asset };
  const allRows: Row[] = useMemo(
    () => [
      ...videos.map((v): Row => ({ type: 'video', v })),
      ...assets.map((a): Row => ({ type: 'asset', a })),
    ],
    [videos, assets],
  );
  const groups = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of allRows) {
      const k = r.type === 'video' ? r.v.product?.name || '没选商品' : kindLabel(r.a.kind);
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return [...m].map(([label, count]) => ({ key: label, label, count, icon: 'box' as IconName }));
  }, [allRows]);
  const groupOf = (r: Row) =>
    r.type === 'video' ? r.v.product?.name || '没选商品' : kindLabel(r.a.kind);
  const rows = allRows.filter(
    (r) =>
      (group === 'all' || groupOf(r) === group) &&
      (kind === '全部' || (kind === '成片' ? r.type === 'video' : r.type === 'asset')),
  );
  const paged = usePaged(rows);
  const kindCounts = {
    成片: allRows.filter((r) => r.type === 'video').length,
    上传素材: allRows.filter((r) => r.type === 'asset').length,
  };
  return (
    <>
      <SideTree
        total={allRows.length}
        groupTitle="系列 / 分类"
        groups={groups}
        current={group}
        onSelect={(g) => {
          setGroup(g);
          paged.reset();
        }}
      />
      <main className="main">
        <div className="toolbar">
          <nav className="type-pills" aria-label="类型筛选">
            {(['全部', '成片', '上传素材'] as const).map((s) => (
              <A
                key={s}
                className={`type-pill${kind === s ? ' is-active' : ''}`}
                pressed={kind === s}
                onClick={() => {
                  setKind(s);
                  paged.reset();
                }}
              >
                <span>{s}</span>
                {s !== '全部' && (
                  <span className="cnt num">{kindCounts[s as '成片' | '上传素材']}</span>
                )}
              </A>
            ))}
          </nav>
        </div>
        <section className="cards-grid" aria-label="全部素材">
          {paged.rows.map((r) =>
            r.type === 'video' ? (
              <article key={`v-${r.v.id}`} className="asset-card">
                <div className="card-cover">
                  {r.v.hasOutput ? (
                    <video
                      src={`${jobUrl(client.id, r.v.id)}#t=0.5`}
                      preload="metadata"
                      muted
                      playsInline
                    />
                  ) : (
                    <span className="cover-none" />
                  )}
                  <span className="badge st-on">
                    <i className="dot" />
                    成片
                  </span>
                </div>
                <button
                  type="button"
                  className="card-body"
                  onClick={() => navigate(`/library/${r.v.id}`)}
                >
                  <b className="card-title">{r.v.standardName || videoName(r.v)}</b>
                  <span className="card-meta num">{day(r.v.createdAt)}</span>
                </button>
              </article>
            ) : (
              <article key={`a-${r.a.id}`} className="asset-card">
                <div className="card-cover">
                  {r.a.mime.startsWith('image/') ? (
                    <img src={fileUrl(client.id, r.a.id)} alt="" loading="lazy" />
                  ) : (
                    <span className="cover-none" />
                  )}
                  <span className="badge">{kindLabel(r.a.kind)}</span>
                </div>
                <div className="card-body">
                  <b className="card-title">{r.a.name}</b>
                  <span className="card-meta num">{day(r.a.createdAt)}</span>
                </div>
              </article>
            ),
          )}
          {!paged.rows.length && (
            <p className="cards-empty">
              {error
                ? `加载失败：${(error as Error).message}`
                : pending
                  ? '正在加载素材…'
                  : '这个客户还没有任何素材'}
            </p>
          )}
        </section>
        {paged.footer}
      </main>
    </>
  );
}

/** 我的收藏：真接口（asset_favorites 落库，刷新不丢） */
function FavoritesGrid({ assets }: { assets: Asset[] }) {
  const { client, notify } = useWorkspace();
  const cache = useQueryClient();
  const favorites = useQuery({
    queryKey: [client.id, 'favorites'],
    queryFn: () => request<string[]>(`/clients/${client.id}/favorites`),
  });
  const unfav = async (assetId: string) => {
    await del(`/clients/${client.id}/favorites/${assetId}`);
    await cache.invalidateQueries({ queryKey: [client.id, 'favorites'] });
    notify('已取消收藏');
  };
  const list = assets.filter((a) => (favorites.data ?? []).includes(a.id));
  return (
    <main className="main">
      <section className="cards-grid" aria-label="我的收藏">
        {list.map((a) => (
          <article key={a.id} className="asset-card">
            <div className="card-cover">
              {a.mime.startsWith('image/') ? (
                <img src={fileUrl(client.id, a.id)} alt="" loading="lazy" />
              ) : (
                <span className="cover-none" />
              )}
              <span className="badge">{kindLabel(a.kind)}</span>
            </div>
            <div className="card-body">
              <b className="card-title">{a.name}</b>
              <span className="card-meta">
                <span className="num">{day(a.createdAt)}</span>
                <button type="button" className="sl-addtag" onClick={() => void unfav(a.id)}>
                  取消收藏
                </button>
              </span>
            </div>
          </article>
        ))}
        {!list.length && (
          <p className="cards-empty">
            {favorites.isPending
              ? '正在加载收藏…'
              : '还没有收藏。在素材卡片上点收藏就会出现在这里。'}
          </p>
        )}
      </section>
    </main>
  );
}
