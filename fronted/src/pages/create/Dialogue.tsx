import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import {
  ArrowUp,
  Check,
  ChevronDown,
  ChevronLeft,
  Lock,
  Minus,
  Pencil,
  Plus,
  SlidersHorizontal,
} from 'lucide-react';
import {
  HOTS,
  LAYERS,
  PRESET_LABEL,
  QUESTIONS,
  SCRIPT,
  SHOTS,
  SPUS,
  type Preset,
  type Sku,
} from './data';
import './create.css';

interface Msg {
  who: 'ai' | 'me';
  text: string;
}
const PRESETS: Preset[] = ['simple', 'drama', 'pro'];
const OPEN: Record<Preset, string> = {
  simple: '请先回答以下问题，可点选选项或直接输入。',
  drama: '请先确定人物与剧情，随后将生成完整剧本。',
  pro: '创作按四个阶段推进：方向 → 剧本 → 分镜 → 出片，每个阶段确认后进入下一阶段。',
};

/**
 * 「对话 + 确认」创作页：左边对话，右边是随对话更新的方向卡、剧本和分镜草稿。
 * 每一层确认后锁定，再进下一层。简易、短剧、专业共用这一页，差别只在引导的问题和产出的结构。
 * 现在是界面预览，回答和产出都是示例数据，还没接后端。
 */
