import GySelect from '../../gy/Select';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, RotateCcw, Send, Trash2 } from 'lucide-react';
import { ApiError, post, put } from '../../api';
import { useWorkspace } from '../../components/UI';
import { Btn, Card, Notice, Spinner } from '../../gy/ui';
import { useSessionDraft } from '../../gy/useSessionDraft';
import { adCheck, AD_CAT_LABEL, type AdContext } from '../../adcheck';
import { AdText } from './StepStoryboard';
import { TopBar } from './parts';
import { StoryRefChips } from './StoryParts';
import type { StoryStepProps } from './StoryDetail';
import {
  storyAd,
  type StoryFlow,
  type StoryLine,
  type StoryMessage,
  type StoryScene,
  type StoryScript,
} from './data';

const EXAMPLES = ['想拍一条霸总反转短剧', '泰式广告，先惨后爽', '小人国工厂溯源'];
const REF_EXAMPLES = [
  '照参考视频的剧情，人物换成小猫',
  '保留节奏，换成我们的商品',
  '有哪些改编方式',
];
const OWN = '__own__';
const SCENE_FIELDS = ['place', 'action', 'lines', 'mood', 'product'] as const;
/** 一处改动落在剧本哪里：返回要高亮的 key（和 data-chg 匹配） */
export function changeKeys(changes: string[]) {
  const out = new Set<string>();
  for (const c of changes) {
    if (c.startsWith('removed.')) continue;
    out.add(c);
    const m = c.match(/^scenes\.([^.]+)$/);
    if (m) for (const f of SCENE_FIELDS) out.add(`scenes.${m[1]}.${f}`);
  }
  return out;
}
export const removedCount = (changes: string[]) =>
  changes.filter((c) => c.startsWith('removed.')).length;
const cloneScript = (s: StoryScript): StoryScript => JSON.parse(JSON.stringify(s));
type Pending = { text: string; state: 'sending' | 'failed'; error?: string; conflict?: boolean };

