import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUp, AtSign, BarChart3, Flame, Package, Search, ShieldAlert, Film } from 'lucide-react';
import { useLibrary } from '../products/data';
import { useProjectLibrary } from '../projects/data';
import { useReferenceLibrary } from '../references/data';

/**
 * 光影电商数据助手（设计稿首页主舞台的输入框）。
 * 不调用模型：在本客户真实的商品、项目、参考视频里找，或者按选的技能直接去对应页面。
 */
const SKILLS = [
  { key: 'hot', icon: Flame, label: '抖音热点', to: '/references', hint: '团队维护的热梗 TOP 10' },
  { key: 'guard', icon: ShieldAlert, label: '竞品卖点', to: '/knowledge', hint: '知识库和防串牌黑名单' },
  { key: 'break', icon: Film, label: '爆款拆解', to: '/references', hint: '参考视频的分镜拆解' },
  { key: 'roi', icon: BarChart3, label: '投流诊断', to: '/library/data/materials', hint: '千川数据看板' },
] as const;
type SkillKey = (typeof SKILLS)[number]['key'];

interface Hit {
  kind: string;
  name: string;
  to: string;
}

export default function Assistant() {
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [skill, setSkill] = useState<SkillKey | null>(null);
  const [asked, setAsked] = useState('');
  const [picking, setPicking] = useState(false);
  const { products } = useLibrary();
  const { projects } = useProjectLibrary();
  const { refs } = useReferenceLibrary();

  const hits = useMemo<Hit[]>(() => {
    const words = asked
      .replace(/@\S+/g, ' ')
      .split(/[\s,，。？?、]+/)
      .map((w) => w.trim().toLowerCase())
      .filter((w) => w.length >= 1);
    const mentioned = [...asked.matchAll(/@(\S+)/g)].map((m) => m[1].toLowerCase());
    if (!words.length && !mentioned.length) return [];
    const match = (name: string) => {
      const n = name.toLowerCase();
      return mentioned.some((m) => n === m) || words.some((w) => n.includes(w));
    };
    return [
      ...products
        .filter((p) => match(p.group.productName))
        .map((p) => ({ kind: '商品', name: p.group.productName, to: `/products/${p.anchorId}` })),
      ...projects
        .filter((p) => match(p.name))
        .map((p) => ({ kind: '项目', name: p.name, to: `/p/${p.id}` })),
      ...refs
        .filter((r) => match(r.name))
        .map((r) => ({ kind: '参考视频', name: r.name, to: `/references/${r.assetId}` })),
    ].slice(0, 8);
  }, [asked, products, projects, refs]);

  const submit = () => {
    const t = text.trim();
    const s = SKILLS.find((x) => x.key === skill);
    if (s) {
      const q = t.replace(/@\S+/g, '').trim();
      navigate(s.key === 'break' && q ? `${s.to}?q=${encodeURIComponent(q)}` : s.to);
      return;
    }
    if (!t) return;
    setAsked(t);
  };
  const mention = (name: string) => {
    setText((cur) => `${cur.trimEnd()}${cur.trim() ? ' ' : ''}@${name.replace(/\s+/g, '')} `);
    setPicking(false);
  };

  return (
    <section className="hm-ast" aria-label="光影电商数据助手">
      <h1 className="gy-home-title">光影电商数据助手</h1>
      <form
        className="hm-ast-box"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <textarea
          aria-label="想找什么"
          rows={2}
          value={text}
          placeholder="找商品、项目、参考视频，或选一个技能；输入 @ 引用商品"
          onChange={(e) => {
            setText(e.target.value);
            if (e.target.value.endsWith('@')) setPicking(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <div className="hm-ast-row">
          <div className="hm-ast-at">
            <button
              type="button"
              className="hm-ast-chip"
              aria-expanded={picking}
              onClick={() => setPicking((v) => !v)}
            >
              <AtSign size={13} aria-hidden="true" />
              引用商品
            </button>
            {picking && (
              <div className="hm-ast-pop" role="menu" aria-label="引用商品">
                {products.length ? (
                  products.slice(0, 12).map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setText((cur) => cur.replace(/@$/, ''));
                        mention(p.group.productName);
                      }}
                    >
                      <Package size={13} aria-hidden="true" />
                      {p.group.productName}
                    </button>
                  ))
                ) : (
                  <span className="gy-muted">商品库还没有商品</span>
                )}
              </div>
            )}
          </div>
          <span className="hm-ast-sep" aria-hidden="true" />
          <div className="hm-ast-skills" role="group" aria-label="技能">
            {SKILLS.map((s) => (
              <button
                key={s.key}
                type="button"
                className="hm-ast-chip"
                aria-pressed={skill === s.key}
                title={s.hint}
                onClick={() => setSkill(skill === s.key ? null : s.key)}
              >
                <s.icon size={13} aria-hidden="true" />
                {s.label}
              </button>
            ))}
          </div>
          <button
            type="submit"
            className="hm-ast-send"
            aria-label={skill ? '打开' : '查找'}
            disabled={!skill && !text.trim()}
          >
            {skill ? <ArrowUp size={16} /> : <Search size={16} />}
          </button>
        </div>
      </form>
      {asked && !skill && (
        <div className="hm-ast-hits" aria-live="polite">
          {hits.length ? (
            <ul>
              {hits.map((h) => (
                <li key={h.kind + h.to}>
                  <button type="button" onClick={() => navigate(h.to)}>
                    <small>{h.kind}</small>
                    {h.name}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="gy-muted">
              没在商品、项目和参考视频里找到「{asked}」。可以换个关键词，或者选上面的技能。
            </p>
          )}
        </div>
      )}
    </section>
  );
}
