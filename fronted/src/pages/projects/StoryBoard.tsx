import GySelect from '../../gy/Select';
import { useMemo, useState } from 'react';
import { ImagePlus, Plus, RotateCcw, Trash2, Wand2, X } from 'lucide-react';
import { post, put } from '../../api';
import { useWorkspace } from '../../components/UI';
import { Btn, Card, Dialog, Notice } from '../../gy/ui';
import { sec } from '../references/data';
import { applyFix, ignoreKey, liveHits, type AdContext, type AdHit } from '../../adcheck';
import { AdSummary, AdText } from './StepStoryboard';
import { TopBar, Waiting } from './parts';
import { LinesEdit } from './StoryScript';
import { ImagePicker, Thumb } from './StoryParts';
import { useSessionDraft } from '../../gy/useSessionDraft';
import type { StoryStepProps } from './StoryDetail';
import { storyAd, type StoryCut, type StoryFlow, type StoryShotText } from './data';

type Edit = Omit<StoryCut, 'start' | 'end'>;
const toEdit = (s: StoryCut): Edit => ({
  ...s,
  lines: s.lines.map((l) => ({ ...l })),
  caption: s.caption ?? '',
  captionLook: s.captionLook ?? '',
  productImages: [...(s.productImages ?? [])],
  refs: (s.refs ?? []).map((r) => ({ ...r })),
});
const textOf = (s: StoryShotText): StoryShotText => ({
  camera: s.camera,
  light: s.light,
  visual: s.visual,
  action: s.action,
  product: s.product,
  lines: s.lines,
  sound: s.sound,
  prompt: s.prompt,
  caption: s.caption ?? '',
  captionLook: s.captionLook ?? '',
});
const differs = (s: StoryCut) =>
  !!s.origin && JSON.stringify(textOf(s)) !== JSON.stringify(textOf(s.origin));
const FIELDS: [keyof StoryShotText, string, number, string][] = [
  ['visual', '画面', 300, '谁在哪、看到什么'],
  ['camera', '运镜', 60, '推近、跟拍、固定中景'],
  ['light', '光线', 60, '暖光、路灯冷光'],
  ['action', '人物动作', 300, '人物在做什么'],
  ['product', '商品露出', 120, '商品在这一镜怎么出现'],
  ['sound', '声音', 120, '环境音、音效'],
];
const scopeOf = (shot: string, line: number) => `story:${shot}:${line}`;

/** 第 3 步 分镜：剧本确认后，AI 拆成镜头并给每镜写出片提示词（没有文字模型时按分场排好自己写）。
 *  每镜可改、可恢复 AI 原文、可单镜重写；也可以整段重拆。确认按钮在顶部操作栏。 */
