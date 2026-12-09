import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { I, type IconName } from '../../dz/Icon';
import { useLibrary } from '../products/data';
import { useProjectLibrary } from '../projects/data';
import { useReferenceLibrary } from '../references/data';

/**
 * 光影电商数据助手（设计稿首页 .composer）。
 * 不调用模型：在本客户真实的商品、项目、参考视频里找，或者按选的技能直接去对应页面。
 * 抖音 CLI 还没有接入，状态点显示灰色。
 */
const SKILLS: { key: string; icon: IconName; label: string; to: string; hint: string }[] = [
  {
    key: 'hot',
    icon: 'flame',
    label: '抖音热点',
    to: '/references',
    hint: '团队维护的热梗 TOP 10',
  },
  {
    key: 'guard',
    icon: 'target',
    label: '竞品卖点',
    to: '/knowledge',
    hint: '知识库和防串牌黑名单',
  },
  { key: 'break', icon: 'cut', label: '爆款拆解', to: '/references', hint: '参考视频的分镜拆解' },
  {
    key: 'roi',
    icon: 'chart',
    label: '投流诊断',
    to: '/library/data/materials',
    hint: '千川数据看板',
  },
];

interface Hit {
  kind: string;
  name: string;
  to: string;
}

/** 底部工具栏的下拉：点外面或按 Esc 收起 */
function Pop({
  label,
  icon,
  text,
  open,
  onOpen,
  children,
}: {
  label: string;
  icon: IconName;
  text: string;
  open: boolean;
  onOpen: (v: boolean) => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open, onOpen]);
  return (
    <div className="ctl-wrap" ref={ref}>
      <button
        type="button"
        className="ctl-pill"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => onOpen(!open)}
      >
        <I n={icon} size="sm" />
        <span>{text}</span>
        <I n="chev-d" size="xs" />
      </button>
      {open && (
        <div className="ctl-pop" role="menu" aria-label={label}>
          {children}
        </div>
      )}
    </div>
  );
}

