import { useEffect, useState } from 'react';
import '../assetlib/assetlib.css';
import './home.css';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Plus, X } from 'lucide-react';
import { HOST, STAGES } from './data';

const FIELDS: [string, string[]][] = [
  ['文字模型', ['gemini-4-hydrogen', 'qwen3.8-flash']],
  ['图片模型', ['GPT Image 2', 'Nano Banana 2.1']],
  ['视频模型', ['seedance-2.5-m6', 'Seedance 2.0']],
  ['创作目的', ['商品介绍', '卖点种草', '活动促销', '品牌故事']],
  ['画面比例', ['9:16', '16:9', '1:1']],
  ['尺寸', ['1080 × 1920', '720 × 1280']],
  ['分辨率', ['1080p', '720p', '480p']],
];

/** 专家团：居中标题 + 带参数网格的大输入框 + 专家团选择；点专家团看各岗位分工。 */
export default function Experts() {
  const navigate = useNavigate();
  const [team, setTeam] = useState(false);
  const [vals, setVals] = useState(() => Object.fromEntries(FIELDS.map(([k, o]) => [k, o[0]])));
  const [secs, setSecs] = useState('30');
  return (
    <div className="gy-home gy-new">
      <h1 className="gy-home-title">交给专家团，一起把片子做好</h1>
      <form
        className="gy-composer"
        onSubmit={(e) => {
          e.preventDefault();
          navigate('/p/new?mode=oneclick');
        }}
      >
        <div className="gy-composer-body">
          <button type="button" className="gy-composer-ref" title="添加商品图或参考素材">
            <Plus size={16} aria-hidden="true" />
            <span>参考素材</span>
          </button>
          <textarea
            aria-label="描述创作需求"
            placeholder="说说这条视频要做什么、给谁看、想强调哪一点…"
            rows={3}
          />
        </div>
        <div className="ex-grid">
          {FIELDS.map(([k, opts]) => (
            <label key={k} className="ex-field">
              <span>{k}</span>
              <span className="gy-composer-select wide">
                <select value={vals[k]} onChange={(e) => setVals({ ...vals, [k]: e.target.value })}>
                  {opts.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              </span>
            </label>
          ))}
          <label className="ex-field">
            <span>视频时长</span>
            <span className="gy-composer-select wide ex-secs">
              <input
                inputMode="numeric"
                value={secs}
                onChange={(e) => setSecs(e.target.value.replace(/\D/g, ''))}
              />
              <em>秒</em>
            </span>
          </label>
        </div>
        <div className="gy-composer-bar">
          <button type="button" className="ex-team" onClick={() => setTeam(true)}>
            <span className="ex-av" aria-hidden="true">
              统
            </span>
            内容出片专家团
            <small>按需启用</small>
          </button>
          <button type="submit" className="ex-go">
            开始创作
            <ArrowRight size={15} aria-hidden="true" />
          </button>
        </div>
      </form>
      {team && <TeamDialog onClose={() => setTeam(false)} />}
    </div>
  );
}

function TeamDialog({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const total = STAGES.reduce((n, s) => n + s.roles.length, 0);
  return (
    <div className="al-overlay" onClick={onClose}>
      <div
        className="ex-dialog gy-new"
        role="dialog"
        aria-modal="true"
        aria-label="专家团分工"
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="al-close" aria-label="关闭" onClick={onClose}>
          <X size={16} aria-hidden="true" />
        </button>
        <h2>分工明确，一起交片</h2>
        <p className="ex-sub">1 位统筹 · {total} 个岗位 · 按任务启用</p>
        <div className="ex-host">
          <span className="ex-av lg" aria-hidden="true">
            {HOST.name}
          </span>
          <div>
            <b>{HOST.title}</b>
            <p>{HOST.desc}</p>
          </div>
        </div>
        <p className="ex-note">进入任务后，可按素材准备情况跳过岗位；没有旁白时跳过配音。</p>
        {STAGES.map((s) => (
          <section key={s.name} className="ex-stage">
            <h3>
              {s.name}
              <small>{s.roles.length} 个岗位</small>
            </h3>
            <div className="ex-roles">
              {s.roles.map(([ab, name, desc, out]) => (
                <article key={name} className="ex-role">
                  <span className="ex-av" aria-hidden="true">
                    {ab}
                  </span>
                  <div>
                    <b>{name}</b>
                    <p>{desc}</p>
                    <small>交付：{out}</small>
                  </div>
                </article>
              ))}
            </div>
          </section>
        ))}
        <p className="ex-note foot">
          台词问题找脚本撰写，镜头问题找分镜设计；下游提修改，上游负责改。
        </p>
      </div>
    </div>
  );
}
