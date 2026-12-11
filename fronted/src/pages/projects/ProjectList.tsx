import GySelect from '../../gy/Select';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Link } from 'react-router-dom';
import { fileUrl, put } from '../../api';
import { useWorkspace } from '../../components/UI';
import { Btn, Dialog, Field, Notice } from '../../gy/ui';
import { DzFolderGroup, folderPath, InlineName, orderedFolders } from '../../gy/folders';
import { I } from '../../dz/Icon';
import { A, Pager } from '../../dz/Pager';
import { useListNavigation } from '../../gy/listNavigation';
import {
  inFolder,
  MODE_LABEL,
  projectPath,
  utc,
  useProjectLibrary,
  useRefreshProjects,
  deliveredThisWeek,
  projectStage,
  STAGE_LABEL,
  type Mode,
  type ProjectItem,
} from './data';

/** 流程进度（设计稿 .flow）：每种方式四步，按真实记录判断走到哪一步 */
function flowOf(p: ProjectItem): [string, boolean][] {
  const v = p.versions ?? { count: 0, usable: 0 };
  const shipped = !!v.usable;
  const picked = !!p.product;
  if (p.mode === 'REMAKE')
    return [
      ['选品', picked],
      ['参考片', !!p.reference],
      ['改编', p.storyboardConfirmed],
      ['出片', shipped],
    ];
  if (p.mode === 'STORY')
    return [
      ['选品', picked],
      ['设定', !!p.story?.scriptSaved],
      ['剧本', !!p.story?.scriptConfirmed && !!p.story?.boardConfirmed],
      ['出片', shipped],
    ];
  const x = p.plan;
  if (p.mode === 'ONE_CLICK')
    return [
      ['选品', picked],
      ['卖点', !!x?.directions],
      ['分镜', !!x?.selected && x.boardsConfirmed >= x.selected],
      ['出片', shipped],
    ];
  if (p.mode === 'FRAMEWORK')
    return [
      ['创意对话', !!x?.selected],
      ['分镜', !!x?.selected && x.boardsConfirmed >= x.selected],
      ['出片', shipped],
    ];
  return [
    ['选品', picked],
    ['出片', shipped],
  ];
}
function Flow({ p }: { p: ProjectItem }) {
  const steps = flowOf(p);
  const now = steps.findIndex(([, done]) => !done);
  return (
    <div className="flow" aria-label={`流程进度：${now < 0 ? '已交付' : '进行到' + steps[now][0]}`}>
      {steps.map(([label, done], i) => (
        <span key={label} style={{ display: 'contents' }}>
          {i > 0 && <span className={`flow-line${steps[i - 1][1] ? ' is-done' : ''}`} />}
          <span className={`flow-step${done ? ' is-done' : i === now ? ' is-now' : ''}`}>
            <i />
            {label}
          </span>
        </span>
      ))}
    </div>
  );
}
const md = (v?: string | null) => {
  const d = utc(v);
  return d
    ? `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    : '—';
};
/** 更多筛选：时长按段，画面按比例和分辨率；只列出现有项目里真的有的值 */
const DURS: [string, string, (s: number) => boolean][] = [
  ['30', '≤30s', (s) => s > 0 && s <= 30],
  ['45', '30–45s', (s) => s > 30 && s <= 45],
  ['60', '45–60s', (s) => s > 45 && s <= 60],
  ['60+', '>60s', (s) => s > 60],
];

/** 项目列表：按文件夹看、搜索、改名、移动。点项目进详情（新版建的都进四步详情，旧流程的作品进旧制作页）。 */
export default function ProjectList() {
  const { client, notify } = useWorkspace();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { folders, projects, isPending, error } = useProjectLibrary();
  const refresh = useRefreshProjects();
  const query = params.get('q') ?? '';
  // 用最新的地址参数改：刚点完左栏文件夹就打字时，不会把旧文件夹写回去
  const setQuery = (value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set('q', value);
        else next.delete('q');
        return next;
      },
      { replace: true },
    );
  const list = useListNavigation(!isPending);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [moving, setMoving] = useState<ProjectItem | null>(null);
  const [moveTo, setMoveTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const folder = params.get('folder') ?? 'all';
  const folderObj = folders.find((f) => f.id === folder);
  const inView = inFolder(projects, folders, folderObj ? folderObj.id : folder);
  const q = query.trim().toLowerCase();
  const setParam = (key: string, value: string | null) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  const modes = (Object.keys(MODE_LABEL) as Mode[]).filter((m) => inView.some((p) => p.mode === m));
  const modeParam = params.get('mode') as Mode | null;
  const mode = modeParam && modes.includes(modeParam) ? modeParam : null;
  // 创作者：按建项目的人分；查不到的老项目不进任何一个人的筛选
  const creators = [
    ...new Map(
      inView.filter((p) => p.creator).map((p) => [p.creator!, p.creatorName || p.creator!]),
    ).entries(),
  ];
  const whoParam = params.get('who');
  const who = whoParam && creators.some(([u]) => u === whoParam) ? whoParam : null;
  const stageParam = params.get('stage');
  const stage =
    stageParam === 'week' || (stageParam && stageParam in STAGE_LABEL) ? stageParam : null;
  const matchStage = (p: ProjectItem, st: string | null) =>
    !st || (st === 'week' ? deliveredThisWeek(p) : projectStage(p) === st);
  const durs = DURS.filter(([, , t]) => inView.some((p) => t(p.duration)));
  const durParam = params.get('dur');
  const dur = durs.some(([k]) => k === durParam) ? durParam : null;
  const pics = [...new Set(inView.flatMap((p) => [p.ratio, p.resolution].filter(Boolean)))].sort();
  const picParam = params.get('pic');
  const pic = picParam && pics.includes(picParam) ? picParam : null;
  const base = inView.filter(
    (p) =>
      (!mode || p.mode === mode) &&
      (!dur || DURS.find(([k]) => k === dur)![2](p.duration)) &&
      (!pic || p.ratio === pic || p.resolution === pic) &&
      (!who || p.creator === who) &&
      (!q ||
        `${p.name} ${p.product?.name ?? ''} ${p.reference?.name ?? ''} ${MODE_LABEL[p.mode]}`
          .toLowerCase()
          .includes(q)),
  );
  const rows = base.filter((p) => matchStage(p, stage));
  const stageChips: [string, string, string][] = [
    ['doing', STAGE_LABEL.doing, 'doing'],
    ['review', STAGE_LABEL.review, 'review'],
    ['done', STAGE_LABEL.done, 'done'],
    ['week', '本周新交付', 'week'],
  ];
  const title = folderObj
    ? folderPath(folders, folderObj.id)
    : folder === 'unfiled'
      ? '未分类'
      : '全部项目';
  const newLink = folderObj ? `/p/new?folder=${folderObj.id}` : '/p/new';
  const open = (p: ProjectItem) => {
    list.remember();
    navigate(projectPath(p), { state: list.state });
  };

  /** 分享：复制项目链接（团队成员登录后能直接打开） */
  const share = async (p: ProjectItem) => {
    const url = `${window.location.origin}${projectPath(p)}`;
    try {
      await navigator.clipboard.writeText(url);
      notify(`已复制「${p.name}」的链接`);
    } catch {
      notify(url);
    }
  };
  const rename = async (p: ProjectItem, value: string | null) => {
    setRenaming(null);
    const name = value?.trim();
    if (!name || name === p.name) return;
    try {
      await put(`/clients/${client.id}/projects/${p.id}/name`, { name, revision: p.revision });
      await refresh();
      notify(`已改名为「${name}」`);
    } catch (e) {
      notify((e as Error).message);
    }
  };
  const move = async () => {
    if (!moving) return;
    setBusy(true);
    setErr('');
    try {
      await put(`/clients/${client.id}/projects/${moving.id}/folder`, { folderId: moveTo || null });
      await refresh();
      notify(`已移到「${folderPath(folders, moveTo || null)}」`);
      setMoving(null);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const goFolder = (f: string) => {
    setPage(1);
    navigate(f === 'all' ? '/' : `/?folder=${encodeURIComponent(f)}`);
  };
  const pick = (key: string, value: string | null) => {
    setPage(1);
    setParam(key, value);
  };
  const shown = rows
    .slice((Math.min(page, Math.max(1, Math.ceil(rows.length / size))) - 1) * size)
    .slice(0, size);
  const empty = error
    ? `项目加载失败：${(error as Error).message}`
    : isPending
      ? '正在加载项目…'
      : !projects.length
        ? '还没有项目'
        : q
          ? `没有找到“${query.trim()}”`
          : '这个文件夹还没有项目';

  return (
    <section className="dz-view view-projects">
      <div className="body-frame">
        <aside className="sidebar">
          <Link className="side-new-btn" to={newLink}>
            <I n="plus" />
            <span>新建项目</span>
          </Link>
          <nav aria-label="项目文件夹">
            <DzFolderGroup
              title="项目文件夹"
              folders={folders}
              current={folder}
              onSelect={goFolder}
              all={{ label: '全部项目', count: projects.length }}
              count={(id) => inFolder(projects, folders, id).length}
              unfiled={projects.filter((p) => !p.folderId).length}
              endpoint={`/clients/${client.id}/project-folders`}
              onChanged={refresh}
            />
          </nav>
        </aside>

        <main className="main">
          <div className="main-head">
            <h1 className="page-title">
              {title}{' '}
              <span className="t-cnt num" aria-hidden="true">
                {inView.length}
              </span>
            </h1>
            <Link className="btn-dark" to={newLink}>
              <I n="plus" size="sm" />
              <span>新建项目</span>
            </Link>
          </div>

          <div className="filter-bar">
            <div className="filter-rows">
              <div className="filter-row" role="group" aria-label="按创作者筛选">
                <span className="filter-label">创作者</span>
                <A
                  className={`fp${!who ? ' is-active' : ''}`}
                  pressed={!who}
                  onClick={() => pick('who', null)}
                >
                  全部 <em className="num">{inView.length}</em>
                </A>
                {creators.map(([u, label]) => (
                  <A
                    key={u}
                    className={`fp${who === u ? ' is-active' : ''}`}
                    pressed={who === u}
                    onClick={() => pick('who', u)}
                  >
                    {label} <em className="num">{inView.filter((p) => p.creator === u).length}</em>
                  </A>
                ))}
              </div>
              <div className="filter-row" role="group" aria-label="按创作方式筛选">
                <span className="filter-label">方式</span>
                <A
                  className={`fp${!mode ? ' is-active' : ''}`}
                  pressed={!mode}
                  onClick={() => pick('mode', null)}
                >
                  全部
                </A>
                {modes.map((m) => (
                  <A
                    key={m}
                    className={`fp${mode === m ? ' is-active' : ''}`}
                    pressed={mode === m}
                    onClick={() => pick('mode', m)}
                  >
                    {MODE_LABEL[m]}
                  </A>
                ))}
              </div>
              <details className="more-filters" open={!!(dur || pic) || undefined}>
                <summary>
                  <span>更多筛选</span>
                  <I n="chev-d" size="xs" />
                </summary>
                <div className="filter-rows is-extra">
                  <div className="filter-row" role="group" aria-label="按时长筛选">
                    <span className="filter-label">时长</span>
                    <A
                      className={`fp${!dur ? ' is-active' : ''}`}
                      pressed={!dur}
                      onClick={() => pick('dur', null)}
                    >
                      全部
                    </A>
                    {durs.map(([k, label]) => (
                      <A
                        key={k}
                        className={`fp${dur === k ? ' is-active' : ''}`}
                        pressed={dur === k}
                        onClick={() => pick('dur', k)}
                      >
                        {label}
                      </A>
                    ))}
                  </div>
                  <div className="filter-row" role="group" aria-label="按画面筛选">
                    <span className="filter-label">画面</span>
                    <A
                      className={`fp${!pic ? ' is-active' : ''}`}
                      pressed={!pic}
                      onClick={() => pick('pic', null)}
                    >
                      全部
                    </A>
                    {pics.map((x) => (
                      <A
                        key={x}
                        className={`fp${pic === x ? ' is-active' : ''}`}
                        pressed={pic === x}
                        onClick={() => pick('pic', x)}
                      >
                        {x}
                      </A>
                    ))}
                  </div>
                </div>
              </details>
            </div>
            <label className="search-box">
              <I n="search" size="sm" />
              <input
                aria-label="搜索项目"
                placeholder="搜索项目名或商品"
                value={query}
                onChange={(e) => {
                  setPage(1);
                  setQuery(e.target.value);
                }}
              />
            </label>
          </div>

          <div className="pipe-strip" role="group" aria-label="按进度筛选">
            {stageChips.map(([key, label, tone]) => (
              <button
                key={key}
                type="button"
                className={`pipe-chip${tone === 'doing' ? ' is-run' : tone === 'week' ? '' : ' is-' + tone}${stage === key ? ' is-on' : ''}`}
                aria-pressed={stage === key}
                onClick={() => pick('stage', stage === key ? null : key)}
              >
                <i />
                {label} <b className="num">{base.filter((p) => matchStage(p, key)).length}</b>
              </button>
            ))}
          </div>

          <section className="table-card">
            <table className="proj-table">
              <thead>
                <tr>
                  <th>项目</th>
                  <th>方式</th>
                  <th>流程进度</th>
                  <th>文件夹</th>
                  <th>创作者</th>
                  <th className="num">成片</th>
                  <th className="num">更新</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((p) => (
                  <tr
                    key={p.id}
                    tabIndex={0}
                    aria-label={`打开项目 ${p.name}`}
                    onClick={() => renaming !== p.id && open(p)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && e.target === e.currentTarget) open(p);
                    }}
                  >
                    <td>
                      <div className="p-cell">
                        {p.product?.coverId ? (
                          <img
                            className="p-thumb"
                            src={fileUrl(client.id, p.product.coverId)}
                            alt=""
                            loading="lazy"
                          />
                        ) : (
                          <span className="p-thumb is-empty" />
                        )}
                        {renaming === p.id ? (
                          <span className="p-title" onClick={(e) => e.stopPropagation()}>
                            <InlineName
                              label="项目名称"
                              initial={p.name}
                              maxLength={150}
                              className="side-rename"
                              onDone={(v) => void rename(p, v)}
                            />
                          </span>
                        ) : (
                          <div className="p-title">
                            <b title={p.name}>{p.name}</b>
                            <small>
                              更新于 {md(p.updatedAt)}
                              {!p.flow && ' · 在旧的制作页里打开'}
                            </small>
                          </div>
                        )}
                      </div>
                    </td>
                    <td>
                      <span className="mode-tag">{MODE_LABEL[p.mode]}</span>
                    </td>
                    <td>
                      <Flow p={p} />
                    </td>
                    <td>{folderPath(folders, p.folderId)}</td>
                    <td>{p.creatorName ?? <span className="muted">—</span>}</td>
                    <td className="num">{p.versions?.count ?? 0}</td>
                    <td className="num muted p-upd">
                      {md(p.updatedAt)}
                      <span className="row-ops" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          aria-label={`重命名项目 ${p.name}`}
                          title="重命名"
                          onClick={() => setRenaming(p.id)}
                        >
                          <I n="edit" size="xs" />
                        </button>
                        <button
                          type="button"
                          aria-label={`移动项目 ${p.name}`}
                          title="移动到文件夹"
                          onClick={() => {
                            setMoveTo(p.folderId ?? '');
                            setErr('');
                            setMoving(p);
                          }}
                        >
                          <I n="folder" size="xs" />
                        </button>
                      </span>
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <button type="button" className="share-link" onClick={() => void share(p)}>
                        分享 ›
                      </button>
                    </td>
                  </tr>
                ))}
                {!shown.length && (
                  <tr className="is-empty">
                    <td colSpan={8}>{empty}</td>
                  </tr>
                )}
              </tbody>
            </table>
            <Pager
              total={rows.length}
              page={page}
              size={size}
              onPage={setPage}
              onSize={(n) => {
                setSize(n);
                setPage(1);
              }}
            />
          </section>
        </main>
      </div>
      {moving && (
        <Dialog
          title="移动到文件夹"
          onClose={() => !busy && setMoving(null)}
          footer={
            <>
              <Btn variant="ghost" disabled={busy} onClick={() => setMoving(null)}>
                取消
              </Btn>
              <Btn variant="primary" busy={busy} onClick={() => void move()}>
                移动
              </Btn>
            </>
          }
        >
          <Field label={`把「${moving.name}」放进`} htmlFor="pj-move">
            <GySelect
              id="pj-move"
              className="gy-select"
              value={moveTo}
              onChange={(e) => setMoveTo(e.target.value)}
            >
              <option value="">未分类</option>
              {orderedFolders(folders).map((f) => (
                <option key={f.id} value={f.id}>
                  {folderPath(folders, f.id)}
                </option>
              ))}
            </GySelect>
          </Field>
          {err && <Notice tone="error">{err}</Notice>}
        </Dialog>
      )}
    </section>
  );
}