export default function Assistant() {
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [skill, setSkill] = useState<string | null>(null);
  const [asked, setAsked] = useState('');
  const [open, setOpen] = useState<'' | 'agent' | 'spu' | 'skill' | 'at'>('');
  const { products } = useLibrary();
  const { projects } = useProjectLibrary();
  const { refs } = useReferenceLibrary();
  const area = useRef<HTMLTextAreaElement>(null);
  const opener = (k: typeof open) => (v: boolean) => setOpen(v ? k : '');

  const hits = useMemo<Hit[]>(() => {
    const words = asked
      .replace(/@\S+/g, ' ')
      .split(/[\s,，。？?、]+/)
      .map((w) => w.trim().toLowerCase())
      .filter((w) => w.length >= 1);
    const mentioned = [...asked.matchAll(/@(\S+)/g)].map((m) => m[1].toLowerCase());
    if (!words.length && !mentioned.length) return [];
    const match = (name: string) => {
      const n = name.toLowerCase().replace(/\s+/g, '');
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

  const current = SKILLS.find((x) => x.key === skill);
  const submit = () => {
    const t = text.trim();
    if (current) {
      const q = t.replace(/@\S+/g, '').trim();
      navigate(
        current.key === 'break' && q ? `${current.to}?q=${encodeURIComponent(q)}` : current.to,
      );
      return;
    }
    if (!t) return;
    setAsked(t);
  };
  const mention = (name: string) => {
    setText((cur) => {
      const base = cur.replace(/@$/, '').trimEnd();
      return `${base}${base ? ' ' : ''}@${name.replace(/\s+/g, '')} `;
    });
    setOpen('');
    area.current?.focus();
  };
  const productItems = products.length ? (
    products.slice(0, 12).map((p) => (
      <button
        key={p.key}
        type="button"
        role="menuitem"
        onClick={() => mention(p.group.productName)}
      >
        <I n="box" size="sm" />
        <span>{p.group.productName}</span>
      </button>
    ))
  ) : (
    <span className="ctl-empty">商品库还没有商品</span>
  );

  return (
    <>
      <form
        className="composer"
        aria-label="光影电商数据助手"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="composer-top">
          <Link className="ref-slot" to="/references" title="去参考视频库上传或挑选参考素材">
            <I n="plus" />
            <span>参考素材</span>
          </Link>
          <textarea
            ref={area}
            className="composer-input"
            aria-label="想找什么"
            value={text}
            placeholder="查近 7 天的商品、项目和参考视频，拆解竞品卖点，或输入 @ 引用商品"
            onChange={(e) => {
              setText(e.target.value);
              if (e.target.value.endsWith('@')) setOpen('at');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              }
            }}
          />
        </div>

        <div className="mention-row">
          <div className="ctl-wrap">
            <button
              type="button"
              className="mention-tag"
              aria-label="引用商品"
              aria-expanded={open === 'at'}
              onClick={() => setOpen(open === 'at' ? '' : 'at')}
            >
              <I n="at" size="xs" />
              <span>引用</span>
            </button>
            {open === 'at' && (
              <div className="ctl-pop" role="menu" aria-label="引用商品">
                {productItems}
              </div>
            )}
          </div>
          {current && (
            <span className="skill-on">
              <I n={current.icon} size="xs" />
              {current.label}
              <button type="button" aria-label="取消技能" onClick={() => setSkill(null)}>
                ×
              </button>
            </span>
          )}
        </div>

        <div className="composer-foot">
          <div className="foot-left">
            <Pop
              label="助手模式"
              icon="bot"
              text="数据 Agent"
              open={open === 'agent'}
              onOpen={opener('agent')}
            >
              <button
                type="button"
                role="menuitemradio"
                aria-checked="true"
                onClick={() => setOpen('')}
              >
                <I n="search" size="sm" />
                <span>
                  站内查找
                  <small>在商品、项目、参考视频里找，不调用模型</small>
                </span>
              </button>
            </Pop>
            <Pop
              label="SPU 商品"
              icon="box"
              text="SPU 商品"
              open={open === 'spu'}
              onOpen={opener('spu')}
            >
              {productItems}
            </Pop>
            <Pop
              label="技能"
              icon="skill"
              text={current ? current.label : '技能'}
              open={open === 'skill'}
              onOpen={opener('skill')}
            >
              {SKILLS.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  role="menuitemradio"
                  aria-checked={skill === s.key}
                  onClick={() => {
                    setSkill(skill === s.key ? null : s.key);
                    setOpen('');
                  }}
                >
                  <I n={s.icon} size="sm" />
                  <span>
                    {s.label}
                    <small>{s.hint}</small>
                  </span>
                </button>
              ))}
            </Pop>
          </div>
          <div className="foot-right">
            <span className="cli-status is-off" title="抖音 CLI 还没有接入">
              <i className="cli-dot" />
              <span>抖音 CLI</span>
            </span>
            <button
              type="submit"
              className="send-btn"
              aria-label={current ? '打开' : '查找'}
              disabled={!current && !text.trim()}
            >
              <I n="up" />
            </button>
          </div>
        </div>
      </form>

      {asked && !current && (
        <div className="ast-hits" aria-live="polite">
          {hits.length ? (
            <ul>
              {hits.map((h) => (
                <li key={h.kind + h.to}>
                  <button type="button" onClick={() => navigate(h.to)}>
                    <small>{h.kind}</small>
                    <span>{h.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p>没在商品、项目和参考视频里找到「{asked}」。可以换个关键词，或者选一个技能。</p>
          )}
        </div>
      )}

      <div className="quick-pills" aria-label="技能">
        {SKILLS.map((s) => (
          <Link key={s.key} className="q-pill" to={s.to} title={s.hint}>
            <I n={s.icon} size="sm" />
            <span>{s.label}</span>
          </Link>
        ))}
      </div>
    </>
  );
}
