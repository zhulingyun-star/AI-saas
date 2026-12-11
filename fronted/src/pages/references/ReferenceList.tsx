import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { fileUrl, put, request } from '../../api';
import { useWorkspace } from '../../components/UI';
import { Btn, Dialog, Notice } from '../../gy/ui';
import { useListNavigation, useListPage } from '../../gy/listNavigation';
import { DzFolderGroup, folderPath, InlineName } from '../../gy/folders';
import { I } from '../../dz/Icon';
import { A } from '../../dz/Pager';
import { useSideCollapse } from '../../dz/useSide';
import {
  boardLabel,
  coverAt,
  thumbUrl,
  inFolder,
  uploadReference,
  usedText,
  useReferenceLibrary,
  useRefreshReferences,
  type RefItem,
} from './data';
import { UploadFields, type UploadDraft } from './parts';
import HotMemes from './HotMemes';

const RANKS = ['带货爆款', '近期飙升', '点赞榜', '抖音', '蝉妈妈'];

/** 爆款选片（GET /hot-picks）：团队人工收录的爆款参考；sample 的是演示示例 */
interface HotPick {
  id: string;
  title: string;
  source: string;
  heat: number;
  duration: number;
  category: string;
  coverId: string | null;
  sample: boolean;
}
const mmss = (s: number) =>
  `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

/** 爆款卡片网格（设计稿 hot-grid）：抖音 / 蝉妈妈按来源筛，其余按热度排；没有收录时说明还没接入榜单 */
const filterPicks = (rank: string, picks: HotPick[]) =>
  picks
    .filter((p) => (rank === '抖音' || rank === '蝉妈妈' ? p.source.startsWith(rank) : true))
    .sort((a, b) => (rank === '带货爆款' ? 0 : b.heat - a.heat));
function HotPicks({ rank, shown }: { rank: string; shown: HotPick[] }) {
  const { client } = useWorkspace();
  if (!shown.length)
    return (
      <div className="hot-empty">
        <I n="flame" />
        <b>「{rank}」还没有数据</b>
        <span>
          爆款选片要接入抖音 / 蝉妈妈的带货榜单，目前还没接入。先用自己上传的参考视频。
        </span>
      </div>
    );
  return (
    <section className="hot-sec" aria-label="爆款选片">
      <div className="hot-grid">
        {shown.map((p) => (
          <article key={p.id} className="hot-card" data-src={p.source.split('·')[0]}>
            <div className="cover">
              {p.coverId ? <img src={fileUrl(client.id, p.coverId)} alt={p.title} /> : null}
              <span className="src-badge">
                <I n={p.source.startsWith('蝉妈妈') ? 'chart' : 'play'} size="xs" />
                {p.source}
              </span>
              <span className="heat-pill num">热度 {p.heat}</span>
              {p.duration > 0 && <span className="dur-pill num">{mmss(p.duration)}</span>}
            </div>
            <div className="card-body">
              <b className="card-title">{p.title}</b>
              <div className="card-meta">
                <span className="cat-tag">{p.category}</span>
                <Link className="sku-link" to="/p/new?mode=remake">
                  选 SKU 复刻
                  <I n="chev-r" size="xs" />
                </Link>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
const SIZES = [12, 24];

export default function ReferenceList() {
  const { client, notify } = useWorkspace();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { folders, refs, analysisEnabled, pinnedFolders, isPending, error } = useReferenceLibrary();
  const hotPicks = useQuery({
    queryKey: [client.id, 'hot-picks'],
    queryFn: () => request<HotPick[]>(`/clients/${client.id}/hot-picks`),
  });
  const refresh = useRefreshReferences();
  const [collapsed, toggleSide] = useSideCollapse('references');
  const query = params.get('q') ?? '';
  const set = (changes: Record<string, string | null>, replace = true) => {
    const next = new URLSearchParams(params);
    next.delete('page');
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace });
  };
  const [renaming, setRenaming] = useState<string | null>(null);
  const [rank, setRank] = useState(RANKS[0]);
  const [dropFile, setDropFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const folder = params.get('folder') ?? 'all';
  const folderObj = folders.find((f) => f.id === folder);
  // 默认是稿里的「爆款选片」；选了文件夹、搜索或点「我的参考视频」就是自己的参考库
  const mine = params.get('view') === 'mine' || folder !== 'all' || !!(params.get('q') ?? '').trim();
  const inView = inFolder(refs, folders, folder);
  const q = query.trim().toLowerCase();
  const rows = inView.filter(
    (r) => !q || `${r.name} ${r.fileName} ${r.hook ?? ''}`.toLowerCase().includes(q),
  );
  const size = SIZES.includes(Number(params.get('size'))) ? Number(params.get('size')) : SIZES[0];
  const page0 = useListPage(rows, size);
  // 爆款选片视图：翻页翻的是爆款卡片（设计稿「共 618 条 · 第 1–12 条」），下面「我的参考视频」只列最近 3 条
  const hotRows = filterPicks(rank, hotPicks.data ?? []);
  const hotPage = useListPage(hotRows, size);
  const page = mine ? page0 : { ...page0, rows: rows.slice(0, 3) };
  const pg = mine ? page0 : hotPage;
  const list = useListNavigation(!isPending);
  const title = !mine
    ? '爆款选片'
    : folderObj
      ? folderPath(folders, folderObj.id)
      : folder === 'unfiled'
        ? '未分类'
        : '我的参考视频';
  const uploading = params.get('upload') === '1';
  const openUpload = (file: File | null = null) => {
    setDropFile(file);
    setParams((p) => {
      const next = new URLSearchParams(p);
      next.set('upload', '1');
      return next;
    });
  };
  const closeUpload = () =>
    setParams((p) => {
      const next = new URLSearchParams(p);
      next.delete('upload');
      return next;
    });
  const open = (r: RefItem) => {
    list.remember();
    navigate(`/references/${r.assetId}`, { state: list.state });
  };

  const rename = async (r: RefItem, value: string | null) => {
    setRenaming(null);
    const name = value?.trim();
    if (!name || name === r.name) return;
    try {
      // 列表里没有 revision，先拿详情里的最新 revision 再改
      const detail = await fetchRevision(client.id, r.assetId);
      await put(`/clients/${client.id}/references/${r.assetId}/name`, { name, revision: detail });
      await refresh();
      notify(`已改名为「${name}」`);
    } catch (e) {
      notify((e as Error).message);
    }
  };
  const stPill = (r: RefItem) => {
    const b = r.storyboard;
    const [label, tone] = boardLabel(b);
    if (b.hasReport) return <span className="st-pill st-done">已拆解 · {b.shotCount ?? 0} 镜</span>;
    return (
      <span
        className={`st-pill ${tone === 'check' ? 'st-doing' : tone === 'bad' ? 'st-bad' : 'st-todo'}`}
      >
        {label}
      </span>
    );
  };
  const empty = error
    ? `参考视频库加载失败：${(error as Error).message}`
    : isPending
      ? '正在加载参考视频…'
      : !refs.length
        ? '还没有参考视频，点左上「上传参考视频」'
        : q
          ? `没有找到“${query.trim()}”`
          : '这个文件夹还没有参考视频';

  const table = (
    <div className="ref-table" role="list" aria-label="参考视频">
      <div className="ref-row head" aria-hidden="true">
        <span className="ref-cell">参考视频</span>
        <span className="ref-cell">文件夹</span>
        <span className="ref-cell">时长</span>
        <span className="ref-cell">拆解状态</span>
        <span className="ref-cell">已用项目</span>
        <span className="ref-cell">操作</span>
      </div>
      {page.rows.map((r) => (
        <div className="ref-row" role="listitem" key={r.assetId}>
          <span className="ref-cell file">
            <RefThumb item={r} />
            {renaming === r.assetId ? (
              <InlineName
                label="参考视频名称"
                initial={r.name}
                maxLength={60}
                className="side-rename"
                onDone={(v) => void rename(r, v)}
              />
            ) : (
              <button
                type="button"
                className="ref-open"
                aria-label={`查看参考视频 ${r.name}`}
                title={`${r.name}\n${r.fileName}`}
                onClick={() => open(r)}
              >
                {r.name}
              </button>
            )}
            {renaming !== r.assetId && (
              <button
                type="button"
                className="ref-rn"
                aria-label={`重命名 ${r.name}`}
                title="重命名"
                onClick={() => setRenaming(r.assetId)}
              >
                <I n="edit" size="xs" />
              </button>
            )}
          </span>
          <span className="ref-cell">{folderPath(folders, r.folderId)}</span>
          <span className="ref-cell num">
            {(r.storyboard.duration || r.durationSec) ? `${Math.round(r.storyboard.duration || r.durationSec || 0)}s` : '—'}
          </span>
          <span className="ref-cell">{stPill(r)}</span>
          <span className="ref-cell num" title={usedText(r)}>
            {r.usedBy.length}
          </span>
          <span className="ref-cell">
            <Link className="act-link" to={`/p/new?mode=remake&reference=${r.assetId}`}>
              去复刻
              <I n="chev-r" size="xs" />
            </Link>
          </span>
        </div>
      ))}
      {!page.rows.length && <div className="ref-row is-empty">{empty}</div>}
    </div>
  );
  const pager = !!pg.count && (
    <nav className="pager" aria-label="翻页">
      <span className="pager-total num">
        共 {pg.count} 条 · 第 {pg.start + 1}–{pg.end} 条
      </span>
      <div className="pager-pages">
        <A
          className="pg-item pg-nav"
          label="上一页"
          disabled={pg.page <= 1}
          onClick={() => pg.go(pg.page - 1)}
        >
          <I n="chev-l" size="sm" />
        </A>
        {Array.from({ length: pg.pages }, (_, i) => i + 1)
          .filter((n) => n === 1 || n === pg.pages || Math.abs(n - pg.page) <= 1)
          .map((n, i, arr) => (
            <span key={n} style={{ display: 'contents' }}>
              {i > 0 && n - arr[i - 1] > 1 && <span className="pg-ellipsis">…</span>}
              <A
                className={`pg-item num${n === pg.page ? ' is-active' : ''}`}
                label={`第 ${n} 页`}
                pressed={n === pg.page}
                onClick={() => pg.go(n)}
              >
                {n}
              </A>
            </span>
          ))}
        <A
          className="pg-item pg-nav"
          label="下一页"
          disabled={pg.page >= pg.pages}
          onClick={() => pg.go(pg.page + 1)}
        >
          <I n="chev-r" size="sm" />
        </A>
      </div>
      <div className="pager-size" role="group" aria-label="每页条数">
        {SIZES.map((n) => (
          <A
            key={n}
            className={`ps-item num${n === size ? ' is-active' : ''}`}
            pressed={n === size}
            onClick={() => set({ size: n === SIZES[0] ? null : String(n) })}
          >
            {n}
          </A>
        ))}
        <span className="ps-label">条/页</span>
      </div>
    </nav>
  );

  return (
    <section className="dz-view view-references">
      <div className={`body-frame${collapsed ? ' is-collapsed' : ''}`}>
        <aside className="sidebar">
          <div className="side-head">
            <button
              type="button"
              className="side-tool"
              aria-label={collapsed ? '展开左栏' : '收起左栏'}
              aria-expanded={!collapsed}
              onClick={toggleSide}
            >
              <I n={collapsed ? 'chev-r' : 'chev-l'} />
            </button>
            <span className="side-tool is-pinned" title="左栏已固定">
              <I n="pin" />
            </span>
          </div>
          <button type="button" className="upload-btn" onClick={() => openUpload()}>
            <I n="plus" size="sm" />
            <span>上传参考视频</span>
          </button>
          <label
            className={`dropzone${over ? ' is-over' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              const f = e.dataTransfer.files?.[0];
              if (f) openUpload(f);
            }}
          >
            <I n="upload" />
            <span className="dz-title">拖拽上传参考视频</span>
            <span className="dz-meta">mp4 / mov / webm</span>
            <input
              type="file"
              accept="video/mp4,video/quicktime,video/webm"
              className="sr-only"
              aria-label="拖拽或选择参考视频"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) openUpload(f);
              }}
            />
          </label>
          <div className="side-divider" />
          <div className="side-sec">
            <div className="side-sec-head">
              <I n="chev-d" size="xs" />
              <span>视频来源</span>
            </div>
            <button
              type="button"
              className={`side-item${!mine ? ' is-active' : ''}`}
              aria-current={!mine ? 'true' : undefined}
              onClick={() => set({ view: null, folder: null })}
            >
              <I n="flame" />
              <span className="lbl">爆款选片</span>
              <span className="cnt num">{hotPicks.data?.length ?? 0}</span>
            </button>
            <button
              type="button"
              className={`side-item${mine && folder === 'all' ? ' is-active' : ''}`}
              aria-current={mine && folder === 'all' ? 'true' : undefined}
              onClick={() => set({ view: 'mine', folder: null })}
            >
              <I n="film" />
              <span className="lbl">我的参考视频</span>
              <span className="cnt num">{refs.length}</span>
            </button>
          </div>
          <nav aria-label="参考视频文件夹">
            <DzFolderGroup
              title="参考文件夹"
              folders={folders}
              current={folder}
              onSelect={(f) => set({ view: 'mine', folder: f === 'all' ? null : f })}
              count={(id) => inFolder(refs, folders, id).length}
              unfiled={refs.filter((r) => !r.folderId).length}
              endpoint={`/clients/${client.id}/reference-folders`}
              onChanged={refresh}
              pinned={pinnedFolders}
              onPin={(f, next) =>
                void put(`/clients/${client.id}/reference-folders/${f.id}/pin`, { pinned: next })
                  .then(refresh)
                  .then(() => notify(next ? `已固定「${f.name}」` : `已取消固定「${f.name}」`))
                  .catch((e: Error) => notify(e.message))
              }
            />
          </nav>
        </aside>

        <main className="stage">
          <div className="stage-head">
            <h1 className="stage-title">
              {title}{' '}
              <span className="cnt num" aria-hidden="true">
                {mine ? inView.length : (hotPicks.data?.length ?? 0)}
              </span>
            </h1>
            <div className="view-switch" role="group" aria-label="视图">
              <A
                className={`vs-item${!mine ? ' is-active' : ''}`}
                pressed={!mine}
                onClick={() => set({ view: null, folder: null })}
              >
                爆款选片
              </A>
              <A
                className={`vs-item${mine ? ' is-active' : ''}`}
                pressed={mine}
                onClick={() => set({ view: 'mine' })}
              >
                我的参考库
              </A>
            </div>
          </div>
          <div className="rank-bar">
            {!mine &&
              RANKS.map((r) => (
                <A
                  key={r}
                  className={`rank-pill${rank === r ? ' is-active' : ''}`}
                  pressed={rank === r}
                  onClick={() => setRank(r)}
                >
                  {r}
                </A>
              ))}
            <label className="refs-search">
              <I n="search" size="sm" />
              <input
                aria-label="搜索参考视频"
                placeholder="搜索参考视频或钩子"
                value={query}
                onChange={(e) =>
                  set({ q: e.target.value, view: e.target.value ? 'mine' : params.get('view') })
                }
              />
            </label>
          </div>

          {!mine && (
            <>
              <HotMemes />
              <HotPicks rank={rank} shown={hotPage.rows} />
              <section className="mine-sec">
                <div className="mine-head">
                  <b className="mine-title">我的参考视频</b>
                  <span className="mine-cnt num">共 {refs.length} 条</span>
                </div>
                {table}
              </section>
            </>
          )}
          {mine && table}
          {pager}
        </main>
      </div>
      {uploading && (
        <UploadDialog
          defaultFolder={folderObj?.id ?? ''}
          initialFile={dropFile}
          onClose={closeUpload}
          onDone={(id) => {
            closeUpload();
            void refresh();
            navigate(`/references/${id}`);
          }}
          analysisEnabled={analysisEnabled}
        />
      )}
    </section>
  );
}

