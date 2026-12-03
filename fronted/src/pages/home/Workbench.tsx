import '../assetlib/assetlib.css';
import './home.css';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AtSign, Check, Heart, ChevronLeft, Copy, Plus, Sparkles, Upload, X } from 'lucide-react';
import { REF_GROUPS, ROUNDS, SUBTASKS } from './data';

const RES = ['480p', '720p', '1080p'];
const RATIOS = ['9:16', '16:9', '3:4', '4:3', '1:1', '自动'];
const COUNTS = [1, 2, 3, 4, 8];
const PROMPT =
  '竖屏 9:16，冬日街头清晨，女生穿 @轻羽羽绒服 走出地铁口，镜头从背后跟拍到侧脸；第二镜特写拉链和帽檐毛领；第三镜在风里转身，羽绒服蓬松不塌。整体冷蓝调，品牌色只做点缀。';

/** 制作台（参考 Wellflow 生产工作区）：左子任务、中间 参考→需求→出片词→参数→生成、右侧出片轮次。 */
export default function Workbench() {
  const [sub, setSub] = useState(SUBTASKS[0].id);
  const [picks, setPicks] = useState(() =>
    Object.fromEntries(REF_GROUPS.map((g) => [g.key, [...g.picked]])),
  );
  const [res, setRes] = useState('720p');
  const [ratio, setRatio] = useState('9:16');
  const [count, setCount] = useState(2);
  const [prompt, setPrompt] = useState(PROMPT);
  const [optimized, setOptimized] = useState('');
  const toggle = (k: string, i: number) =>
    setPicks((p) => ({ ...p, [k]: p[k].includes(i) ? p[k].filter((x) => x !== i) : [...p[k], i] }));
  const cur = SUBTASKS.find((s) => s.id === sub)!;
  return (
    <div className="wb gy-new">
      <header className="wb-head">
        <Link to="/workspace/f1" className="ws-back">
          <ChevronLeft size={14} aria-hidden="true" />
          返回
        </Link>
        <div>
          <h1>{cur.name}</h1>
          <small>2026-12-02 · 轻羽羽绒服 · 林晓</small>
        </div>
        <span className="wb-queue">1 项出片中 · 0 项排队</span>
      </header>
      <div className="wb-cols">
        <aside className="wb-subs" aria-label="子任务">
          <div className="wb-subs-h">
            轻羽羽绒服 · 主图与卖点
            <small>{SUBTASKS.length} 个子任务</small>
          </div>
          {SUBTASKS.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`wb-sub${s.id === sub ? ' on' : ''}`}
              aria-current={s.id === sub}
              onClick={() => setSub(s.id)}
            >
              <img src={s.img} alt="" />
              <span>
                <b>{s.name}</b>
                <small>
                  {s.count} 张 ·{' '}
                  <em className={s.state === '失败' ? 'bad' : s.state === '出片中' ? 'run' : ''}>
                    {s.state}
                  </em>
                </small>
                <small>
                  <i className="wb-batch">第 {s.batch} 批</i> {s.time}
                </small>
              </span>
            </button>
          ))}
        </aside>

        <main className="wb-main">
          <h2>选好参考，把需求理清楚。</h2>
          <p className="wb-desc">
            每组资料互不影响。要调整时，可以上传搭配、补一张模特，或换参考图。
          </p>
          {REF_GROUPS.map((g) => (
            <section key={g.key} className="wb-card" aria-label={g.name}>
              <div className="wb-card-h">
                <div>
                  <h3>
                    {g.name}
                    <small>{g.imgs.length}</small>
                  </h3>
                  <p>{g.hint}</p>
                </div>
                <div className="kb-inline">
                  <button type="button" className="al-btn ghost sq">
                    <Upload size={14} aria-hidden="true" />
                    上传
                  </button>
                  {g.imgs.length > 0 && (
                    <button
                      type="button"
                      className="al-btn ghost sq"
                      onClick={() => setPicks((p) => ({ ...p, [g.key]: g.imgs.map((_, i) => i) }))}
                    >
                      全选
                    </button>
                  )}
                </div>
              </div>
              {g.imgs.length ? (
                <div className="wb-tiles">
                  {g.imgs.map((src, i) => {
                    const on = picks[g.key].includes(i);
                    return (
                      <button
                        key={src + i}
                        type="button"
                        className={`wb-tile${on ? ' on' : ''}`}
                        aria-pressed={on}
                        onClick={() => toggle(g.key, i)}
                      >
                        <img src={src} alt="" />
                        <span className="wb-tick" aria-hidden="true">
                          {on && <Check size={11} />}
                        </span>
                        <span className="wb-tile-n">
                          {src.split('/').pop()}
                          <small>商品库</small>
                        </span>
                      </button>
                    );
                  })}
                  <button type="button" className="wb-tile add" aria-label={`添加${g.name}`}>
                    <Plus size={18} aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <div className="wb-empty">
                  <Plus size={16} aria-hidden="true" />
                  还没有{g.name}，可以上传，也可以留空
                </div>
              )}
            </section>
          ))}

          <section className="wb-card">
            <h3>需求信息</h3>
            <dl className="wb-req">
              {[
                ['出片数量（需求总量）', '12 条'],
                ['画幅（需求）', '竖屏 9:16'],
                ['场景', '冬日街头、地铁口'],
                ['整体风格', '冷蓝调，干净，不要滤镜感'],
                ['商品卖点', '充绒量 180g · 防泼水 · 帽檐可拆'],
                ['提需人', '林晓'],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            <p className="wb-desc">以上是需求里的数量和画幅；这次出片以下面的设置为准。</p>
          </section>

          <section className="wb-card">
            <div className="wb-card-h">
              <div>
                <h3>这一条的出片词</h3>
                <p>保留原始需求；可以先让 AI 优化再出片。</p>
              </div>
              <span className="wb-desc">{count} 条计划 · 1 个版本</span>
            </div>
            <div className="wb-prompt">
              <div className="wb-prompt-h">
                <b>原始出片词 · 可编辑</b>
                <button
                  type="button"
                  className="al-link"
                  onClick={() => navigator.clipboard?.writeText(prompt)}
                >
                  <Copy size={13} aria-hidden="true" /> 复制
                </button>
              </div>
              <div className="wb-refs">
                {['轻羽羽绒服.jpg', 'model-lin.jpg', 'beauty.jpg'].map((r) => (
                  <span key={r} className="wb-ref">
                    <AtSign size={11} aria-hidden="true" />
                    {r}
                    <X size={11} aria-hidden="true" />
                  </span>
                ))}
                <button type="button" className="kb-mini">
                  @ 引用图片
                </button>
              </div>
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                rows={4}
                aria-label="原始出片词"
              />
              <p className="wb-hint">
                同一张图可以引用多次；@ 引用会带上原图，不用把图片内容逐字写出来。
              </p>
              <button
                type="button"
                className="al-btn dark"
                onClick={() =>
                  setOptimized(
                    `${prompt}\n\n（示例）AI 优化：补充镜头时长 3s/3s/4s，开头 1 秒先出商品全身。`,
                  )
                }
              >
                <Sparkles size={14} aria-hidden="true" />
                AI 优化出片词
              </button>
            </div>
            <div className="wb-prompt soft">
              <div className="wb-prompt-h">
                <b>优化后的出片词</b>
                <span className="al-tag">gemini-4-hydrogen</span>
              </div>
              {optimized ? (
                <p className="wb-opt">{optimized}</p>
              ) : (
                <p className="wb-desc">
                  点「AI 优化出片词」，结果会显示在这里。出片条数仍按下面的选择。
                </p>
              )}
              <div className="wb-hist">
                <b>优化记录</b>
                <span>{optimized ? '1 条' : '还没有优化记录。'}</span>
              </div>
            </div>
          </section>

          <section className="wb-card">
            <h3>命名与参数</h3>
            <div className="wb-name">
              <span className="al-tag">净版</span>
              <span>1202-轻羽羽绒服-服饰-林晓-净版-1</span>
            </div>
            <div className="wb-params">
              <div className="wb-param">
                <span>模型</span>
                <span className="al-tag">seedance-2.5-m6</span>
                <div className="kb-inline">
                  <button type="button" className="al-link">
                    保存选择
                  </button>
                  <button type="button" className="al-link">
                    用上次的选择
                  </button>
                </div>
              </div>
              <ParamRow label="分辨率" opts={RES} value={res} onChange={setRes} />
              <ParamRow label="画幅" opts={RATIOS} value={ratio} onChange={setRatio} />
              <ParamRow
                label="条数"
                opts={COUNTS.map((c) => `${c} 条`)}
                value={`${count} 条`}
                onChange={(v) => setCount(parseInt(v, 10))}
              />
            </div>
          </section>

          <div className="wb-go">
            <button type="button" className="al-btn dark wb-go-main">
              用原始出片词出片 · {count} 条
            </button>
            <button type="button" className="al-btn">
              失败的批量重出
            </button>
            <button type="button" className="al-btn">
              从素材库挑
            </button>
          </div>
          <section
            id={`round-${ROUNDS[0].n}`}
            className="wb-card wb-run"
            aria-label={`第 ${ROUNDS[0].n} 次出片`}
          >
            <div className="wb-card-h">
              <h3>
                第 {ROUNDS[0].n} 次出片
                <span className="al-status run">
                  <i aria-hidden="true" />
                  出片中 · 已等 1 分 12 秒
                </span>
              </h3>
              <button type="button" className="al-btn ghost sq">
                取消这次
              </button>
            </div>
            <div className="wb-stages">
              <span className="wb-stage done">
                <Check size={12} aria-hidden="true" /> 排队
              </span>
              <span className="wb-stage now">生成中（2 条里第 1 条）</span>
              <span className="wb-stage">转码</span>
            </div>
            <p className="wb-desc">不显示假的百分比；完成后这里会换成结果，右栏同步更新。</p>
          </section>
          <section className="wb-card wb-fail" aria-label="出片失败">
            <div className="wb-card-h">
              <h3>
                第 4 次出片
                <span className="al-status mute">
                  <i aria-hidden="true" />
                  部分失败 · 1 条没出来
                </span>
              </h3>
              <button type="button" className="al-btn dark sq">
                只重出失败的
              </button>
            </div>
            <p>失败原因：视频模型返回「参考图分辨率过低」。换一张更清楚的商品图再出。</p>
          </section>
          {ROUNDS.filter((r) => r.state !== '出片中')
            .slice(0, 3)
            .map((r) => (
              <section
                key={r.n}
                id={`round-${r.n}`}
                className="wb-card wb-result"
                aria-label={`第 ${r.n} 次出片`}
              >
                <div className="wb-card-h">
                  <h3>
                    第 {r.n} 次出片
                    <span className={`al-status ${r.state === '部分完成' ? 'wait' : 'ok'}`}>
                      <i aria-hidden="true" />
                      {r.state === '部分完成' ? '部分完成' : '已结束'} · 已出 {r.imgs.length}/
                      {r.imgs.length + (r.state === '部分完成' ? 1 : 0)}
                    </span>
                  </h3>
                  <div className="kb-inline">
                    <button
                      type="button"
                      className="al-btn ghost sq"
                      onClick={() => setPrompt(PROMPT)}
                    >
                      填回出片词
                    </button>
                    <button type="button" className="al-btn ghost sq">
                      全选
                    </button>
                  </div>
                </div>
                <div className="wb-used">
                  {r.imgs.slice(0, 3).map((s, i) => (
                    <img key={s + i} src={s} alt="" />
                  ))}
                  <span className="al-tag">seedance-2.5-m6</span>
                  <small>创建于 {r.time} · 林晓</small>
                </div>
                <div className="wb-outs">
                  {r.imgs.map((s, i) => (
                    <article key={s + i} className="wb-out">
                      <div className="wb-out-img">
                        <img src={s} alt="" />
                        <span className="wb-play" aria-hidden="true">
                          0:15
                        </span>
                        <label className="al-card-check">
                          <input type="checkbox" aria-label={`选择第 ${i + 1} 条`} />
                        </label>
                      </div>
                      <div className="wb-out-b">
                        <b>1202-轻羽羽绒服-净版-{i + 1}</b>
                        <button type="button" className="ws-heart" aria-label="标为满意">
                          <Heart size={13} aria-hidden="true" />
                        </button>
                      </div>
                      <small className="wb-out-m">
                        第 {i + 1} 条 · {r.time.split(' ')[0]}
                        <button type="button" className="al-link">
                          补全命名
                        </button>
                      </small>
                    </article>
                  ))}
                </div>
              </section>
            ))}
          <div className="wb-next">
            <button type="button" className="al-btn">
              下一个子任务
            </button>
          </div>
        </main>

        <aside className="wb-rounds" aria-label="出片轮次">
          <h3>出片轮次</h3>
          {ROUNDS.map((r) => (
            <button
              key={r.n}
              type="button"
              className="wb-round"
              onClick={() =>
                document
                  .getElementById(`round-${r.n}`)
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }
            >
              <b>第 {r.n} 次出片</b>
              <span className="wb-round-imgs">
                {r.imgs.map((s, i) => (
                  <img key={s + i} src={s} alt="" />
                ))}
              </span>
              <small
                className={r.state === '出片中' ? 'run' : r.state === '部分完成' ? 'warn' : ''}
              >
                {r.state} · {r.time}
              </small>
            </button>
          ))}
        </aside>
      </div>
    </div>
  );
}

function ParamRow({
  label,
  opts,
  value,
  onChange,
}: {
  label: string;
  opts: string[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="wb-param" role="group" aria-label={label}>
      <span>{label}</span>
      <div className="wb-opts">
        {opts.map((o) => (
          <button
            key={o}
            type="button"
            className={o === value ? 'on' : ''}
            aria-pressed={o === value}
            onClick={() => onChange(o)}
          >
            {o}
          </button>
        ))}
      </div>
    </div>
  );
}
