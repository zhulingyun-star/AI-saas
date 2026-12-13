import GySelect from '../../gy/Select';
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, CircleAlert, Film, Package, SlidersHorizontal, Sparkles, Users } from 'lucide-react';
import { post, put, request } from '../../api';
import { useWorkspace } from '../../components/UI';
import { Btn, Chip, Notice } from '../../gy/ui';
import { folderPath, orderedFolders } from '../../gy/folders';
import { ReferencePicker } from '../references';
import { clock, sec, thumbUrl, useReferenceLibrary } from '../references/data';
import type { StoryboardState } from '../../storyboard';
import {
  analysisLabel,
  needsReview,
  useLibrary,
  type Analysis,
  type ProductItem,
} from '../products/data';
import ProductPicker from './ProductPicker';
import { ProductButton, RatioPicker, ReferenceRow } from './parts';
import { chipOf, StoryRefChips } from './StoryParts';
import {
  formatRR,
  MODE_LABEL,
  useProjectLibrary,
  useRefreshProjects,
  type Mode,
  type ProjectItem,
} from './data';

/** 新建页能选的：复刻、简易、故事。框架/专业模式彻底不再从这里新建，老的框架模式项目照常打开（ModeDetail）。 */
type NewMode = Extract<Mode, 'REMAKE' | 'FRAMEWORK' | 'ONE_CLICK' | 'STORY'>;
/** [key, 标题, 描述, tag, Icon, soon] */
const MODES: [NewMode, string, string, string, typeof Film, boolean][] = [
  ['REMAKE', '复刻', '照参考视频的结构和节奏，换成你的商品。', '主推', Film, false],
  ['ONE_CLICK', '简易', '资料齐了，自动出方向、分镜和成片。', '', Sparkles, false],
  ['FRAMEWORK', '专业', 'AI 出 3 个方向挑着用，逐镜改分镜；可以几个方向同时出片对比。', '', SlidersHorizontal, false],
  ['STORY', '短剧', '剧情化带货，从人物设定生成完整剧本与分镜。', '', Users, false],
];
const MODE_PARAM: Record<string, NewMode> = {
  remake: 'REMAKE',
  oneclick: 'ONE_CLICK',
  'one-click': 'ONE_CLICK',
  story: 'STORY',
  pro: 'FRAMEWORK',
  framework: 'FRAMEWORK',
};
/** 复刻衍生方向（可选）：选定后作为「改编思路」预填进项目（settings.approach），方向步可继续编辑 */
const DERIVE_OPTIONS = [
  ['scene', '换场景', '商品与模特不变，替换拍摄场景'],
  ['action', '换动作', '商品与场景不变，替换人物动作'],
  ['hook', '换开场', '替换前 3 秒钩子，主线不变'],
] as const;
type Derive = (typeof DERIVE_OPTIONS)[number][0];
const deriveHint = (d: Derive) => {
  const opt = DERIVE_OPTIONS.find(([k]) => k === d)!;
  return `衍生方向：${opt[1]}（${opt[2]}）`;
};
const SELECTABLE_MODES = MODES.map(([key]) => key);
/** 每种方式的流程（设计稿 pn-opt 小字） */
const MODE_FLOW: Record<NewMode, string> = {
  REMAKE: '选品 › 参考片 › 改编 › 出片',
  ONE_CLICK: '选品 › 卖点 › 分镜 › 出片',
  FRAMEWORK: '选品 › 方向 › 分镜 › 出片',
  STORY: '选品 › 设定 › 剧本 › 出片',
};
/** 出片模型：建项目时选定，决定一条视频最长多少秒（写剧本、选时长都按它来） */
type VideoFamily = 'seedance-2.5' | 'happy-wan';
const FAMILIES: [VideoFamily, string, number, string][] = [
  ['seedance-2.5', 'Seedance 2.5', 30, '最长 30 秒 · 每次自动选当时最便宜的通道'],
  ['happy-wan', 'Happy Wan', 45, '最长 45 秒 · 适合长一点的讲解和剧情'],
];
const familyMax = (f: VideoFamily) => FAMILIES.find(([k]) => k === f)![2];
const familyName = (f: VideoFamily) => FAMILIES.find(([k]) => k === f)![1];
const familyDurations = (f: VideoFamily) => (familyMax(f) >= 45 ? '15、30 或 45 秒' : '15 或 30 秒');
/** 这次页面加载的标记：区分「同一次加载里返回这一页」和「整页重新打开」 */
const LOAD_ID = Math.random().toString(36).slice(2);
type NewDraft = {
  loadId?: string;
  mode: NewMode;
  productKey: string | null;
  refId: string | null;
  derive: Derive | '';
  storyRefs: string[];
  rr: { ratio: string; resolution: string };
  family?: VideoFamily;
  folderId: string;
  name: string;
  facts: string;
  factsFor: string;
  factsOk: boolean;
};

