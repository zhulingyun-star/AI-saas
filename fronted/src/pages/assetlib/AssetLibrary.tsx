import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { del, fileUrl, jobUrl, post, request } from '../../api';
import { useWorkspace } from '../../components/UI';
import type { Asset } from '../../types';
import { I, type IconName } from '../../dz/Icon';
import { A } from '../../dz/Pager';
import { MODE_LABEL, utc } from '../projects/data';
import { reviewState, useVideoLibrary, videoName, type VideoItem } from '../library/data';
import SubLib from './SubLib';
import { Btn, Dialog } from '../../gy/ui';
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
const isVideo = (a: Asset) => a.mime.startsWith('video/');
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
  const kindCount = (k: string) => (assets.data ?? []).filter((a) => a.kind === k).length;
  const voiceCount = kindCount('VOICE');
  const counts: Partial<Record<LibTab, number>> = {
    all: videos.videos.length + (assets.data?.length ?? 0),
    production: videos.videos.length,
    uploads: assets.data?.length ?? 0,
    favorites: favorites.data?.length ?? 0,
    voices: voiceCount,
    templates: kindCount('TEMPLATE'),
    models: kindCount('MODEL'),
    outfits: kindCount('GARMENT'),
    scenes: kindCount('SCENE'),
    ip: kindCount('IP'),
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
    body =
      view === 'tasks' ? (
        <TaskView videos={videos.videos} pending={videos.isPending} />
      ) : (
      <AllGrid
        videos={videos.videos}
        categories={videos.categories}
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
        {(tab === 'production' || tab === 'all') && (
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
        className={`body-frame${['all', 'production', 'uploads'].includes(tab) && view === 'materials' ? '' : ' is-single'}`}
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
  groups: {
    key: string;
    label: string;
    count: number;
    icon: IconName;
    children?: { key: string; label: string; count: number }[];
  }[];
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
          )).flatMap((el, i) => {
            const kids = groups[i].children;
            if (!kids?.length) return [el];
            return [
              el,
              <div key={`${groups[i].key}-sub`} className="tree-sub">
                {kids.map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    className={`tree-item${current === c.key ? ' is-active' : ''}`}
                    aria-current={current === c.key ? 'true' : undefined}
                    title={c.label}
                    onClick={() => onSelect(c.key)}
                  >
                    <span className="lbl">{c.label}</span>
                    <span className="cnt num">{c.count}</span>
                  </button>
                ))}
              </div>,
            ];
          })}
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
            className="btn-dark"
            onClick={() => (downloadable.length ? exportPicked() : notify('先勾选要导出的成片'))}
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
                  {v.product?.coverId ? (
                    <img src={fileUrl(client.id, v.product.coverId)} alt="" loading="lazy" />
                  ) : v.hasOutput ? (
                    <video
                      src={`${jobUrl(client.id, v.id)}#t=0.5`}
                      preload="metadata"
                      muted
                      playsInline
                    />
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

/** 全部（设计稿 lib-all）：成片 + 上传素材合并成一张网格；左栏素材分类，右边类型胶囊 + 批量导出 + AI 处理入口 */
function AllGrid({
  videos,
  categories,
  assets,
  pending,
  error,
}: {
  videos: VideoItem[];
  categories: Record<string, string>;
  assets: Asset[];
  pending: boolean;
  error: unknown;
}) {
  const { client, notify } = useWorkspace();
  const navigate = useNavigate();
  const [group, setGroup] = useState('all');
  const [kind, setKind] = useState<'全部' | '视频' | '图片' | '未导出' | '已导出' | '已归档'>('全部');
  const refreshVideos = useQueryClient();
  const [picked, setPicked] = useState<string[]>([]);
  const [aiTool, setAiTool] = useState<'' | '去水印' | '混剪'>('');
  type Row = { type: 'video'; v: VideoItem } | { type: 'asset'; a: Asset };
  const allRows: Row[] = useMemo(
    () => [
      ...videos.map((v): Row => ({ type: 'video', v })),
      ...assets.map((a): Row => ({ type: 'asset', a })),
    ],
    [videos, assets],
  );
  // 左栏「系列 / 商品」（设计稿：鞋类 › Air Force 1 / Jordan 1 Low，上衣，裤子，场景）：成片和商品图按品类分，商品成片再按商品分
  const CAT_LABEL: Record<string, string> = { 鞋子: '鞋类' };
  const catOf = (r: Row) => {
    const c = r.type === 'video' ? r.v.category : r.a.kind === 'PRODUCT' ? categories[r.a.sku] : null;
    return c ? (CAT_LABEL[c] ?? c) : r.type === 'video' ? '没选商品' : '场景';
  };
  const shortName = (n: string) =>
    n.replace(/^Nike\s+/, '').replace(/^Air Jordan/, 'Jordan').replace(/\s*'07$/, '');
  const productOf = (r: Row) => (r.type === 'video' && r.v.product?.name ? shortName(r.v.product.name) : null);
  const groups = useMemo(() => {
    const m = new Map<string, { count: number; kids: Map<string, number> }>();
    for (const r of allRows) {
      const c = catOf(r);
      const g = m.get(c) ?? { count: 0, kids: new Map() };
      g.count++;
      const p = productOf(r);
      if (p) g.kids.set(p, (g.kids.get(p) ?? 0) + 1);
      m.set(c, g);
    }
    return [...m]
      .sort((a, b) => Number(a[0] === '场景') - Number(b[0] === '场景') || b[1].count - a[1].count)
      .map(([label, g]) => ({
        key: `c:${label}`,
        label,
        count: g.count,
        icon: (label === '场景' ? 'tag' : 'folder') as IconName,
        // 设计稿只把鞋类展开到商品；子项只列成片最多的两个商品
        children:
          label === '鞋类'
            ? [...g.kids]
                .sort((a, b) => b[1] - a[1])
                .slice(0, 2)
                .map(([n, c]) => ({ key: `p:${n}`, label: n, count: c }))
            : undefined,
      }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allRows, categories]);
  const inGroupOf = (r: Row) =>
    group === 'all' ||
    (group.startsWith('c:') ? `c:${catOf(r)}` === group : `p:${productOf(r)}` === group);
  const isVideoRow = (r: Row) => r.type === 'video' || isVideo(r.a);
  const inGroup = allRows.filter(inGroupOf);
  const EXPORT: Record<string, string> = { 未导出: 'NONE', 已导出: 'EXPORTED', 已归档: 'ARCHIVED' };
  const rows = inGroup.filter((r) =>
    kind === '全部'
      ? true
      : kind === '视频'
        ? isVideoRow(r)
        : kind === '图片'
          ? !isVideoRow(r)
          : r.type === 'video' && (r.v.exportState ?? 'NONE') === EXPORT[kind],
  );
  const paged = usePaged(rows);
  const keyOf = (r: Row) => (r.type === 'video' ? `v-${r.v.id}` : `a-${r.a.id}`);
  const toggle = (k: string) =>
    setPicked((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]));
  const exportPicked = () => {
    const hrefs = picked
      .map((k) => {
        if (k.startsWith('v-')) {
          const v = videos.find((x) => `v-${x.id}` === k);
          return v?.hasOutput ? jobUrl(client.id, v.id, 'mp4', true) : null;
        }
        const a = assets.find((x) => `a-${x.id}` === k);
        return a ? fileUrl(client.id, a.id) : null;
      })
      .filter((h): h is string => !!h);
    if (!hrefs.length) return notify('先勾选要导出的素材');
    for (const href of hrefs) {
      const a = document.createElement('a');
      a.href = href;
      a.download = '';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    notify(`开始下载 ${hrefs.length} 个素材`);
    // 成片导出后打上「已导出」角标
    const jobIds = picked.filter((k) => k.startsWith('v-')).map((k) => k.slice(2));
    if (jobIds.length)
      void post(`/clients/${client.id}/video-exports`, { jobIds, state: 'EXPORTED' })
        .then(() => refreshVideos.invalidateQueries({ queryKey: [client.id, 'video-library'] }))
        .catch((e: Error) => notify(e.message));
    setPicked([]);
  };
  const counts = {
    视频: inGroup.filter(isVideoRow).length,
    图片: inGroup.filter((r) => !isVideoRow(r)).length,
  };
  const pickBox = (k: string, title: string) => (
    <button
      type="button"
      className={`pick${picked.includes(k) ? ' is-on' : ''}`}
      aria-label={`选择 ${title}`}
      aria-pressed={picked.includes(k)}
      onClick={() => toggle(k)}
    />
  );
  return (
    <>
      <SideTree
        total={allRows.length}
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
            {(['全部', '视频', '图片', '未导出', '已导出', '已归档'] as const).map((s) => (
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
                {(s === '视频' || s === '图片') && <span className="cnt num">{counts[s]}</span>}
              </A>
            ))}
          </nav>
          <A className="btn-dark" onClick={exportPicked}>
            <I n="download" size="sm" />
            <span>{picked.length ? `批量导出 ${picked.length}` : '批量导出'}</span>
          </A>
          <span className="tool-group">
            <A className="btn-outline" onClick={() => setAiTool('去水印')}>
              <I n="spark" size="sm" />
              <span>AI 去水印</span>
            </A>
            <A className="btn-outline" onClick={() => setAiTool('混剪')}>
              <I n="scissors" size="sm" />
              <span>AI 混剪</span>
            </A>
          </span>
        </div>
        <section className="cards-grid" aria-label="全部素材">
          {paged.rows.map((r) => {
            if (r.type === 'video') {
              const v = r.v;
              const title = v.standardName || videoName(v);
              const exp = v.exportState ?? 'NONE';
              const expLabel = exp === 'EXPORTED' ? '已导出' : exp === 'ARCHIVED' ? '已归档' : '未导出';
              return (
                <article key={keyOf(r)} className="asset-card">
                  <div className="card-cover">
                    {pickBox(keyOf(r), title)}
                    {v.product?.coverId ? (
                      <img src={fileUrl(client.id, v.product.coverId)} alt="" loading="lazy" />
                    ) : v.hasOutput ? (
                      <video
                        src={`${jobUrl(client.id, v.id)}#t=0.5`}
                        preload="metadata"
                        muted
                        playsInline
                      />
                    ) : (
                      <span className="cover-none" />
                    )}
                    <span
                      className={`badge ${exp === 'EXPORTED' ? 'badge-exported' : exp === 'ARCHIVED' ? 'badge-archived' : 'badge-pending'}`}
                    >
                      {exp !== 'NONE' && <i className="dot" />}
                      {expLabel}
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
                      <span className="num">{v.sizeBytes ? mb(v.sizeBytes) : v.ratio}</span>
                      <span className="sep">·</span>
                      <span>{day(v.createdAt)}</span>
                    </span>
                  </button>
                </article>
              );
            }
            const a = r.a;
            const ip = a.kind === 'IP';
            const meta = a.metadata ?? {};
            return (
              <article key={keyOf(r)} className="asset-card">
                <div className={`card-cover${ip ? ' ip-cover' : ''}`}>
                  {pickBox(keyOf(r), a.name)}
                  {ip ? (
                    <span className="ip-mark">{String(meta.ipName ?? a.name.split(' ')[0])}</span>
                  ) : isVideo(a) ? (
                    <video
                      src={`${fileUrl(client.id, a.id)}#t=0.5`}
                      preload="metadata"
                      muted
                      playsInline
                    />
                  ) : a.mime.startsWith('image/') ? (
                    <img src={fileUrl(client.id, a.id)} alt="" loading="lazy" />
                  ) : (
                    <span className="cover-none" />
                  )}
                  <span className="badge badge-type">
                    {ip
                      ? 'IP 库 · 角色'
                      : `${isVideo(a) ? '视频' : a.mime.startsWith('image/') ? '图片' : '文件'} · ${kindLabel(a.kind)}`}
                  </span>
                </div>
                <a
                  className="card-body"
                  href={fileUrl(client.id, a.id)}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`打开 ${a.name}`}
                >
                  <b className="card-title" title={a.name}>
                    {a.name}
                  </b>
                  <span className="card-meta">
                    {ip && meta.owner ? <span>{String(meta.owner)}</span> : null}
                    {ip && meta.owner ? <span className="sep">·</span> : null}
                    <span className="num">
                      {ip && meta.variants ? `${String(meta.variants)} 套设定` : mb(a.sizeBytes)}
                    </span>
                    <span className="sep">·</span>
                    <span>{day(a.createdAt)}</span>
                  </span>
                </a>
              </article>
            );
          })}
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
      {aiTool && (
        <Dialog
          title={`AI ${aiTool}`}
          onClose={() => setAiTool('')}
          width={420}
          footer={<Btn onClick={() => setAiTool('')}>知道了</Btn>}
        >
          <p className="gy-muted">
            {picked.length ? `已勾选 ${picked.length} 个素材。` : '先在网格里勾选要处理的素材。'}
            当前空间还没有开通「{aiTool}」处理服务，开通后会在这里直接处理并把结果存回资产库。
          </p>
        </Dialog>
      )}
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
