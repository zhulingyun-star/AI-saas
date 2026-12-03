import GySelect from '../../gy/Select';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Film, Plus, Upload } from 'lucide-react';
import { Btn, EmptyState, Notice, PageHead, SearchBox } from '../../gy/ui';
import { ListPages, useListNavigation, useListPage } from '../../gy/listNavigation';
import { MODE_LABEL } from '../projects/data';
import {
  DIMS,
  groupBy,
  hookLabel,
  personaLabel,
  REVIEW_STATES,
  reviewState,
  useVideoLibrary,
  videoName,
  type VideoItem,
} from './data';
import { VideoCard } from './parts';

const SORTS = [
  ['', '默认'],
  ['ctr', '点击率'],
  ['cvr', '转化率'],
  ['roi', '投产比'],
] as const;

/** 资产库列表：所有项目出好的成片。左栏选分类方式就按它分组；上面按商品、创作方式、审片状态、开头、人群筛选。 */
export default function VideoList() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { videos, pending, isPending, query } = useVideoLibrary();
  const by = DIMS.find((d) => d.key === params.get('by'));
  const get = (k: string) => params.get(k) ?? '';
  const set = (k: string, v: string) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        next.delete('page');
        if (v) next.set(k, v);
        else next.delete(k);
        return next;
      },
      { replace: true },
    );
  const sort = get('sort') as '' | 'ctr' | 'cvr' | 'roi';
  const q = get('q').trim().toLowerCase();
  const filters: [string, string, string[], (v: VideoItem) => string][] = [
    [
      'product',
      '商品',
      uniq(videos.map((v) => v.product?.name ?? '商品不在了')),
      (v) => v.product?.name ?? '商品不在了',
    ],
    [
      'mode',
      '创作方式',
      uniq(videos.map((v) => MODE_LABEL[v.mode] ?? '其他')),
      (v) => MODE_LABEL[v.mode] ?? '其他',
    ],
    ['state', '审片状态', REVIEW_STATES, (v) => reviewState(v)[0]],
    ['hook', '开头类型', uniq(videos.map(hookLabel)), hookLabel],
    ['persona', '人群', uniq(videos.map(personaLabel)), personaLabel],
  ];
  let rows = videos.filter(
    (v) =>
      filters.every(([k, , , of]) => !get(k) || of(v) === get(k)) &&
      (!get('perf') || !!v.perf) &&
      (!q ||
        `${videoName(v)} ${v.product?.name ?? ''} ${v.hook} ${v.personaName} ${v.scene} ${v.direction?.title ?? ''} ${v.code} ${v.adName} ${v.standardName ?? ''}`
          .toLowerCase()
          .includes(q)),
  );
  if (sort)
    rows = [...rows].sort((a, b) => {
      const x = a.perf?.[sort],
        y = b.perf?.[sort];
      return x == null && y == null ? 0 : x == null ? 1 : y == null ? -1 : y - x;
    });
  const groups = by ? groupBy(rows, by) : [];
  function groupLabel(key: string) {
    return `${by?.label.slice(1)}：${key}`;
  }
  const items = by
    ? groups.flatMap(({ key, videos }) => videos.map((video) => ({ key, video })))
    : rows.map((video) => ({ key: '', video }));
  const page = useListPage(items, 10);
  const navigation = useListNavigation(!isPending);
  const grid = (list: VideoItem[]) => (
    <div className="gy-vgrid">
      {list.map((v) => (
        <VideoCard key={v.id} v={v} sort={sort} navigation={navigation} />
      ))}
    </div>
  );

  return (
    <div className="gy-page gy-new gy-video-list">
      <PageHead title={by ? `全部成片 · ${by.label}分组` : '全部成片'}>
        <Btn onClick={() => navigate('/library/data/import')}>
          <Upload size={14} aria-hidden="true" />
          导入投放表格
        </Btn>
        <Btn variant="primary" onClick={() => navigate('/p/new')}>
          <Plus size={14} aria-hidden="true" />
          新建项目
        </Btn>
      </PageHead>
      <div className="gy-libbar" role="group" aria-label="筛选成片">
        {filters.map(([k, label, options]) => (
          <label key={k} className={`gy-fsel${get(k) ? ' on' : ''}`}>
            {label}
            <GySelect
              aria-label={`按${label}筛选`}
              value={get(k)}
              onChange={(e) => set(k, e.target.value)}
            >
              <option value="">全部</option>
              {options.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </GySelect>
          </label>
        ))}
        <span className="gy-sortby">
          排序
          <span className="gy-seg" role="group" aria-label="排序">
            {SORTS.map(([k, t]) => (
              <button
                key={k}
                type="button"
                aria-pressed={sort === k}
                onClick={() => set('sort', k)}
              >
                {t}
              </button>
            ))}
          </span>
        </span>
        <label className="gy-chk">
          <input
            type="checkbox"
            checked={!!get('perf')}
            onChange={(e) => set('perf', e.target.checked ? '1' : '')}
          />
          只看填了投放数据的
        </label>
        <SearchBox
          label="搜索成片"
          placeholder="搜索项目、商品、命名、开头、人群或视频编号"
          value={get('q')}
          onChange={(v) => set('q', v)}
        />
      </div>
      {query.error && <Notice tone="error">{(query.error as Error).message}</Notice>}
      {isPending ? (
        <span className="gy-muted">正在加载成片…</span>
      ) : !videos.length ? (
        <EmptyState title="还没有出好的成片" icon={<Film size={22} />}>
          {pending > 0 && <span>{pending} 版暂无成片，去项目查看。</span>}
          <Btn variant="primary" onClick={() => navigate('/')}>
            去项目
          </Btn>
        </EmptyState>
      ) : !rows.length ? (
        <EmptyState title="没有符合筛选的成片">
          <Btn onClick={() => setParams(by ? { by: by.key } : {}, { replace: true })}>清除筛选</Btn>
        </EmptyState>
      ) : by ? (
        <div className="gy-vgroups">
          {groups
            .filter((g) => page.rows.some((row) => row.key === g.key))
            .map((g) => (
              <section key={g.key} className="gy-vgroup" aria-label={groupLabel(g.key)}>
                <h2>
                  {g.key}
                  <small>{g.videos.length} 条</small>
                </h2>
                {grid(page.rows.filter((row) => row.key === g.key).map((row) => row.video))}
              </section>
            ))}
        </div>
      ) : (
        grid(page.rows.map((row) => row.video))
      )}
      <ListPages {...page} />
      {page.pages === 1 && videos.length > 0 && (
        <p className="gy-muted gy-libfoot">
          共 {videos.length} 条成片{rows.length !== videos.length ? `，筛出 ${rows.length} 条` : ''}
        </p>
      )}
    </div>
  );
}
function uniq(xs: string[]) {
  return [...new Set(xs)].sort((a, b) => a.localeCompare(b, 'zh'));
}