export default function StoryBoardStep({ flow: f, apply, go }: StoryStepProps) {
  const { client, notify } = useWorkspace();
  const pid = f.project.id;
  const sc = f.script;
  const b = f.board;
  const [draft, setDraft] = useSessionDraft<Edit[]>(
    `story-board:${client.id}:${pid}:${b.revision}`,
  );
  const [busy, setBusy] = useState<string>('');
  const [err, setErr] = useState('');
  const [redo, setRedo] = useState<'ai' | 'manual' | null>(null);
  const [ask, setAsk] = useState<{ id: string; text: string } | null>(null);
  const [ignored, setIgnored] = useState<Set<string>>(() => new Set(f.ignores));
  const [pickFor, setPickFor] = useState<number | null>(null);
  const ctx: AdContext = useMemo(() => storyAd(f), [f]);
  const clean = f.setup.clean;
  const labels = f.setup.imageLabels;
  const imgNo = (id: string) => f.product.imageIds.indexOf(id) + 1;
  const imgLabel = (id: string) => `图${imgNo(id)}${labels[id] ? ` ${labels[id]}` : ''}`;
  const maxImages = f.options.maxImages ?? 30;
  const sceneNo = (id: string) => sc.data.scenes.findIndex((x) => x.id === id) + 1;
  const sceneOf = (id: string) => sc.data.scenes.find((x) => x.id === id);

  const call = async (key: string, fn: () => Promise<StoryFlow>, done: string) => {
    setBusy(key);
    setErr('');
    try {
      apply(await fn());
      notify(done);
      return true;
    } catch (e) {
      setErr((e as Error).message);
      return false;
    } finally {
      setBusy('');
    }
  };
  const generate = (manual: boolean) =>
    call(
      manual ? 'manual' : 'ai',
      () =>
        post<StoryFlow>(`/clients/${client.id}/projects/${pid}/story/board/generate`, {
          revision: b.revision,
          manual,
        }),
      manual ? '已按分场排好镜头' : 'AI 拆好了分镜',
    );
  const save = (edits: Edit[], confirmed: boolean, done: string) =>
    call(
      'save',
      () =>
        put<StoryFlow>(`/clients/${client.id}/projects/${pid}/story/board`, {
          revision: b.revision,
          shots: edits.map(({ origin: _o, ...x }) => x),
          confirmed,
        }),
      done,
    ).then((ok) => {
      if (ok) setDraft(null);
      return ok;
    });

  if (!sc.confirmed)
    return (
      <>
        <TopBar
          actions={
            <Btn variant="primary" onClick={() => go(2)}>
              去确认剧本
            </Btn>
          }
        >
          剧本待确认。
        </TopBar>
        <Card className="gy-pjs gy-lockc">
          <b>剧本确认后拆分镜</b>
        </Card>
      </>
    );

  if (!b.saved)
    return (
      <>
        <TopBar
          actions={
            <>
              <Btn busy={busy === 'manual'} disabled={!!busy} onClick={() => void generate(true)}>
                自己写分镜
              </Btn>
              <Btn
                variant="primary"
                busy={busy === 'ai'}
                disabled={!!busy || !f.aiEnabled}
                title={f.aiEnabled ? undefined : '还没配置文字模型'}
                onClick={() => void generate(false)}
              >
                <Wand2 size={14} aria-hidden="true" />
                AI 拆分镜
              </Btn>
            </>
          }
        >
          按「<b>{sc.data.title}</b>」的 {sc.data.scenes.length} 场拆成镜头，每镜写出片提示词。
        </TopBar>
        {err && <Notice tone="error">{err}</Notice>}
        {busy === 'ai' ? (
          <Card className="gy-pjs gy-lockc" role="status">
            <b>
              <Waiting label="正在拆分镜…" typical="30–90 秒" />
            </b>
          </Card>
        ) : (
          <Card className="gy-pjs gy-lockc">
            <b>还没有分镜</b>
            {!f.aiEnabled && <span className="gy-muted">还没配置文字模型，可以自己写。</span>}
          </Card>
        )}
      </>
    );

  const editing = draft !== null;
  const view: Edit[] = draft ?? b.shots.map(toEdit);
  const imageCount = new Set([
    ...f.product.imageIds,
    ...view.flatMap((x) => (x.refs ?? []).map((r) => r.id)),
  ]).size;
  const setClean = (on: boolean) =>
    call(
      'clean',
      () =>
        put<StoryFlow>(`/clients/${client.id}/projects/${pid}/story/setup`, {
          revision: f.revision,
          clean: on,
        }),
      on ? '已改成纯净版：出片不要字幕和花字' : '已改回带文案：每镜文案写进出片词',
    );
  const total = view.reduce((n, x) => n + (Number(x.duration) || 0), 0);
  const missing = view.map((x, i) => (x.prompt.trim() ? 0 : i + 1)).filter(Boolean);
  const timeOk = total === sc.data.duration;
  const setShot = (i: number, patch: Partial<Edit>) =>
    setDraft((cur) => cur!.map((x, k) => (k === i ? { ...x, ...patch } : x)));
  const items = view.flatMap((s, i) =>
    s.lines.map((l, j) => ({
      lab: `镜头 ${i + 1} · 第 ${j + 1} 句`,
      text: l.text,
      scope: scopeOf(s.id, j),
      anchor: `sshot-${i + 1}`,
      fix: (h: AdHit, v: string) => {
        const base = view.map((x) => ({ ...x, lines: x.lines.map((y) => ({ ...y })) }));
        base[i].lines[j].text = applyFix(base[i].lines[j].text, h, v);
        if (editing) setDraft(base);
        else void save(base, false, v ? `已换成「${v}」` : `已删掉「${h.word}」`);
      },
    })),
  );
  const nHits = items.reduce((n, it) => n + liveHits(it.text, ctx, it.scope, ignored).length, 0);
  const ignore = async (scope: string, text: string, h: AdHit) => {
    const key = ignoreKey(scope, text, h);
    setIgnored((cur) => new Set([...cur, key]));
    try {
      setIgnored(
        new Set(await post<string[]>(`/clients/${client.id}/projects/${pid}/ad-ignores`, { key })),
      );
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const restore = (i: number) => {
    const o = b.shots[i].origin;
    if (!o) return;
    const base = b.shots.map(toEdit);
    base[i] = { ...base[i], ...textOf(o), lines: o.lines.map((l) => ({ ...l })) };
    void save(base, false, `镜头 ${i + 1} 已恢复成 AI 原文${b.confirmed ? '，要重新确认' : ''}`);
  };
  const rewriteOne = (shotId: string, instruction: string, i: number) =>
    call(
      `shot:${shotId}`,
      () =>
        post<StoryFlow>(
          `/clients/${client.id}/projects/${pid}/story/board/shots/${shotId}/rewrite`,
          { revision: b.revision, instruction },
        ),
      `镜头 ${i + 1} 已重写`,
    ).then((ok) => ok && setAsk(null));

  const why = !timeOk
    ? `镜头加起来 ${total} 秒，要等于 ${sc.data.duration} 秒`
    : missing.length
      ? `镜头 ${missing.join('、')} 还没写出片提示词`
      : '';
  const bar = editing ? (
    <TopBar
      actions={
        <>
          <Btn variant="ghost" disabled={!!busy} onClick={() => setDraft(null)}>
            取消
          </Btn>
          <Btn
            variant="primary"
            busy={busy === 'save'}
            onClick={() =>
              void save(
                draft!,
                false,
                b.confirmed ? '分镜已保存，改过以后要重新确认' : '分镜已保存',
              )
            }
          >
            保存
          </Btn>
        </>
      }
    >
      正在改分镜 · 共 <b className={timeOk ? '' : 'gy-warntext'}>{total}</b> / {sc.data.duration}{' '}
      秒。
      {nHits > 0 && <span className="gy-adwarn">还有 {nHits} 处可能违规的说法</span>}
    </TopBar>
  ) : (
    <TopBar
      actions={
        <>
          <Btn disabled={!!busy} onClick={() => setDraft(b.shots.map(toEdit))}>
            改分镜
          </Btn>
          <Btn disabled={!!busy} onClick={() => setRedo(f.aiEnabled ? 'ai' : 'manual')}>
            {f.aiEnabled ? '整段重写' : '按分场重排'}
          </Btn>
          {b.confirmed && !b.stale ? (
            <Btn variant="primary" onClick={() => go(4)}>
              去出片
            </Btn>
          ) : (
            <Btn
              variant="primary"
              busy={busy === 'save'}
              disabled={!!why || b.stale || !!busy}
              title={why || undefined}
              onClick={() =>
                void save(b.shots.map(toEdit), true, '分镜已确认').then((ok) => ok && go(5))
              }
            >
              确认分镜，去出片
            </Btn>
          )}
        </>
      }
    >
      {b.confirmed && !b.stale ? (
        <>
          分镜已确认 · {b.shots.length} 个镜头 · {sc.data.duration} 秒。
        </>
      ) : why ? (
        <span className="gy-warntext">{why}。</span>
      ) : (
        <>逐镜看画面和出片提示词。</>
      )}
      {nHits > 0 && <span className="gy-adwarn">还有 {nHits} 处可能违规的说法</span>}
    </TopBar>
  );

  return (
    <>
      {bar}
      {err && <Notice tone="error">{err}</Notice>}
      {b.stale && (
        <Notice
          tone="warn"
          title="剧本已变更，当前分镜基于旧版剧本"
          actions={
            <Btn size="xs" onClick={() => setRedo(f.aiEnabled ? 'ai' : 'manual')}>
              {f.aiEnabled ? '按新剧本重拆' : '按新分场重排'}
            </Btn>
          }
        />
      )}
      <Card className="gy-sbset" aria-label="出片要求">
        <label className="gy-check">
          <input
            type="checkbox"
            checked={clean}
            disabled={!!busy}
            onChange={(e) => void setClean(e.target.checked)}
          />
          纯净版：不要字幕和花字
        </label>
        <span className={`gy-muted${imageCount > maxImages ? ' gy-warntext' : ''}`}>
          参考图 {imageCount} / {maxImages} 张（商品图 {f.product.imageIds.length} 张）
        </span>
      </Card>
      <AdSummary
        items={items}
        ctx={ctx}
        ignored={ignored}
        onIgnore={(scope, t, h) => void ignore(scope, t, h)}
      />
      <Card className="gy-pjs">
        <h3>
          分镜
          {b.source === 'MANUAL' && <i className="gy-srctag">手写</i>}
          <small>
            按「{sc.data.title}」拆 · {view.length} 个镜头 · {sc.data.duration} 秒
          </small>
        </h3>
        {view.map((s, i) => {
          const o = b.shots.find((x) => x.id === s.id);
          const scene = sceneOf(s.sceneId);
          const promptHits = liveHits(s.prompt, ctx, `story:${s.id}:prompt`, ignored);
          const busyShot = busy === `shot:${s.id}`;
          return (
            <div className="gy-sshot" id={`sshot-${i + 1}`} key={s.id || i}>
              <div className="h">
                <b>镜头 {i + 1}</b>
                <small>
                  {o && !editing ? `${sec(o.start)}–${sec(o.end)} 秒` : `${s.duration} 秒`}
                </small>
                <small>
                  第 {sceneNo(s.sceneId) || '?'} 场{scene?.place ? ` · ${scene.place}` : ''}
                </small>
              </div>
              <div className="tx">
                {editing ? (
                  <div className="gy-sbedit">
                    <div className="row3">
                      <label>
                        属于
                        <GySelect
                          className="gy-select"
                          aria-label={`镜头 ${i + 1} 属于哪一场`}
                          value={s.sceneId}
                          onChange={(e) => setShot(i, { sceneId: e.target.value })}
                        >
                          {sc.data.scenes.map((x, k) => (
                            <option key={x.id} value={x.id}>
                              第 {k + 1} 场 · {x.place}
                            </option>
                          ))}
                        </GySelect>
                      </label>
                      <label>
                        时长（秒）
                        <input
                          className="gy-input"
                          type="number"
                          min={1}
                          max={10}
                          aria-label={`镜头 ${i + 1} 的时长`}
                          value={s.duration}
                          onChange={(e) => setShot(i, { duration: Number(e.target.value) })}
                        />
                      </label>
                    </div>
                    {FIELDS.map(([k, label, max, ph]) => (
                      <label key={k}>
                        {label}
                        <input
                          className="gy-input"
                          maxLength={max}
                          placeholder={ph}
                          aria-label={`镜头 ${i + 1} 的${label}`}
                          value={s[k] as string}
                          onChange={(e) => setShot(i, { [k]: e.target.value } as Partial<Edit>)}
                        />
                      </label>
                    ))}
                    <LinesEdit
                      lines={s.lines}
                      who={[f.options.narrator, ...sc.data.characters.map((c) => c.name)]}
                      max={3}
                      ctx={ctx}
                      label={`镜头 ${i + 1} `}
                      onChange={(lines) => setShot(i, { lines })}
                    />
                    <div className="row3 gy-sbcap">
                      <label>
                        画面文案
                        <input
                          className="gy-input"
                          maxLength={60}
                          aria-label={`镜头 ${i + 1} 的画面文案`}
                          placeholder={clean ? '纯净版不用' : '画面上的字，比如：这一次 重新定义'}
                          value={s.caption ?? ''}
                          onChange={(e) => setShot(i, { caption: e.target.value })}
                        />
                      </label>
                      <label>
                        位置和样式
                        <input
                          className="gy-input"
                          maxLength={40}
                          aria-label={`镜头 ${i + 1} 的文案位置和样式`}
                          placeholder="画面中间，大号白字"
                          value={s.captionLook ?? ''}
                          onChange={(e) => setShot(i, { captionLook: e.target.value })}
                        />
                      </label>
                    </div>
                    {f.product.imageIds.length > 1 && (
                      <div
                        className="gy-sbimgs"
                        role="group"
                        aria-label={`镜头 ${i + 1} 用哪几张商品图`}
                      >
                        <span>商品图</span>
                        {f.product.imageIds.map((id) => {
                          const on = (s.productImages ?? []).includes(id);
                          return (
                            <button
                              key={id}
                              type="button"
                              className="gy-sbimg"
                              aria-pressed={on}
                              aria-label={`镜头 ${i + 1} 用${imgLabel(id)}`}
                              onClick={() =>
                                setShot(i, {
                                  productImages: on
                                    ? (s.productImages ?? []).filter((x) => x !== id)
                                    : [...(s.productImages ?? []), id],
                                })
                              }
                            >
                              <Thumb id={id} label={imgLabel(id)} />
                            </button>
                          );
                        })}
                        <small className="gy-muted">不选就按商品图整体来</small>
                      </div>
                    )}
                    <div className="gy-sbrefs" aria-label={`镜头 ${i + 1} 的参考图`}>
                      <span>参考图</span>
                      {(s.refs ?? []).map((r, k) => (
                        <span className="gy-sbref" key={r.id}>
                          <Thumb id={r.id} />
                          <input
                            className="gy-input"
                            maxLength={30}
                            aria-label={`镜头 ${i + 1} 参考图 ${k + 1} 的用途`}
                            placeholder="用途：场景参考"
                            value={r.note}
                            onChange={(e) =>
                              setShot(i, {
                                refs: (s.refs ?? []).map((x, j) =>
                                  j === k ? { ...x, note: e.target.value } : x,
                                ),
                              })
                            }
                          />
                          <button
                            type="button"
                            className="gy-icon-btn"
                            aria-label={`删掉镜头 ${i + 1} 参考图 ${k + 1}`}
                            onClick={() =>
                              setShot(i, { refs: (s.refs ?? []).filter((_, j) => j !== k) })
                            }
                          >
                            <X size={12} />
                          </button>
                        </span>
                      ))}
                      {(s.refs ?? []).length < 3 && (
                        <Btn size="xs" onClick={() => setPickFor(i)}>
                          <ImagePlus size={12} aria-hidden="true" />
                          加参考图
                        </Btn>
                      )}
                    </div>
                    <label>
                      出片提示词
                      <textarea
                        className="gy-textarea"
                        rows={4}
                        maxLength={800}
                        aria-label={`镜头 ${i + 1} 的出片提示词`}
                        placeholder="把画面、运镜、光线、人物动作、商品露出写成一段；人物带上固定外观"
                        value={s.prompt}
                        onChange={(e) => setShot(i, { prompt: e.target.value })}
                      />
                    </label>
                    <span className="gy-row">
                      <Btn
                        size="xs"
                        variant="ghost"
                        onClick={() => setDraft((cur) => cur!.filter((_, k) => k !== i))}
                        disabled={view.length <= 1}
                      >
                        <Trash2 size={12} aria-hidden="true" />
                        删掉这一镜
                      </Btn>
                    </span>
                  </div>
                ) : (
                  <>
                    <dl>
                      {FIELDS.map(([k, label]) =>
                        s[k] ? (
                          <span key={k} style={{ display: 'contents' }}>
                            <dt>{label}</dt>
                            <dd>{s[k] as string}</dd>
                          </span>
                        ) : null,
                      )}
                      {s.caption ? (
                        <>
                          <dt>画面文案</dt>
                          <dd className={clean ? 'gy-off' : ''}>
                            「{s.caption}」{s.captionLook && <small> · {s.captionLook}</small>}
                            {clean && <small> · 纯净版不出</small>}
                          </dd>
                        </>
                      ) : null}
                      {(s.productImages ?? []).length > 0 && (
                        <>
                          <dt>商品图</dt>
                          <dd className="gy-sbthumbs">
                            {(s.productImages ?? []).map((id) => (
                              <Thumb key={id} id={id} label={imgLabel(id)} />
                            ))}
                          </dd>
                        </>
                      )}
                      {(s.refs ?? []).length > 0 && (
                        <>
                          <dt>参考图</dt>
                          <dd className="gy-sbthumbs">
                            {(s.refs ?? []).map((r) => (
                              <Thumb key={r.id} id={r.id} label={r.note || '参考'} />
                            ))}
                          </dd>
                        </>
                      )}
                      <dt>台词</dt>
                      <dd className="nl">
                        {s.lines.length ? (
                          s.lines.map((l, j) => (
                            <span key={j} className="q">
                              <small>{l.who}</small>「
                              <AdText
                                text={l.text}
                                label={`镜头 ${i + 1} 第 ${j + 1} 句：`}
                                hits={liveHits(l.text, ctx, scopeOf(s.id, j), ignored)}
                                onFix={(h, v) =>
                                  items.find((it) => it.scope === scopeOf(s.id, j))?.fix(h, v)
                                }
                                onIgnore={(h) => void ignore(scopeOf(s.id, j), l.text, h)}
                              />
                              」
                            </span>
                          ))
                        ) : (
                          <em>没有台词</em>
                        )}
                      </dd>
                    </dl>
                    <div className={`gy-sprompt${s.prompt ? '' : ' miss'}`}>
                      <b>出片提示词</b>
                      {s.prompt ? (
                        <AdText text={s.prompt} hits={promptHits} />
                      ) : (
                        <em>还没写：点「改分镜」写这一镜的提示词</em>
                      )}
                    </div>
                    {ask?.id === s.id ? (
                      <form
                        className="gy-sask"
                        onSubmit={(e) => {
                          e.preventDefault();
                          void rewriteOne(s.id, ask.text, i);
                        }}
                      >
                        <input
                          className="gy-input"
                          maxLength={300}
                          autoFocus
                          aria-label={`镜头 ${i + 1} 修改要求`}
                          placeholder="修改要求，例如：改成雨夜、镜头推近（选填）"
                          value={ask.text}
                          onChange={(e) => setAsk({ id: s.id, text: e.target.value })}
                        />
                        <Btn
                          size="xs"
                          variant="ghost"
                          disabled={busyShot}
                          onClick={() => setAsk(null)}
                        >
                          取消
                        </Btn>
                        <Btn size="xs" variant="primary" type="submit" busy={busyShot}>
                          重写
                        </Btn>
                      </form>
                    ) : (
                      <span className="gy-row gy-sacts">
                        {f.aiEnabled && (
                          <Btn
                            size="xs"
                            variant="ghost"
                            disabled={!!busy}
                            onClick={() => setAsk({ id: s.id, text: '' })}
                          >
                            <Wand2 size={12} aria-hidden="true" />
                            重写这一镜
                          </Btn>
                        )}
                        {o && differs(o) && (
                          <Btn
                            size="xs"
                            variant="ghost"
                            disabled={!!busy}
                            onClick={() => restore(i)}
                          >
                            <RotateCcw size={12} aria-hidden="true" />
                            恢复 AI 原文
                          </Btn>
                        )}
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
        {editing && view.length < 12 && (
          <button
            type="button"
            className="gy-addline"
            onClick={() =>
              setDraft((cur) => [
                ...cur!,
                {
                  id: '',
                  sceneId: sc.data.scenes[sc.data.scenes.length - 1]?.id ?? '',
                  duration: 2,
                  camera: '',
                  light: '',
                  visual: '',
                  action: '',
                  product: '',
                  lines: [],
                  sound: '',
                  prompt: '',
                  caption: '',
                  captionLook: '',
                  productImages: [],
                  refs: [],
                  origin: null,
                },
              ])
            }
          >
            <Plus size={13} aria-hidden="true" />
            加一镜
          </button>
        )}
      </Card>
      {pickFor !== null && draft && (
        <ImagePicker
          exclude={(draft[pickFor]?.refs ?? []).map((r) => r.id)}
          productImages={f.product.imageIds}
          onClose={() => setPickFor(null)}
          onPick={(a) => {
            const i = pickFor;
            setPickFor(null);
            setShot(i, { refs: [...(draft[i]?.refs ?? []), { id: a.id, note: '' }].slice(0, 3) });
          }}
        />
      )}
      {redo && (
        <Dialog
          title={redo === 'ai' ? '整段重写分镜' : '按分场重排'}
          onClose={() => !busy && setRedo(null)}
          footer={
            <>
              <Btn variant="ghost" disabled={!!busy} onClick={() => setRedo(null)}>
                取消
              </Btn>
              <Btn
                variant="primary"
                busy={!!busy}
                onClick={() => void generate(redo === 'manual').then(() => setRedo(null))}
              >
                {redo === 'ai' ? '重写' : '重排'}
              </Btn>
            </>
          }
        >
          <p>
            {redo === 'ai'
              ? `按「${sc.data.title}」现在的剧本重新拆镜头、重写每镜提示词，现在的分镜会被替换，需要重新确认。`
              : '按现在的分场每场排一镜，提示词清空自己写，现在的分镜会被替换。'}
            已经出过的版本不受影响。
          </p>
        </Dialog>
      )}
    </>
  );
}