export default function Dialogue() {
  const [params, setParams] = useSearchParams();
  const { state } = useLocation() as { state: { q?: string; ratio?: string; res?: string } | null };
  const preset = (PRESETS.includes(params.get('preset') as Preset)
    ? params.get('preset')
    : 'simple') as Preset;
  const qs = QUESTIONS[preset];
  const [sku, setSku] = useState<Sku>(SPUS[0].skus[0]);
  const [picking, setPicking] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [qi, setQi] = useState(0);
  const [draft, setDraft] = useState<string[]>([]);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [layer, setLayer] = useState(0);
  const [script, setScript] = useState(SCRIPT[preset]);
  const [shots, setShots] = useState(preset === 'drama' ? 6 : 5);
  const [secs, setSecs] = useState(3);
  const [ratio, setRatio] = useState(state?.ratio === '16:9' ? '16:9' : '9:16');
  const [showParams, setShowParams] = useState(true);
  const [sent, setSent] = useState(false);
  const [text, setText] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const spu = SPUS.find((s) => s.skus.some((k) => k.id === sku.id))!;

  // 换预设：对话从头开始
  useEffect(() => {
    const first: Msg[] = [{ who: 'ai', text: OPEN[preset] }];
    if (state?.q) first.push({ who: 'me', text: state.q }, { who: 'ai', text: '已记录你的创作想法。' });
    first.push({ who: 'ai', text: QUESTIONS[preset][0].ask });
    setMsgs(first);
    setAnswers({});
    setQi(0);
    setDraft([]);
    setLayer(0);
    setSent(false);
    setScript(SCRIPT[preset]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [msgs]);

  const q = qi < qs.length ? qs[qi] : null;
  const optionsOf = (o: (typeof qs)[number]['options']) =>
    o === 'points' ? sku.points : o === 'hots' ? HOTS : o;
  const ready = qi >= qs.length;
  const say = (...m: Msg[]) => setMsgs((x) => [...x, ...m]);
  const answer = (vals: string[]) => {
    if (!q) return;
    setAnswers((a) => ({ ...a, [q.key]: vals }));
    setDraft([]);
    const next = qs[qi + 1];
    say(
      { who: 'me', text: vals.length ? vals.join('、') : '暂不选择' },
      {
        who: 'ai',
        text: next
          ? next.ask
          : '创意方向已生成，见右侧。确认无误后点击「确认方向」，如需调整请直接说明。',
      },
    );
    setQi(qi + 1);
  };
  const send = () => {
    const t = text.trim();
    if (!t) return;
    setText('');
    if (q && !q.multi) return answer([t]);
    say(
      { who: 'me', text: t },
      {
        who: 'ai',
        text: q
          ? `已记录。${q.ask}`
          : `已按要求调整右侧的「${LAYERS[Math.min(layer, 3)]}」。（示例）`,
      },
    );
  };
  const confirm = (i: number) => {
    setLayer(i + 1);
    say({
      who: 'ai',
      text:
        i === 0
          ? '方向已锁定，已据此生成剧本，可在右侧直接修改台词。'
          : i === 1
            ? '剧本已锁定，已生成分镜草稿，包含各镜画面与台词。'
            : '分镜已锁定，请核对出片设置，确认后开始出片。',
    });
  };
  const reopen = (i: number) => {
    setLayer(i);
    setSent(false);
    say({ who: 'ai', text: `回到「${LAYERS[i]}」。修改并重新确认后，后续阶段将重新生成。` });
  };
  const board = useMemo(() => SHOTS.slice(0, shots), [shots]);

  return (
    <div className="dg gy-new">
      <header className="dg-top">
        <Link to="/home" className="dg-back" aria-label="返回首页">
          <ChevronLeft size={16} aria-hidden="true" />
        </Link>
        <div className="dg-sku">
          <button
            type="button"
            className="dg-sku-btn"
            aria-expanded={picking}
            aria-haspopup="listbox"
            onClick={() => setPicking(!picking)}
          >
            <img src={sku.img} alt="" />
            <span>
              <b>{spu.name}</b>
              <small>
                {sku.name} · {sku.id}
              </small>
            </span>
            <ChevronDown size={14} aria-hidden="true" />
          </button>
          {picking && (
            <div className="dg-sku-pop" role="listbox" aria-label="选择商品规格">
              {SPUS.map((s) => (
                <div key={s.id} className="dg-spu">
                  <p>
                    {s.name}
                    <small>{s.skus.length} 个规格</small>
                  </p>
                  {s.skus.map((k) => (
                    <button
                      key={k.id}
                      type="button"
                      role="option"
                      aria-selected={k.id === sku.id}
                      className={k.id === sku.id ? 'on' : ''}
                      onClick={() => {
                        setSku(k);
                        setPicking(false);
                      }}
                    >
                      <img src={k.img} alt="" />
                      <span>
                        <b>{k.name}</b>
                        <small>
                          {k.id} · {k.points.length} 条卖点
                        </small>
                      </span>
                      {k.id === sku.id && <Check size={14} aria-hidden="true" />}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="dg-presets" role="radiogroup" aria-label="做法">
          {PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={p === preset}
              className={p === preset ? 'on' : ''}
              onClick={() => setParams({ preset: p }, { replace: true })}
            >
              {PRESET_LABEL[p]}
            </button>
          ))}
        </div>
        <ol className="dg-steps" aria-label="进度">
          {LAYERS.map((l, i) => (
            <li
              key={l}
              className={i < layer ? 'done' : i === layer ? 'cur' : ''}
              aria-current={i === layer ? 'step' : undefined}
            >
              <span>{i < layer ? <Check size={11} aria-hidden="true" /> : i + 1}</span>
              {l}
            </li>
          ))}
        </ol>
        <span className="dg-demo">界面预览 · 示例数据</span>
      </header>

      <section className="dg-chat" aria-label="对话">
        <div className="dg-msgs" aria-live="polite">
          {msgs.map((m, i) => (
            <p key={i} className={`dg-msg ${m.who}`}>
              {m.text}
            </p>
          ))}
          {q && (
            <div className="dg-opts" role="group" aria-label={q.label}>
              {optionsOf(q.options).map((o) => {
                const on = draft.includes(o);
                return (
                  <button
                    key={o}
                    type="button"
                    className={on ? 'on' : ''}
                    aria-pressed={q.multi ? on : undefined}
                    onClick={() =>
                      q.multi
                        ? setDraft((d) => (on ? d.filter((x) => x !== o) : [...d, o].slice(-2)))
                        : answer([o])
                    }
                  >
                    {o}
                  </button>
                );
              })}
              {q.multi && (
                <button
                  type="button"
                  className="go"
                  disabled={!draft.length && !q.optional}
                  onClick={() => answer(draft)}
                >
                  {draft.length ? '确认选择' : '跳过'}
                </button>
              )}
            </div>
          )}
          <div ref={end} />
        </div>
        <form
          className="dg-input"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <textarea
            ref={input}
            rows={2}
            aria-label="输入消息"
            placeholder={q ? '也可直接输入回答…' : '输入修改要求，例如「加强开头的冲击力」'}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
            }}
          />
          <button type="submit" aria-label="发送" disabled={!text.trim()}>
            <ArrowUp size={15} aria-hidden="true" />
          </button>
        </form>
      </section>

      <section className="dg-work" aria-label="方案">
        {preset === 'pro' && (
          <div className="dg-params">
            <button
              type="button"
              className="dg-params-t"
              aria-expanded={showParams}
              onClick={() => setShowParams(!showParams)}
            >
              <SlidersHorizontal size={14} aria-hidden="true" />
              专家参数
              <small>
                {shots} 镜 · 每镜 {secs} 秒 · {ratio}
              </small>
              <ChevronDown size={14} className={showParams ? 'up' : ''} aria-hidden="true" />
            </button>
            {showParams && (
              <div className="dg-params-b">
                <Stepper label="分镜数" value={shots} min={3} max={6} onChange={setShots} />
                <Stepper label="每镜时长（秒）" value={secs} min={2} max={5} onChange={setSecs} />
                <div className="dg-seg" role="radiogroup" aria-label="画幅">
                  <span>画幅</span>
                  {['9:16', '16:9'].map((r) => (
                    <button
                      key={r}
                      type="button"
                      role="radio"
                      aria-checked={r === ratio}
                      className={r === ratio ? 'on' : ''}
                      onClick={() => setRatio(r)}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <Layer
          n={0}
          layer={layer}
          title="方向"
          sub={ready ? '基于你的回答生成' : `待回答 ${qs.length - qi} 个问题`}
          canConfirm={ready}
          onConfirm={() => confirm(0)}
          onEdit={() => input.current?.focus()}
          onReopen={() => reopen(0)}
        >
          <dl className="dg-dir">
            {qs.map((x) => {
              const v = answers[x.key];
              return (
                <div key={x.key} className={v ? '' : 'wait'}>
                  <dt>{x.label}</dt>
                  <dd>{v ? v.join('、') || '不使用' : '待回答'}</dd>
                </div>
              );
            })}
          </dl>
        </Layer>

        {layer >= 1 && (
          <Layer
            n={1}
            layer={layer}
            title="剧本"
            sub={`${script.length} 句 · 可直接修改`}
            canConfirm
            onConfirm={() => confirm(1)}
            onEdit={() => input.current?.focus()}
            onReopen={() => reopen(1)}
          >
            <div className="dg-script">
              {script.map(([who, line], i) => (
                <label key={i}>
                  <span>{who}</span>
                  <input
                    value={line}
                    disabled={layer !== 1}
                    aria-label={`${who} 的台词`}
                    onChange={(e) =>
                      setScript((s) => s.map((r, j) => (j === i ? [r[0], e.target.value] : r)))
                    }
                  />
                </label>
              ))}
            </div>
          </Layer>
        )}

        {layer >= 2 && (
          <Layer
            n={2}
            layer={layer}
            title="分镜"
            sub={`${board.length} 镜 · 约 ${board.length * secs} 秒`}
            canConfirm
            onConfirm={() => confirm(2)}
            onEdit={() => input.current?.focus()}
            onReopen={() => reopen(2)}
          >
            <ol className="dg-board">
              {board.map((s, i) => (
                <li key={s.pic}>
                  <span className="no">{String(i + 1).padStart(2, '0')}</span>
                  <div>
                    <small>
                      {s.view} · {secs} 秒
                    </small>
                    <p>{s.pic}</p>
                    <em>「{s.line}」</em>
                  </div>
                </li>
              ))}
            </ol>
          </Layer>
        )}

        {layer >= 3 && (
          <article className="dg-card cur">
            <header>
              <h2>
                <span className="dg-no">4</span>出片
              </h2>
            </header>
            <dl className="dg-dir">
              <div>
                <dt>商品</dt>
                <dd>
                  {spu.name} · {sku.name}
                </dd>
              </div>
              <div>
                <dt>规格</dt>
                <dd>
                  {ratio} · {state?.res ?? '720p'} · {board.length} 镜 · 约 {board.length * secs} 秒
                </dd>
              </div>
            </dl>
            <p className="dg-fee">
              每次出片前均需确认费用。当前免确认额度为 0，可在「费用明细」中调整。
            </p>
            {sent ? (
              <p className="dg-sent">
                <Check size={14} aria-hidden="true" />
                已加入出片队列（示例）。成片生成后将进入
                <Link to="/asset-library">资产库</Link>，可导出后进行二次剪辑。
              </p>
            ) : (
              <div className="dg-actions">
                <button type="button" className="dg-primary" onClick={() => setSent(true)}>
                  确认并出片
                </button>
                <button type="button" className="dg-ghost" onClick={() => reopen(2)}>
                  返回修改分镜
                </button>
              </div>
            )}
          </article>
        )}
      </section>
    </div>
  );
}

/** 一层产出：当前层可确认 / 修改；已确认的锁住，可以点「重新编辑」重新打开；后面的层还没到就不显示 */
function Layer({
  n,
  layer,
  title,
  sub,
  canConfirm,
  onConfirm,
  onEdit,
  onReopen,
  children,
}: {
  n: number;
  layer: number;
  title: string;
  sub: string;
  canConfirm: boolean;
  onConfirm: () => void;
  onEdit: () => void;
  onReopen: () => void;
  children: React.ReactNode;
}) {
  const locked = n < layer;
  return (
    <article className={`dg-card${locked ? ' locked' : ' cur'}`}>
      <header>
        <h2>
          <span className="dg-no">{n + 1}</span>
          {title}
          <small>{locked ? '已确认' : sub}</small>
        </h2>
        {locked && (
          <button type="button" className="dg-ghost sm" onClick={onReopen}>
            <Lock size={12} aria-hidden="true" />
            重新编辑
          </button>
        )}
      </header>
      {children}
      {!locked && (
        <div className="dg-actions">
          <button type="button" className="dg-primary" disabled={!canConfirm} onClick={onConfirm}>
            <Check size={14} aria-hidden="true" />
            确认{title}
          </button>
          <button type="button" className="dg-ghost" onClick={onEdit}>
            <Pencil size={13} aria-hidden="true" />
            修改
          </button>
        </div>
      )}
    </article>
  );
}

function Stepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="dg-stepper" role="group" aria-label={label}>
      <span>{label}</span>
      <button
        type="button"
        aria-label={`${label}减一`}
        disabled={value <= min}
        onClick={() => onChange(value - 1)}
      >
        <Minus size={13} aria-hidden="true" />
      </button>
      <output>{value}</output>
      <button
        type="button"
        aria-label={`${label}加一`}
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
      >
        <Plus size={13} aria-hidden="true" />
      </button>
    </div>
  );
}