/** 表格里的小封面：拆解过就取镜头里的一帧，没拆解就用视频第 0.5 秒 */
function RefThumb({ item }: { item: RefItem }) {
  const { client } = useWorkspace();
  const at = coverAt(item.storyboard);
  return at !== null ? (
    <img className="ref-thumb" src={thumbUrl(client.id, item.assetId, at)} alt="" loading="lazy" />
  ) : (
    <video
      className="ref-thumb"
      src={`${fileUrl(client.id, item.assetId)}#t=0.5`}
      preload="metadata"
      muted
      playsInline
    />
  );
}

async function fetchRevision(clientId: string, assetId: string) {
  const d = await request<{ labelRevision: number }>(`/clients/${clientId}/references/${assetId}`);
  return d.labelRevision;
}

/** 上传参考视频弹窗：上传后进详情页看拆解进度。 */
function UploadDialog({
  defaultFolder,
  initialFile,
  onClose,
  onDone,
  analysisEnabled,
}: {
  defaultFolder: string;
  initialFile?: File | null;
  onClose: () => void;
  onDone: (assetId: string) => void;
  analysisEnabled: boolean;
}) {
  const { client, notify } = useWorkspace();
  const { folders } = useReferenceLibrary();
  const [draft, setDraft] = useState<UploadDraft>({
    file: initialFile ?? null,
    name: '',
    folderId: defaultFolder,
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  // 直接打开带 ?upload=1 的地址时，文件夹列表可能晚一步才加载出来
  useEffect(() => {
    if (defaultFolder) setDraft((d) => (d.folderId ? d : { ...d, folderId: defaultFolder }));
  }, [defaultFolder]);
  const submit = async () => {
    if (!draft.file) return setErr('先选一条视频');
    setBusy(true);
    setErr('');
    try {
      const { asset, startError } = await uploadReference(client.id, draft.file, {
        name: draft.name,
        folderId: draft.folderId || null,
        analyze: analysisEnabled,
      });
      notify(
        startError
          ? `视频已存进参考视频库，但拆解没开始：${startError}`
          : analysisEnabled
            ? '已上传，正在拆解'
            : '已存进参考视频库',
      );
      onDone(asset.id);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      title="上传参考视频"
      onClose={() => !busy && onClose()}
      width={620}
      footer={
        <>
          <span className="gy-muted" style={{ marginRight: 'auto' }}>
            会存进参考视频库
          </span>
          <Btn variant="ghost" disabled={busy} onClick={onClose}>
            取消
          </Btn>
          <Btn variant="primary" busy={busy} disabled={!draft.file} onClick={() => void submit()}>
            {analysisEnabled ? '上传并拆解' : '上传'}
          </Btn>
        </>
      }
    >
      <UploadFields
        draft={draft}
        onChange={setDraft}
        folders={folders}
        analysisEnabled={analysisEnabled}
        disabled={busy}
      />
      {err && <Notice tone="error">{err}</Notice>}
    </Dialog>
  );
}