function readDraft(key: string): NewDraft | null {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? 'null') as NewDraft | null;
  } catch {
    return null;
  }
}
const factsOf = (a?: Analysis) =>
  a?.report
    ? [
        a.report.appearance ? `外观：${a.report.appearance}` : '',
        a.report.material ? `质感（请核对）：${a.report.material}` : '',
      ]
        .filter(Boolean)
        .join('\n')
        .slice(0, 8000)
    : '';

/** 新建项目：选商品、创作方式、（复刻）参考视频、画幅分辨率、文件夹、名称、商品事实。右侧固定摘要。
 *  商品已核对时商品事实直接用商品分析里的，只显示一行；没核对才显示文本框和勾选。 */
export default function ProjectNew() {
  const { client } = useWorkspace();
  const { key } = useLocation();
  return (
    <ProjectNewForm key={client.id + ':' + key} draftKey={`project-new:${client.id}:${key}`} />
  );
}

function ProjectNewForm({ draftKey }: { draftKey: string }) {
  const { client, notify } = useWorkspace();
  const navigate = useNavigate();
  const cache = useQueryClient();
  const [params] = useSearchParams();
  const { products, folders: productFolders, isPending: productsPending } = useLibrary();
  const { refs, folders: refFolders } = useReferenceLibrary();
  const { folders } = useProjectLibrary();
  const refresh = useRefreshProjects();
  const [draft] = useState(() => readDraft(draftKey));
  /** 从首页或左栏带着创作方式进来的：页面里不再让人选第二次，只显示选好的那一种。
   *  草稿只属于同一次访问（按浏览记录的条目存），所以回到这一页时以草稿为准；在页面里换过方式的，回来仍然展开选择。 */
  const entryMode = MODE_PARAM[params.get('mode') ?? ''];
  // 整页打开时浏览记录的 key 都是 default，上一次加载留下的草稿会盖过链接里的 ?mode=：这种情况以链接为准
  // （同一次加载里从商品页点返回，草稿照常恢复）
  const staleDraftMode =
    draftKey.endsWith(':default') && !!entryMode && !!draft && draft.loadId !== LOAD_ID && draft.mode !== entryMode;
  const [mode, setMode] = useState<NewMode>(
    staleDraftMode ? entryMode : (draft?.mode ?? entryMode ?? 'REMAKE'),
  );
  const modeInfo = MODES.find(([k]) => k === mode)!;
  const [productKey, setProductKey] = useState<string | null>(draft?.productKey ?? null);
  const [picked, setPicked] = useState<ProductItem | null>(null);
  const [refId, setRefId] = useState<string | null>(
    draft?.refId ?? params.get('reference') ?? params.get('refId'),
  );
  /** 复刻衍生方向（可选） */
  const [derive, setDerive] = useState<Derive | ''>(draft?.derive ?? '');
  /** 故事：可选的参考视频（0 到 2 条） */
  const [storyRefs, setStoryRefs] = useState<string[]>(draft?.storyRefs ?? []);
  const [rr, setRR] = useState(draft?.rr ?? { ratio: '9:16', resolution: '720p' });
  const [family, setFamily] = useState<VideoFamily>(draft?.family ?? 'seedance-2.5');
  const [folderId, setFolderId] = useState(draft?.folderId ?? params.get('folder') ?? '');
  const [name, setName] = useState(draft?.name ?? '');
  const [facts, setFacts] = useState(draft?.facts ?? '');
  const [factsFor, setFactsFor] = useState(draft?.factsFor ?? '');
  const [factsOk, setFactsOk] = useState(draft?.factsOk ?? false);
  const [picker, setPicker] = useState<'product' | 'reference' | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    try {
      const saved: NewDraft = {
        loadId: LOAD_ID,
        mode,
        productKey,
        refId,
        derive,
        storyRefs,
        rr,
        family,
        folderId,
        name,
        facts,
        factsFor,
        factsOk,
      };
      sessionStorage.setItem(draftKey, JSON.stringify(saved));
    } catch {
      // The form still works if the browser disables session storage.
    }
  }, [
    draftKey,
    mode,
    productKey,
    refId,
    derive,
    storyRefs,
    rr,
    family,
    folderId,
    name,
    facts,
    factsFor,
    factsOk,
  ]);

  // 只有一个商品时直接选上；带着 ?product= 来的选那个
  useEffect(() => {
    if (productKey || productsPending) return;
    const want = params.get('product') ?? params.get('productId');
    const hit = want
      ? products.find((p) => p.group.assets.some((a) => a.id === want))
      : products.length === 1
        ? products[0]
        : undefined;
    if (hit) setProductKey(hit.key);
  }, [products, productsPending, productKey, params]);
  useEffect(() => {
    if (folderId && folders.length && !folders.some((f) => f.id === folderId)) setFolderId('');
  }, [folders, folderId]);

  const product =
    products.find((p) => p.key === productKey) ?? (picked?.key === productKey ? picked : undefined);
  const anchor = product?.anchorId ?? '';
  const analysis = useQuery({
    queryKey: [client.id, 'product-analysis', anchor],
    queryFn: () => request<Analysis>(`/clients/${client.id}/product-groups/${anchor}/analysis`),
    enabled: !!anchor,
  });
  const autoFacts = factsOf(analysis.data);
  const ready = !!product && !needsReview(product) && !!autoFacts.trim();
  const projectFacts = (ready ? autoFacts : factsFor === anchor ? facts : '').trim();
  const projectFactsOk = ready || (factsFor === anchor && factsOk);
  useEffect(() => {
    if (!anchor || factsFor === anchor || analysis.isPending) return;
    setFacts(autoFacts);
    setFactsFor(anchor);
    setFactsOk(false);
  }, [anchor, analysis.isPending, autoFacts, factsFor]);

  const ref = refs.find((r) => r.assetId === refId);
  const board = useQuery<StoryboardState>({
    queryKey: [client.id, refId, 'storyboard'],
    queryFn: () => request(`/clients/${client.id}/assets/${refId}/storyboard`),
    enabled: mode === 'REMAKE' && !!refId && !!ref?.storyboard.hasReport,
  });
  const report = board.data?.report;
  const shotLines = useMemo(
    () =>
      (report?.shots ?? []).map((s, i, all) =>
        (report?.dialogue ?? [])
          .filter((l) => {
            const mid = (l.start + l.end) / 2;
            return mid >= s.start && (mid < s.end || (i === all.length - 1 && mid <= s.end));
          })
          .map((l) => l.text)
          .join(' · '),
      ),
    [report],
  );

  const defaultName = product ? `${product.group.productName} · ${MODE_LABEL[mode]}` : '';
  const finalName = name.trim() || defaultName;
  const block = busy
    ? '正在创建…'
    : !product
      ? '先选一个商品'
      : !product.images.length
        ? '这个商品还没有图片，先去商品库上传'
        : mode === 'REMAKE' && !ref
          ? '选一条参考视频'
          : mode === 'REMAKE' && !ref?.storyboard.hasReport
            ? '等参考视频拆解完成'
            : mode === 'REMAKE' && Math.ceil(ref?.storyboard.duration ?? 0) > familyMax(family)
              ? `参考视频 ${Math.ceil(ref?.storyboard.duration ?? 0)} 秒，超过 ${familyName(family)} 最长 ${familyMax(family)} 秒，换 Happy Wan 或换一条参考视频`
            : !projectFacts
              ? analysis.isPending
                ? '正在读取商品分析…'
                : '商品事实不能为空'
              : !projectFactsOk
                ? '勾选“已核对商品事实”'
                : '';
  const create = async () => {
    if (block || !product) return;
    setBusy(true);
    setErr('');
    try {
      const item = await post<ProjectItem>(`/clients/${client.id}/project-library/projects`, {
        mode,
        productAnchorId: product.anchorId,
        referenceAssetId: mode === 'REMAKE' ? refId : null,
        referenceAssetIds: mode === 'STORY' ? storyRefs : [],
        ratio: rr.ratio,
        resolution: rr.resolution,
        videoFamily: family,
        folderId: folderId || null,
        name: finalName,
        facts: projectFacts,
        factsConfirmed: projectFactsOk,
      });
      await Promise.all([
        refresh(),
        cache.invalidateQueries({ queryKey: [client.id, 'projects'] }),
      ]);
      if (mode === 'REMAKE' && derive && item.flow) {
        // 契约：创建接口不收衍生方向，落地为方向步的「改编思路」预填
        try {
          await put(`/clients/${client.id}/projects/${item.id}/settings`, {
            revision: item.revision,
            approach: deriveHint(derive),
          });
        } catch {
          notify(`项目已创建，衍生方向请到「方向」步手动补写`);
        }
      }
      notify(`项目「${item.name}」已创建`);
      try {
        sessionStorage.removeItem(draftKey);
      } catch {
        /* Storage is optional. */
      }
      navigate(item.flow ? `/p/${item.id}` : item.legacyPath);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };

  const productLines = product
    ? [
        `${product.images.length} 张图 · ${folderPath(productFolders, product.folderId)}`,
        <span
          key="a"
          className={analysisLabel(product)[1] === 'ok' ? '' : 'w'}
        >{`商品分析：${analysisLabel(product)[0]}`}</span>,
      ]
    : ['从商品库里选，也可以在弹窗里新建'];
  return (
    <div className="gy-new gy-project-new">
      <div className="pn-wrap">
        <button type="button" className="pn-back" onClick={() => navigate('/')}>
          <ChevronLeft size={13} aria-hidden="true" />
          项目
        </button>
        <div className="pn-card">
          <div className="pn-head">
            <h1>新建项目</h1>
            <small>创建一条视频生产线：选方式 › 选商品 › 画面与文件夹 › 创建</small>
          </div>

          <div className="pn-field">
            <label htmlFor="pj-name">项目名称</label>
            <input
              id="pj-name"
              className="pn-input"
              maxLength={150}
              value={name}
              placeholder={defaultName || '选了商品后自动起名，例如：AF1 一鞋三搭测评'}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="pn-field">
            <span className="pn-label">创作方式</span>
            <div
              className="pn-opts"
              role="radiogroup"
              aria-label="创作方式"
              onKeyDown={(event) => {
                const delta = ['ArrowRight', 'ArrowDown'].includes(event.key)
                  ? 1
                  : ['ArrowLeft', 'ArrowUp'].includes(event.key)
                    ? -1
                    : 0;
                if (!delta) return;
                event.preventDefault();
                const index = SELECTABLE_MODES.indexOf(mode);
                const next =
                  SELECTABLE_MODES[(index + delta + SELECTABLE_MODES.length) % SELECTABLE_MODES.length];
                setMode(next);
                event.currentTarget.querySelector<HTMLButtonElement>(`[data-mode="${next}"]`)?.focus();
              }}
            >
              {MODES.map(([k, t, d, tag, Icon, soon]) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  className={`pn-opt${mode === k ? ' is-on' : ''}`}
                  aria-checked={mode === k}
                  tabIndex={mode === k ? 0 : -1}
                  data-mode={k}
                  disabled={soon}
                  title={d}
                  onClick={() => !soon && setMode(k as NewMode)}
                >
                  <span className="pn-opt-top">
                    <Icon size={14} aria-hidden="true" />
                    <b>{t}</b>
                    {tag && <span className="pn-tag">{tag}</span>}
                  </span>
                  <small>{MODE_FLOW[k]}</small>
                </button>
              ))}
            </div>
            <small className="pn-hint">{modeInfo[2]}</small>
          </div>

          <div className="pn-field">
            <span className="pn-label">出片模型</span>
            <div className="pn-opts pn-opts-2" role="radiogroup" aria-label="出片模型">
              {FAMILIES.map(([k, t, , d]) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  className={`pn-opt${family === k ? ' is-on' : ''}`}
                  aria-checked={family === k}
                  onClick={() => setFamily(k)}
                >
                  <span className="pn-opt-top">
                    <b>{t}</b>
                  </span>
                  <small>{d}</small>
                </button>
              ))}
            </div>
            <small className="pn-hint">建好后写方向、剧本和分镜都按 {familyName(family)} 的时长来，可选 {familyDurations(family)}</small>
          </div>

          <div className="pn-field">
            <span className="pn-label">关联商品</span>
            {product ? (
              <ProductButton
                name={product.group.productName}
                sku={product.group.sku}
                coverId={product.group.cover.mime.startsWith('image/') ? product.group.cover.id : null}
                lines={productLines}
                onClick={() => setPicker('product')}
              />
            ) : (
              <button type="button" className="pn-picker" onClick={() => setPicker('product')}>
                <Package size={15} aria-hidden="true" />
                <span>选择商品（商品库 · {products.length} 个 SPU）</span>
                <ChevronRight size={14} aria-hidden="true" />
              </button>
            )}
          </div>

          {mode === 'REMAKE' && (
            <div className="pn-field">
              <span className="pn-label">参考片</span>
              {ref ? (
                <ReferenceRow
                  item={ref}
                  lines={[`来自参考视频库 · ${folderPath(refFolders, ref.folderId)}`]}
                  action={
                    <Btn size="xs" onClick={() => setPicker('reference')}>
                      换一条
                    </Btn>
                  }
                />
              ) : (
                <button type="button" className="pn-picker" onClick={() => setPicker('reference')}>
                  <Film size={15} aria-hidden="true" />
                  <span>选一条参考视频（我的参考 {refs.length} 条，也可以上传新的）</span>
                  <ChevronRight size={14} aria-hidden="true" />
                </button>
              )}
              {report && (
                <div className="gy-pjshots" aria-label="参考视频的镜头">
                  {report.shots.map((s, i) => (
                    <div className="sh" key={s.id}>
                      <span className="fr">
                        <img
                          src={thumbUrl(client.id, ref!.assetId, (s.start + s.end) / 2)}
                          alt={`镜头 ${i + 1}`}
                          loading="lazy"
                        />
                        <i>镜头 {i + 1}</i>
                      </span>
                      <span className="tm">
                        {sec(s.start)}–{sec(s.end)} 秒
                      </span>
                      <span className="ln">{shotLines[i] || <em>没有台词</em>}</span>
                    </div>
                  ))}
                </div>
              )}
              {report?.summary && <small className="pn-hint">结构：{report.summary}</small>}
              {ref && (
                <div className="pn-derive">
                  <span className="pn-sublabel">
                    衍生方向<small>（可选，商品与模特不变）</small>
                  </span>
                  <span className="pn-chips">
                    {DERIVE_OPTIONS.map(([key, label, desc]) => (
                      <Chip
                        key={key}
                        pressed={derive === key}
                        disabled={busy}
                        title={desc}
                        onClick={() => setDerive((cur) => (cur === key ? '' : key))}
                      >
                        {label}
                      </Chip>
                    ))}
                  </span>
                </div>
              )}
            </div>
          )}
          {mode === 'STORY' && (
            <div className="pn-field">
              <span className="pn-label">
                参考片（可选）<small>照爆款的剧情和节奏改编；剧本步也能加、能换</small>
              </span>
              <StoryRefChips
                refs={storyRefs
                  .map((id) => refs.find((r) => r.assetId === id))
                  .filter((r): r is NonNullable<typeof r> => !!r)
                  .map(chipOf)}
                onChange={(next) => setStoryRefs(next.map((x) => x.assetId))}
              />
            </div>
          )}

          <div className="pn-row2">
            <div className="pn-field">
              <span className="pn-label">画面</span>
              <RatioPicker ratio={rr.ratio} resolution={rr.resolution} onChange={setRR} />
              {mode === 'REMAKE' && rr.ratio === '16:9' && (
                <small className="pn-hint">参考视频多是竖屏，横屏会重新构图</small>
              )}
            </div>
            <div className="pn-field">
              <label htmlFor="pj-folder">放进文件夹</label>
              <GySelect
                id="pj-folder"
                className="gy-select"
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
              >
                <option value="">未分类</option>
                {orderedFolders(folders).map((f) => (
                  <option key={f.id} value={f.id}>
                    {folderPath(folders, f.id)}
                  </option>
                ))}
              </GySelect>
            </div>
          </div>

          {product && (
            <div className="pn-field">
              <span className="pn-label">商品事实</span>
              {ready ? (
                <span className="pn-factok">
                  <i />
                  已就绪（修订 {analysis.data?.revision ?? 0}）
                  <Link state={{ fromProjectDraft: true }} to={`/products/${product.anchorId}`}>
                    查看商品分析
                  </Link>
                </span>
              ) : (
                <div className="gy-factwrap">
                  <span className="src">
                    {analysis.isPending
                      ? '正在读取商品分析…'
                      : analysis.data?.report
                        ? `商品分析待核对（修订 ${analysis.data.revision}）`
                        : '暂无商品分析，手动填写'}
                    <Link state={{ fromProjectDraft: true }} to={`/products/${product.anchorId}`}>
                      查看商品分析
                    </Link>
                  </span>
                  <textarea
                    className="gy-textarea"
                    rows={4}
                    maxLength={8000}
                    aria-label="商品事实"
                    value={facts}
                    placeholder="仅填写可证实的外观与卖点"
                    onChange={(e) => {
                      setFacts(e.target.value);
                      setFactsOk(false);
                    }}
                  />
                  <label className="gy-check">
                    <input
                      type="checkbox"
                      checked={factsOk}
                      disabled={!facts.trim()}
                      onChange={(e) => setFactsOk(e.target.checked)}
                    />
                    已核对商品事实
                  </label>
                </div>
              )}
            </div>
          )}

          <aside className="gy-pjsum pn-sum" aria-label="项目摘要">
            <dl>
              <dt>名称</dt>
              <dd>{finalName || '—'}</dd>
              <dt>时长</dt>
              <dd>
                {mode === 'REMAKE'
                  ? ref?.storyboard.hasReport
                    ? `跟参考视频走（${clock(ref.storyboard.duration)}）`
                    : '跟参考视频走'
                  : mode === 'STORY'
                    ? `${familyDurations(family)}，剧本里定`
                    : mode === 'FRAMEWORK'
                      ? `${familyDurations(family)}，选方向时定`
                      : `${familyDurations(family)}，出片设置里选`}
              </dd>
              <dt>模型</dt>
              <dd>
                {familyName(family)} · 最长 {familyMax(family)} 秒
              </dd>
              {mode === 'REMAKE' && (
                <>
                  <dt>参考</dt>
                  <dd className={ref?.storyboard.hasReport ? '' : 'no'}>
                    {ref
                      ? `${ref.name}${ref.storyboard.hasReport ? ` · ${ref.storyboard.shotCount ?? 0} 个镜头` : ' · 还不能用'}`
                      : '还没选'}
                    {ref && ` · ${derive ? DERIVE_OPTIONS.find(([k]) => k === derive)![1] : '不衍生'}`}
                  </dd>
                </>
              )}
              {mode === 'STORY' && (
                <>
                  <dt>参考</dt>
                  <dd>
                    {storyRefs
                      .map((id) => refs.find((r) => r.assetId === id)?.name)
                      .filter(Boolean)
                      .join('、') || '不用'}
                  </dd>
                </>
              )}
              <dt>画面</dt>
              <dd>
                {formatRR(rr)} · {folderPath(folders, folderId || null)} · {MODE_LABEL[mode]}
              </dd>
              <dt>事实</dt>
              <dd className={projectFactsOk ? '' : 'no'}>{projectFactsOk ? '已就绪' : '待核对'}</dd>
            </dl>
            {block && (
              <span className="block" role="status">
                <CircleAlert size={13} aria-hidden="true" />
                {block}
              </span>
            )}
            <div className="pn-actions">
              <Btn variant="primary" busy={busy} disabled={!!block} onClick={() => void create()}>
                创建项目
              </Btn>
              <Btn onClick={() => navigate('/')}>取消</Btn>
            </div>
            {err && <Notice tone="error">{err}</Notice>}
          </aside>
        </div>
      </div>
      {picker === 'product' && (
        <ProductPicker
          selected={product?.anchorId}
          onClose={() => setPicker(null)}
          onPick={(p) => {
            setPicked(p);
            setProductKey(p.key);
            setPicker(null);
          }}
        />
      )}
      {picker === 'reference' && (
        <ReferencePicker
          selectedId={refId}
          onClose={() => setPicker(null)}
          onPick={(item) => {
            setRefId(item.assetId);
            setPicker(null);
          }}
        />
      )}
    </div>
  );
}
