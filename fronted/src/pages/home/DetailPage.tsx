import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, ChevronLeft, Plus, Sparkles, Trash2 } from 'lucide-react';
import '../assetlib/assetlib.css';
import './home.css';

interface Section {
  id: number;
  kind: string;
  title: string;
  text: string;
  img: string;
}
const START: Section[] = [
  {
    id: 1,
    kind: '首屏',
    title: '轻到忘记穿着',
    text: '充绒量 180g，整件不到 700g。',
    img: '/demo/fashion.jpg',
  },
  {
    id: 2,
    kind: '卖点',
    title: '防泼水面料',
    text: '小雨、雪天直接出门，水珠一抖就掉。',
    img: '/demo/outfit.jpg',
  },
  {
    id: 3,
    kind: '细节',
    title: '帽檐可拆',
    text: '毛领和帽子都能拆，一件当两件穿。',
    img: '/demo/model-lin.jpg',
  },
  {
    id: 4,
    kind: '参数',
    title: '尺码与参数',
    text: 'S–XL · 面料 100% 锦纶 · 填充 90% 白鸭绒',
    img: '/demo/shirt.jpg',
  },
];
const KINDS = ['首屏', '卖点', '细节', '场景', '参数', '售后'];

/** AI 详情页（Wellflow 该入口对本账号禁用；按入口说明「从商品卖点到详情页」自行设计）：左侧分屏结构，右侧手机长图预览。 */
export default function DetailPage() {
  const [secs, setSecs] = useState(START);
  const [cur, setCur] = useState(1);
  const move = (i: number, d: number) =>
    setSecs((s) => {
      const n = [...s];
      [n[i], n[i + d]] = [n[i + d], n[i]];
      return n;
    });
  const edit = (id: number, k: 'title' | 'text', v: string) =>
    setSecs((s) => s.map((x) => (x.id === id ? { ...x, [k]: v } : x)));
  return (
    <div className="ps gy-new">
      <div className="ws-top">
        <Link to="/home" className="ws-back">
          <ChevronLeft size={14} aria-hidden="true" />
          返回
        </Link>
        <button type="button" className="al-btn dark">
          导出长图
        </button>
      </div>
      <h1 className="ps-title">AI 详情页</h1>
      <p className="wb-desc">
        从商品卖点出发，自动排好一屏一屏的详情页；每屏的文字可以直接改。示例数据。
      </p>
      <div className="dp-cols">
        <section className="wb-main">
          <section className="wb-card">
            <div className="wb-card-h">
              <div>
                <h3>商品与卖点</h3>
                <p>轻羽羽绒服 · 从商品库带入 3 条已核对的卖点</p>
              </div>
              <button type="button" className="al-btn">
                <Sparkles size={14} aria-hidden="true" />
                重新排版
              </button>
            </div>
          </section>
          {secs.map((s, i) => (
            <section
              key={s.id}
              className={`wb-card dp-sec${cur === s.id ? ' on' : ''}`}
              onFocus={() => setCur(s.id)}
              onClick={() => setCur(s.id)}
            >
              <div className="wb-card-h">
                <h3>
                  第 {i + 1} 屏<span className="al-tag">{s.kind}</span>
                </h3>
                <div className="kb-inline">
                  <button
                    type="button"
                    className="al-icon"
                    aria-label="上移"
                    disabled={i === 0}
                    onClick={() => move(i, -1)}
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    type="button"
                    className="al-icon"
                    aria-label="下移"
                    disabled={i === secs.length - 1}
                    onClick={() => move(i, 1)}
                  >
                    <ArrowDown size={13} />
                  </button>
                  <button
                    type="button"
                    className="al-icon danger"
                    aria-label="删掉这一屏"
                    onClick={() => setSecs((x) => x.filter((y) => y.id !== s.id))}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
              <input
                className="al-input full"
                aria-label="标题"
                value={s.title}
                onChange={(e) => edit(s.id, 'title', e.target.value)}
              />
              <textarea
                className="dp-text"
                aria-label="文案"
                value={s.text}
                rows={2}
                onChange={(e) => edit(s.id, 'text', e.target.value)}
              />
            </section>
          ))}
          <div className="dp-add">
            {KINDS.map((k) => (
              <button
                key={k}
                type="button"
                className="al-chip"
                onClick={() =>
                  setSecs((s) => [
                    ...s,
                    {
                      id: Date.now(),
                      kind: k,
                      title: `新的${k}`,
                      text: '写一句话说清这一屏',
                      img: '/demo/shoe.jpg',
                    },
                  ])
                }
              >
                <Plus size={12} aria-hidden="true" /> {k}
              </button>
            ))}
          </div>
        </section>
        <aside className="dp-phone" aria-label="详情页预览">
          <div className="dp-screen">
            {secs.map((s) => (
              <div key={s.id} className={`dp-block${cur === s.id ? ' on' : ''}`}>
                <img src={s.img} alt="" />
                <div>
                  <b>{s.title}</b>
                  <p>{s.text}</p>
                </div>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