/** 第 2 步 剧本：左边和 AI 对话，右边是结构化的剧本，随对话更新；也可直接修改。确认按钮在顶部操作栏。 */
export default function StoryScriptStep({ flow: f, apply, go, reload }: StoryStepProps) {
  const { client, notify } = useWorkspace();
  const pid = f.project.id;
  const sc = f.script;
  const [text, setText] = useState('');
  const [pending, setPending] = useState<Pending | null>(null);
  const [hl, setHl] = useState<{ keys: Set<string>; n: number; removed: number } | null>(null);
  const [draft, setDraft] = useSessionDraft<StoryScript>(
    `story-script:${client.id}:${pid}:${sc.revision}`,
  );
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const ctx: AdContext = useMemo(() => storyAd(f), [f]);
  const [promo, setPromo] = useState(f.setup.promo);
  useEffect(() => setPromo(f.setup.promo), [f.setup.promo]);
  const [ownStyle, setOwnStyle] = useState<string | null>(null);
  const styles = f.options.styles ?? [];
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [f.messages.length, pending]);
  const sending = pending?.state === 'sending';

  const send = async (raw: string) => {
    const t = raw.trim();
    if (!t || sending) return;
    setPending({ text: t, state: 'sending' });
    setText('');
    try {
      const next = await post<StoryFlow>(`/clients/${client.id}/projects/${pid}/story/turn`, {
        scriptRevision: sc.revision,
        text: t,
      });
      apply(next);
      setPending(null);
      const ch = next.changes ?? [];
      if (ch.length) {
        setHl({ keys: changeKeys(ch), n: ch.length, removed: removedCount(ch) });
        setDraft(null);
      }
    } catch (e) {
      setPending({
        text: t,
        state: 'failed',
        error: (e as Error).message,
        conflict: e instanceof ApiError && e.status === 409,
      });
    }
  };
  const saveScript = async (data: StoryScript, confirmed: boolean, done: string) => {
    setBusy(true);
    setErr('');
    try {
      apply(
        await put<StoryFlow>(`/clients/${client.id}/projects/${pid}/story/script`, {
          revision: sc.revision,
          script: data,
          confirmed,
        }),
      );
      setDraft(null);
      setHl(null);
      notify(done);
      return true;
    } catch (e) {
      setErr((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const setup = async (body: Record<string, unknown>, done: string) => {
    setBusy(true);
    setErr('');
    try {
      apply(
        await put<StoryFlow>(`/clients/${client.id}/projects/${pid}/story/setup`, {
          revision: f.revision,
          ...body,
        }),
      );
      notify(done);
      return true;
    } catch (e) {
      setErr((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const setStyle = (style: string) => {
    if (style === (sc.data.style ?? '')) return;
    void saveScript(
      { ...cloneScript(sc.data), style },
      false,
      `${style ? `风格改成「${style}」` : '不限风格'}${sc.confirmed ? '，剧本要重新确认' : ''}`,
    ).then((ok) => ok && setOwnStyle(null));
  };
  const persona = (name: string) => {
    const p = f.product.personas.find((x) => x.name === name);
    void (async () => {
      try {
        apply(
          await put<StoryFlow>(`/clients/${client.id}/projects/${pid}/settings`, {
            revision: f.revision,
            personaName: name,
            personaId: p?.id ?? '',
          }),
        );
      } catch (e) {
        setErr((e as Error).message);
      }
    })();
  };

  const editing = draft !== null;
  const lineHits = (s: StoryScript) =>
    s.scenes.reduce((n, x) => n + x.lines.reduce((m, l) => m + adCheck(l.text, ctx).length, 0), 0);
  const nHits = lineHits(draft ?? sc.data);
  const curStyle = sc.data.style ?? '';
  const styleValue =
    ownStyle !== null ? OWN : !curStyle || styles.includes(curStyle) ? curStyle : OWN;
  const promoDirty = promo.trim() !== f.setup.promo;
  const setupBar = (
    <Card className="gy-ssetup" aria-label="拍摄设置">
      <span className="k">参考视频</span>
      <span className="v">
        <StoryRefChips
          refs={f.setup.references}
          max={f.options.maxRefs ?? 2}
          busy={busy}
          onChange={(next) =>
            void setup(
              { referenceIds: next.map((x) => x.assetId) },
              next.length > f.setup.references.length ? '已加参考视频' : '已去掉参考视频',
            )
          }
        />
        {!f.setup.references.length && (
          <small className="gy-muted">可选，照它的剧情和节奏改编</small>
        )}
      </span>
      <label className="k" htmlFor="story-style">
        风格
      </label>
      <span className="v">
        <GySelect
          id="story-style"
          className="gy-select"
          value={styleValue}
          disabled={busy || sending || editing}
          onChange={(e) => {
            if (e.target.value === OWN) setOwnStyle(styles.includes(curStyle) ? '' : curStyle);
            else setStyle(e.target.value);
          }}
        >
          <option value="">不限</option>
          {styles.map((x) => (
            <option key={x} value={x}>
              {x}
            </option>
          ))}
          <option value={OWN}>自己写…</option>
        </GySelect>
        {styleValue === OWN && (
          <form
            className="gy-row"
            onSubmit={(e) => {
              e.preventDefault();
              setStyle((ownStyle ?? curStyle).trim());
            }}
          >
            <input
              className="gy-input"
              maxLength={40}
              aria-label="自定义风格"
              placeholder="例如：复古港风、黏土动画"
              value={ownStyle ?? curStyle}
              disabled={busy || editing}
              onChange={(e) => setOwnStyle(e.target.value)}
            />
            {ownStyle !== null && ownStyle.trim() !== curStyle && (
              <Btn size="xs" type="submit" busy={busy}>
                保存
              </Btn>
            )}
          </form>
        )}
      </span>
      <label className="k" htmlFor="story-promo">
        这次的活动
      </label>
      <form
        className="v gy-row"
        onSubmit={(e) => {
          e.preventDefault();
          void setup({ promo: promo.trim() }, promo.trim() ? '活动已保存' : '已清空活动');
        }}
      >
        <input
          id="story-promo"
          className="gy-input"
          maxLength={300}
          value={promo}
          placeholder="比如：双十一直降 6 折；拍一到手 6 袋；送 6 包试吃（选填）"
          onChange={(e) => setPromo(e.target.value)}
        />
        {promoDirty && (
          <Btn size="xs" type="submit" busy={busy}>
            保存
          </Btn>
        )}
      </form>
    </Card>
  );
  const bar = editing ? (
    <TopBar
      actions={
        <>
          <Btn variant="ghost" disabled={busy} onClick={() => setDraft(null)}>
            取消
          </Btn>
          <Btn
            variant="primary"
            busy={busy}
            onClick={() =>
              void saveScript(
                draft!,
                false,
                sc.confirmed ? '剧本已保存，改过以后要重新确认' : '剧本已保存',
              )
            }
          >
            保存剧本
          </Btn>
        </>
      }
    >
      正在改剧本。
      {nHits > 0 && <span className="gy-adwarn">台词里有 {nHits} 处可能违规的说法</span>}
    </TopBar>
  ) : (
    <TopBar
      actions={
        <>
          <Btn disabled={busy || sending} onClick={() => setDraft(cloneScript(sc.data))}>
            {sc.saved ? '改剧本' : '自己写'}
          </Btn>
          {sc.confirmed ? (
            <Btn variant="primary" onClick={() => go(3)}>
              去分镜
            </Btn>
          ) : (
            <Btn
              variant="primary"
              busy={busy}
              disabled={!!sc.notReady || sending || !sc.saved}
              title={sc.notReady ?? undefined}
              onClick={() => void saveScript(sc.data, true, '剧本已确认').then((ok) => ok && go(3))}
            >
              确认剧本，去分镜
            </Btn>
          )}
        </>
      }
    >
      {sc.confirmed ? (
        <>
          剧本「<b>{sc.data.title}</b>」已确认 · {sc.data.scenes.length} 场。
        </>
      ) : !sc.saved ? (
        <>还没有剧本。</>
      ) : sc.notReady ? (
        <span className="gy-warntext">{sc.notReady}</span>
      ) : (
        <>剧本可以确认了。</>
      )}
      {nHits > 0 && <span className="gy-adwarn">台词里有 {nHits} 处可能违规的说法</span>}
    </TopBar>
  );

  const chat = (
    <Card className={`gy-chat${f.aiEnabled ? '' : ' off'}`} aria-label="与 AI 共创剧本">
      <div className="hd">
        <b>与 AI 共创剧本</b>
        <label className="gy-chatp">
          <span>给谁看</span>
          <GySelect
            className="gy-select"
            aria-label="给谁看"
            value={f.settings.personaName}
            onChange={(e) => persona(e.target.value)}
          >
            <option value="">没指定</option>
            {f.product.personas.map((p) => (
              <option key={p.id ?? p.name} value={p.name}>
                {p.name}
              </option>
            ))}
          </GySelect>
        </label>
      </div>
      {!f.aiEnabled && (
        <Notice tone="info" title="未配置文字模型，暂不可对话">
          剧本和分镜可以自己写。
        </Notice>
      )}
      <div className="list" ref={listRef} role="log" aria-label="对话记录" aria-live="polite">
        {!f.messages.length && !pending && (
          <div className="gy-chatempty">
            {f.aiEnabled ? (
              <>
                <b>描述创作想法，与 AI 讨论后再生成剧本</b>
                <span className="gy-row wrap">
                  {(f.setup.references.length ? REF_EXAMPLES : EXAMPLES).map((x) => (
                    <button key={x} type="button" className="gy-chip" onClick={() => setText(x)}>
                      {x}
                    </button>
                  ))}
                </span>
              </>
            ) : (
              <span className="gy-muted">右边可以自己写剧本。</span>
            )}
          </div>
        )}
        {f.messages.map((m) => (
          <Bubble
            key={m.id}
            m={m}
            onShow={() =>
              setHl({
                keys: changeKeys(m.changes),
                n: m.changes.length,
                removed: removedCount(m.changes),
              })
            }
          />
        ))}
        {!pending &&
          f.aiEnabled &&
          (() => {
            const last = f.messages[f.messages.length - 1];
            const sugs = last?.role === 'assistant' ? (last.suggestions ?? []) : [];
            return sugs.length ? (
              <div className="gy-sugs" role="group" aria-label="快捷回复">
                {sugs.map((x) => (
                  <button
                    key={x}
                    type="button"
                    className="gy-chip"
                    disabled={editing}
                    onClick={() => void send(x)}
                  >
                    {x}
                  </button>
                ))}
              </div>
            ) : null;
          })()}
        {pending && (
          <>
            <div className={`gy-msg me${pending.state === 'failed' ? ' fail' : ''}`}>
              <p>{pending.text}</p>
              {pending.state === 'failed' && (
                <span className="err" role="alert">
                  {pending.error}
                  <span className="gy-row">
                    {pending.conflict ? (
                      <Btn
                        size="xs"
                        onClick={() =>
                          void reload().then(() => {
                            setText(pending.text);
                            setPending(null);
                          })
                        }
                      >
                        刷新
                      </Btn>
                    ) : (
                      <Btn size="xs" onClick={() => void send(pending.text)}>
                        <RotateCcw size={12} aria-hidden="true" />
                        重试
                      </Btn>
                    )}
                    <Btn
                      size="xs"
                      variant="ghost"
                      onClick={() => {
                        setText(pending.text);
                        setPending(null);
                      }}
                    >
                      撤回
                    </Btn>
                  </span>
                </span>
              )}
            </div>
            {pending.state === 'sending' && (
              <div className="gy-msg ai wait" role="status">
                <Spinner /> 正在写…
              </div>
            )}
          </>
        )}
      </div>
      <form
        className="gy-chatin"
        onSubmit={(e) => {
          e.preventDefault();
          void send(text);
        }}
      >
        <textarea
          className="gy-textarea"
          rows={2}
          maxLength={500}
          aria-label="对 AI 说"
          value={text}
          disabled={!f.aiEnabled || sending || editing}
          placeholder={
            !f.aiEnabled
              ? '还没配置文字模型'
              : editing
                ? '先保存或取消正在改的剧本'
                : sc.saved
                  ? '比如：第二场改成雨夜'
                  : '描述创作想法，例如：参照参考视频改编为小猫版'
          }
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void send(text);
            }
          }}
        />
        <Btn
          variant="primary"
          type="submit"
          disabled={!f.aiEnabled || sending || editing || !text.trim()}
          aria-label="发送"
        >
          <Send size={14} aria-hidden="true" />
          发送
        </Btn>
      </form>
    </Card>
  );

  return (
    <>
      {bar}
      {err && <Notice tone="error">{err}</Notice>}
      {setupBar}
      <div className="gy-story">
        {chat}
        <Card className="gy-script" aria-label="剧本">
          {hl && !editing && (
            <div className="gy-chgbar" role="status">
              AI 改了剧本 {hl.n} 处{hl.removed ? `（删掉 ${hl.removed} 项）` : ''}
              ，标黄的是改过的地方。
              <Btn size="xs" variant="ghost" onClick={() => setHl(null)}>
                知道了
              </Btn>
            </div>
          )}
          {editing ? (
            <ScriptForm value={draft} flow={f} ctx={ctx} onChange={setDraft} />
          ) : (
            <ScriptView script={sc.data} flow={f} ctx={ctx} hl={hl?.keys} />
          )}
        </Card>
      </div>
    </>
  );
}

function Bubble({ m, onShow }: { m: StoryMessage; onShow: () => void }) {
  return (
    <div className={`gy-msg ${m.role === 'user' ? 'me' : 'ai'}`}>
      <p>{m.content}</p>
      {m.role === 'assistant' && m.changes.length > 0 && (
        <button type="button" className="gy-msgchg" onClick={onShow}>
          改了剧本 {m.changes.length} 处 · 看改动
        </button>
      )}
    </div>
  );
}

const cls = (hl: Set<string> | undefined, k: string) => (hl?.has(k) ? ' gy-chg' : '');
/** 剧本的查看态：标题、梗概、设定（人物 / 场景 / 道具）、分场；AI 刚改过的地方标黄 */
export function ScriptView({
  script: s,
  flow,
  ctx,
  hl,
}: {
  script: StoryScript;
  flow: StoryFlow;
  ctx: AdContext;
  hl?: Set<string>;
}) {
  if (!s.title && !s.scenes.length && !s.characters.length)
    return (
      <div className="gy-lockc">
        <b>还没有剧本</b>
        <span className="gy-muted">
          {flow.aiEnabled ? '在对话框中描述创作想法。' : '点顶部「自己写」。'}
        </span>
      </div>
    );
  return (
    <div className="gy-sview">
      <div className="hd">
        <h3 className={cls(hl, 'title')}>{s.title || <em>还没起名</em>}</h3>
        <span className={`gy-pill idle${cls(hl, 'duration')}`}>{s.duration} 秒</span>
        {s.style && <span className={`gy-pill idle${cls(hl, 'style')}`}>{s.style}</span>}
        {flow.script.source === 'AI' && <i className="gy-srctag">AI 写的</i>}
      </div>
      <p className={`logline${cls(hl, 'logline')}`}>{s.logline || <em>还没有一句话梗概</em>}</p>
      {s.adapt && (
        <div className={`gy-adapt${cls(hl, 'adapt')}`}>
          {s.adapt.refs.length > 0 && (
            <span>改编自 {s.adapt.refs.map((r) => `「${r.name}」`).join('')}</span>
          )}
          {s.adapt.keep && (
            <span>
              <b>保留</b>
              {s.adapt.keep}
            </span>
          )}
          {s.adapt.change && (
            <span>
              <b>改了</b>
              {s.adapt.change}
            </span>
          )}
        </div>
      )}
      <div className="gy-bible">
        <section>
          <b>人物</b>
          {s.characters.length ? (
            s.characters.map((c) => (
              <span key={c.id} className={`it${cls(hl, `characters.${c.id}`)}`}>
                <b>{c.name}</b>
                {c.role && <small>{c.role}</small>}
                {c.look && <span className="look">{c.look}</span>}
              </span>
            ))
          ) : (
            <em>还没有人物</em>
          )}
        </section>
        <section>
          <b>场景</b>
          {s.places.length ? (
            s.places.map((c) => (
              <span key={c.id} className={`it${cls(hl, `places.${c.id}`)}`}>
                <b>{c.name}</b>
                {c.look && <span className="look">{c.look}</span>}
              </span>
            ))
          ) : (
            <em>还没有</em>
          )}
        </section>
        <section>
          <b>道具</b>
          {s.props.map((c) => (
            <span key={c.id} className={`it${cls(hl, `props.${c.id}`)}`}>
              <b>{c.name}</b>
              {c.product && <i className="gy-srctag">商品</i>}
              {c.look && <span className="look">{c.look}</span>}
            </span>
          ))}
        </section>
      </div>
      <div className="gy-scenes">
        {s.scenes.length ? (
          s.scenes.map((x, i) => (
            <div className="gy-scene" key={x.id} id={`scene-${x.id}`}>
              <div className={`sh${cls(hl, `scenes.${x.id}.place`)}`}>
                <b>第 {i + 1} 场</b>
                <span>
                  {x.place || <em>还没写场景</em>}
                  {x.time ? ` · ${x.time}` : ''}
                </span>
                {x.mood && <i className={`gy-mood${cls(hl, `scenes.${x.id}.mood`)}`}>{x.mood}</i>}
              </div>
              <p className={cls(hl, `scenes.${x.id}.action`).trim()}>
                {x.action || <em className="miss">还没写动作</em>}
              </p>
              {x.lines.length > 0 && (
                <div className={`ln${cls(hl, `scenes.${x.id}.lines`)}`}>
                  {x.lines.map((l, j) => (
                    <span key={j} className="q">
                      <small>{l.who}</small>「
                      <AdText text={l.text} hits={adCheck(l.text, ctx)} />」
                    </span>
                  ))}
                </div>
              )}
              {x.product && (
                <span className={`pd${cls(hl, `scenes.${x.id}.product`)}`}>商品：{x.product}</span>
              )}
            </div>
          ))
        ) : (
          <em className="gy-muted">还没有分场</em>
        )}
      </div>
    </div>
  );
}

/** 剧本的编辑态 */
function ScriptForm({
  value: s,
  flow,
  ctx,
  onChange,
}: {
  value: StoryScript;
  flow: StoryFlow;
  ctx: AdContext;
  onChange: (s: StoryScript) => void;
}) {
  const set = (patch: Partial<StoryScript>) => onChange({ ...s, ...patch });
  const setScene = (i: number, patch: Partial<StoryScene>) =>
    set({ scenes: s.scenes.map((x, k) => (k === i ? { ...x, ...patch } : x)) });
  const who = [flow.options.narrator, ...s.characters.map((c) => c.name).filter(Boolean)];
  const move = (i: number, d: number) => {
    const next = [...s.scenes];
    const [x] = next.splice(i, 1);
    next.splice(i + d, 0, x);
    set({ scenes: next });
  };
  return (
    <div className="gy-sform">
      <div className="row2">
        <label>
          标题
          <input
            className="gy-input"
            maxLength={30}
            value={s.title}
            aria-label="剧本标题"
            onChange={(e) => set({ title: e.target.value })}
          />
        </label>
        <span className="gy-ocg">
          <span>时长</span>
          <span className="gy-seg" role="group" aria-label="剧本时长">
            {flow.options.durations.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={s.duration === d}
                onClick={() => set({ duration: d })}
              >
                {d} 秒
              </button>
            ))}
          </span>
        </span>
      </div>
      <label>
        一句话梗概
        <textarea
          className="gy-textarea"
          rows={2}
          maxLength={120}
          value={s.logline}
          aria-label="一句话梗概"
          onChange={(e) => set({ logline: e.target.value })}
        />
      </label>
      <label>
        风格
        <input
          className="gy-input"
          maxLength={40}
          list="story-styles"
          value={s.style ?? ''}
          aria-label="剧本风格"
          placeholder="选择或自定义"
          onChange={(e) => set({ style: e.target.value })}
        />
        <datalist id="story-styles">
          {(flow.options.styles ?? []).map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>
      </label>
      {(s.adapt || flow.setup.references.length > 0) && (
        <div className="row2 gy-sfadapt">
          <label>
            保留了参考视频的什么
            <textarea
              className="gy-textarea"
              rows={2}
              maxLength={200}
              aria-label="保留了参考视频的什么"
              value={s.adapt?.keep ?? ''}
              onChange={(e) =>
                set({
                  adapt: {
                    refs: s.adapt?.refs ?? [],
                    change: s.adapt?.change ?? '',
                    keep: e.target.value,
                  },
                })
              }
            />
          </label>
          <label>
            改了什么
            <textarea
              className="gy-textarea"
              rows={2}
              maxLength={200}
              aria-label="改了参考视频的什么"
              value={s.adapt?.change ?? ''}
              onChange={(e) =>
                set({
                  adapt: {
                    refs: s.adapt?.refs ?? [],
                    keep: s.adapt?.keep ?? '',
                    change: e.target.value,
                  },
                })
              }
            />
          </label>
        </div>
      )}
      <fieldset>
        <legend>人物</legend>
        {s.characters.map((c, i) => (
          <div className="gy-sfrow" key={c.id || i}>
            <input
              className="gy-input"
              maxLength={12}
              placeholder="名字"
              aria-label={`人物 ${i + 1} 名字`}
              value={c.name}
              onChange={(e) =>
                set({
                  characters: s.characters.map((x, k) =>
                    k === i ? { ...x, name: e.target.value } : x,
                  ),
                })
              }
            />
            <input
              className="gy-input"
              maxLength={40}
              placeholder="身份"
              aria-label={`人物 ${i + 1} 身份`}
              value={c.role}
              onChange={(e) =>
                set({
                  characters: s.characters.map((x, k) =>
                    k === i ? { ...x, role: e.target.value } : x,
                  ),
                })
              }
            />
            <input
              className="gy-input wide"
              maxLength={200}
              placeholder="固定外观：年龄、发型、衣着；动物写品种、毛色"
              aria-label={`人物 ${i + 1} 外观`}
              value={c.look}
              onChange={(e) =>
                set({
                  characters: s.characters.map((x, k) =>
                    k === i ? { ...x, look: e.target.value } : x,
                  ),
                })
              }
            />
            <button
              type="button"
              className="gy-icon-btn"
              aria-label={`删掉人物 ${i + 1}`}
              onClick={() => set({ characters: s.characters.filter((_, k) => k !== i) })}
            >
              <Trash2 size={13} />
            </button>
          </div>
        ))}
        {s.characters.length < 6 && (
          <button
            type="button"
            className="gy-addline"
            onClick={() =>
              set({ characters: [...s.characters, { id: '', name: '', role: '', look: '' }] })
            }
          >
            <Plus size={13} aria-hidden="true" />
            加人物
          </button>
        )}
      </fieldset>
      <fieldset>
        <legend>场景和道具</legend>
        {s.places.map((c, i) => (
          <div className="gy-sfrow" key={c.id || `p${i}`}>
            <input
              className="gy-input"
              maxLength={40}
              placeholder="场景"
              aria-label={`场景 ${i + 1}`}
              value={c.name}
              onChange={(e) =>
                set({
                  places: s.places.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)),
                })
              }
            />
            <input
              className="gy-input wide"
              maxLength={200}
              placeholder="样子、光线"
              aria-label={`场景 ${i + 1} 描述`}
              value={c.look}
              onChange={(e) =>
                set({
                  places: s.places.map((x, k) => (k === i ? { ...x, look: e.target.value } : x)),
                })
              }
            />
            <button
              type="button"
              className="gy-icon-btn"
              aria-label={`删掉场景 ${i + 1}`}
              onClick={() => set({ places: s.places.filter((_, k) => k !== i) })}
            >
              <Trash2 size={13} />
            </button>
          </div>
        ))}
        {s.props.map((c, i) =>
          c.product ? (
            <div className="gy-sfrow" key="product">
              <span className="gy-fine">
                商品道具：<b>{c.name}</b>（按商品库，不能改）
              </span>
            </div>
          ) : (
            <div className="gy-sfrow" key={c.id || `d${i}`}>
              <input
                className="gy-input"
                maxLength={30}
                placeholder="道具"
                aria-label={`道具 ${i}`}
                value={c.name}
                onChange={(e) =>
                  set({
                    props: s.props.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)),
                  })
                }
              />
              <input
                className="gy-input wide"
                maxLength={200}
                placeholder="样子"
                aria-label={`道具 ${i} 描述`}
                value={c.look}
                onChange={(e) =>
                  set({
                    props: s.props.map((x, k) => (k === i ? { ...x, look: e.target.value } : x)),
                  })
                }
              />
              <button
                type="button"
                className="gy-icon-btn"
                aria-label={`删掉道具 ${i}`}
                onClick={() => set({ props: s.props.filter((_, k) => k !== i) })}
              >
                <Trash2 size={13} />
              </button>
            </div>
          ),
        )}
        <span className="gy-row">
          {s.places.length < 6 && (
            <button
              type="button"
              className="gy-addline"
              onClick={() => set({ places: [...s.places, { id: '', name: '', look: '' }] })}
            >
              <Plus size={13} aria-hidden="true" />
              加场景
            </button>
          )}
          {s.props.length < 8 && (
            <button
              type="button"
              className="gy-addline"
              onClick={() =>
                set({ props: [...s.props, { id: '', name: '', look: '', product: false }] })
              }
            >
              <Plus size={13} aria-hidden="true" />
              加道具
            </button>
          )}
        </span>
      </fieldset>
      <fieldset>
        <legend>分场</legend>
        {s.scenes.map((x, i) => (
          <div className="gy-sfscene" key={x.id || `s${i}`}>
            <div className="sh">
              <b>第 {i + 1} 场</b>
              <span className="gy-row">
                <button
                  type="button"
                  className="gy-icon-btn"
                  aria-label={`第 ${i + 1} 场上移`}
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                >
                  <ArrowUp size={13} />
                </button>
                <button
                  type="button"
                  className="gy-icon-btn"
                  aria-label={`第 ${i + 1} 场下移`}
                  disabled={i === s.scenes.length - 1}
                  onClick={() => move(i, 1)}
                >
                  <ArrowDown size={13} />
                </button>
                <button
                  type="button"
                  className="gy-icon-btn"
                  aria-label={`删掉第 ${i + 1} 场`}
                  onClick={() => set({ scenes: s.scenes.filter((_, k) => k !== i) })}
                >
                  <Trash2 size={13} />
                </button>
              </span>
            </div>
            <div className="row3">
              <input
                className="gy-input"
                maxLength={40}
                placeholder="场景"
                aria-label={`第 ${i + 1} 场的场景`}
                value={x.place}
                onChange={(e) => setScene(i, { place: e.target.value })}
              />
              <input
                className="gy-input"
                maxLength={20}
                placeholder="时间"
                aria-label={`第 ${i + 1} 场的时间`}
                value={x.time}
                onChange={(e) => setScene(i, { time: e.target.value })}
              />
              <input
                className="gy-input"
                maxLength={20}
                placeholder="情绪"
                aria-label={`第 ${i + 1} 场的情绪`}
                value={x.mood}
                onChange={(e) => setScene(i, { mood: e.target.value })}
              />
            </div>
            <textarea
              className="gy-textarea"
              rows={2}
              maxLength={300}
              placeholder="动作：谁在做什么"
              aria-label={`第 ${i + 1} 场的动作`}
              value={x.action}
              onChange={(e) => setScene(i, { action: e.target.value })}
            />
            <input
              className="gy-input"
              maxLength={120}
              placeholder="商品在这一场怎么出现"
              aria-label={`第 ${i + 1} 场的商品出场`}
              value={x.product}
              onChange={(e) => setScene(i, { product: e.target.value })}
            />
            <LinesEdit
              lines={x.lines}
              who={who}
              max={4}
              ctx={ctx}
              label={`第 ${i + 1} 场`}
              onChange={(lines) => setScene(i, { lines })}
            />
          </div>
        ))}
        {s.scenes.length < 8 && (
          <button
            type="button"
            className="gy-addline"
            onClick={() =>
              set({
                scenes: [
                  ...s.scenes,
                  { id: '', place: '', time: '', action: '', lines: [], mood: '', product: '' },
                ],
              })
            }
          >
            <Plus size={13} aria-hidden="true" />
            加一场
          </button>
        )}
      </fieldset>
    </div>
  );
}

