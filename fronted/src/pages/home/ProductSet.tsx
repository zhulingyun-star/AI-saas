import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronLeft, Plus, RotateCw, Sparkles } from 'lucide-react';
import '../assetlib/assetlib.css';
import './home.css';

const PRODUCTS = [
  { name: '轻羽羽绒服', img: '/demo/fashion.jpg' },
  { name: '跑跳缓震跑鞋', img: '/demo/shoe.jpg' },
  { name: '露米修护面霜', img: '/demo/beauty.jpg' },
];
const STYLES = [
  { name: '干净棚拍', img: '/demo/shirt.jpg' },
  { name: '城市街拍', img: '/demo/fashion.jpg' },
  { name: '质感静物', img: '/demo/beauty.jpg' },
];
const SHOTS = [
  ['白底主图', '纯白背景，商品居中，平台主图用'],
  ['场景图', '放进使用场景，看得出给谁用'],
  ['细节图', '面料、做工、结构的特写'],
  ['模特图', '模特上身或手持'],
  ['卖点图', '一张图讲清一个卖点，带短文案'],
] as const;

/** 商品套图（Wellflow 该入口对本账号禁用；按入口说明「统一风格，成套呈现商品」和其他页面版式自行设计）。 */
export default function ProductSet() {
  const [product, setProduct] = useState(0);
  const [style, setStyle] = useState(0);
  const [shots, setShots] = useState<string[]>(['白底主图', '场景图', '细节图']);
  const [size, setSize] = useState('1:1');
  const [done, setDone] = useState(false);
  return (
    <div className="ps gy-new">
      <div className="ws-top">
        <Link to="/home" className="ws-back">
          <ChevronLeft size={14} aria-hidden="true" />
          返回
        </Link>
      </div>
      <h1 className="ps-title">商品套图</h1>
      <p className="wb-desc">统一一种风格，一次出一整套商品图。</p>
      <div className="ps-cols">
        <section className="wb-main">
          <section className="wb-card">
            <h3>1 · 选商品</h3>
            <div className="ps-picks">
              {PRODUCTS.map((p, i) => (
                <button
                  key={p.name}
                  type="button"
                  className={`wb-tile${product === i ? ' on' : ''}`}
                  aria-pressed={product === i}
                  onClick={() => setProduct(i)}
                >
                  <img src={p.img} alt="" />
                  <span className="wb-tick" aria-hidden="true">
                    {product === i && <Check size={11} />}
                  </span>
                  <span className="wb-tile-n">{p.name}</span>
                </button>
              ))}
              <Link to="/products/new" className="wb-tile add" aria-label="新建商品">
                <Plus size={18} aria-hidden="true" />
              </Link>
            </div>
          </section>
          <section className="wb-card">
            <h3>2 · 定风格</h3>
            <p className="wb-desc">整套图都按这个风格出；也可以上传一张自己的风格参考。</p>
            <div className="ps-picks">
              {STYLES.map((s, i) => (
                <button
                  key={s.name}
                  type="button"
                  className={`wb-tile${style === i ? ' on' : ''}`}
                  aria-pressed={style === i}
                  onClick={() => setStyle(i)}
                >
                  <img src={s.img} alt="" />
                  <span className="wb-tick" aria-hidden="true">
                    {style === i && <Check size={11} />}
                  </span>
                  <span className="wb-tile-n">{s.name}</span>
                </button>
              ))}
              <button type="button" className="wb-tile add" aria-label="上传风格参考">
                <Plus size={18} aria-hidden="true" />
              </button>
            </div>
          </section>
          <section className="wb-card">
            <h3>3 · 这一套要哪几张</h3>
            <div className="ps-shots">
              {SHOTS.map(([k, d]) => {
                const on = shots.includes(k);
                return (
                  <label key={k} className={`ps-shot${on ? ' on' : ''}`}>
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() => setShots((s) => (on ? s.filter((x) => x !== k) : [...s, k]))}
                    />
                    <span>
                      <b>{k}</b>
                      <small>{d}</small>
                    </span>
                  </label>
                );
              })}
            </div>
            <div className="wb-param" role="group" aria-label="尺寸">
              <span>尺寸</span>
              <div className="wb-opts">
                {['1:1', '3:4', '9:16'].map((o) => (
                  <button
                    key={o}
                    type="button"
                    className={o === size ? 'on' : ''}
                    aria-pressed={o === size}
                    onClick={() => setSize(o)}
                  >
                    {o}
                  </button>
                ))}
              </div>
            </div>
          </section>
          <div className="wb-go">
            <button
              type="button"
              className="al-btn dark wb-go-main"
              disabled={!shots.length}
              onClick={() => setDone(true)}
            >
              <Sparkles size={14} aria-hidden="true" />
              出这一套 · {shots.length} 张
            </button>
          </div>
        </section>
        <aside className="ps-preview" aria-label="套图预览">
          <div className="kb-title-row">
            <h3>套图预览</h3>
            {done && (
              <button type="button" className="al-link" onClick={() => setDone(false)}>
                <RotateCw size={12} aria-hidden="true" /> 重来
              </button>
            )}
          </div>
          <p className="wb-desc">
            {PRODUCTS[product].name} · {STYLES[style].name} · {size}
          </p>
          <div className="ps-grid">
            {shots.map((k) => (
              <figure key={k} className={`ps-cell${done ? ' done' : ''}`}>
                {done ? <img src={PRODUCTS[product].img} alt="" /> : <span>{k}</span>}
                <figcaption>{k}</figcaption>
              </figure>
            ))}
          </div>
          {done && <p className="wb-desc">示例效果。整套出完会同时进资产库。</p>}
        </aside>
      </div>
    </div>
  );
}