/** 台词编辑：说话的人（人物或旁白）+ 一句话，实时查违规说法 */
export function LinesEdit({
  lines,
  who,
  max,
  ctx,
  label,
  onChange,
}: {
  lines: StoryLine[];
  who: string[];
  max: number;
  ctx: AdContext;
  label: string;
  onChange: (l: StoryLine[]) => void;
}) {
  const set = (j: number, patch: Partial<StoryLine>) =>
    onChange(lines.map((x, k) => (k === j ? { ...x, ...patch } : x)));
  return (
    <div className="lines gy-slines">
      <span>台词</span>
      {lines.map((l, j) => {
        const hs = adCheck(l.text, ctx);
        const opts = who.includes(l.who) ? who : [l.who, ...who];
        return (
          <div className="ln" key={j}>
            <span className="gy-row">
              <GySelect
                className="gy-select"
                aria-label={`${label}第 ${j + 1} 句是谁说`}
                value={l.who}
                onChange={(e) => set(j, { who: e.target.value })}
              >
                {opts.map((w) => (
                  <option key={w}>{w}</option>
                ))}
              </GySelect>
              <input
                className="gy-input"
                maxLength={60}
                aria-label={`${label}第 ${j + 1} 句台词`}
                value={l.text}
                onChange={(e) => set(j, { text: e.target.value })}
              />
              <button
                type="button"
                className="gy-icon-btn"
                aria-label={`删掉${label}第 ${j + 1} 句`}
                onClick={() => onChange(lines.filter((_, k) => k !== j))}
              >
                <Trash2 size={13} />
              </button>
            </span>
            {l.text.trim() && hs.length > 0 && (
              <span className="gy-adlive bad" role="status">
                {hs.length} 处可能违规：
                {hs.map((h) => (
                  <span className="hit" key={h.at}>
                    <mark className={`gy-adw ${h.cat}`}>{h.word}</mark>
                    <small>{AD_CAT_LABEL[h.cat]}</small>
                  </span>
                ))}
              </span>
            )}
          </div>
        );
      })}
      {lines.length < max && (
        <button
          type="button"
          className="gy-addline"
          onClick={() => onChange([...lines, { who: who[0], text: '' }])}
        >
          <Plus size={13} aria-hidden="true" />
          加一句
        </button>
      )}
    </div>
  );
}
