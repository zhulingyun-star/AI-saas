import { useEffect } from 'react';
import { ChevronLeft, ChevronRight, Crop, Download, Heart, Sparkles, X } from 'lucide-react';
import type { Material } from './data';
import { StatusPill } from './MaterialView';

/** 素材详情弹窗：左图右信息，左右箭头切换上一个 / 下一个，Esc 关闭。 */
export default function AssetDetail({
  list,
  index,
  onIndex,
  fav,
  onFav,
  onClose,
}: {
  list: Material[];
  index: number;
  onIndex: (i: number) => void;
  fav: boolean;
  onFav: () => void;
  onClose: () => void;
}) {
  const m = list[index];
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && index > 0) onIndex(index - 1);
      if (e.key === 'ArrowRight' && index < list.length - 1) onIndex(index + 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, list.length, onClose, onIndex]);
  return (
    <div className="al-overlay" onClick={onClose}>
      <div
        className="al-dialog gy-new"
        role="dialog"
        aria-modal="true"
        aria-label={m.name}
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="al-close" aria-label="关闭" onClick={onClose}>
          <X size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="al-arrow prev"
          aria-label="上一个"
          disabled={index === 0}
          onClick={() => onIndex(index - 1)}
        >
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="al-arrow next"
          aria-label="下一个"
          disabled={index >= list.length - 1}
          onClick={() => onIndex(index + 1)}
        >
          <ChevronRight size={18} aria-hidden="true" />
        </button>
        <div className="al-detail">
          <div className="al-detail-media">
            <div className="al-detail-canvas">
              <img src={m.img} alt={m.name} />
              <span className="al-detail-pos">
                {index + 1}/{list.length}
              </span>
            </div>
            <div className="al-detail-actions">
              <button type="button" className="al-btn">
                <Crop size={14} aria-hidden="true" />
                裁剪
              </button>
              <button type="button" className="al-btn">
                <Sparkles size={14} aria-hidden="true" />
                再出一版
              </button>
              <button type="button" className="al-btn dark">
                <Download size={14} aria-hidden="true" />
                下载素材
              </button>
              <button
                type="button"
                className={`al-btn${fav ? ' fav' : ''}`}
                aria-pressed={fav}
                onClick={onFav}
              >
                <Heart size={14} aria-hidden="true" />
                {fav ? '已收藏' : '收藏'}
              </button>
            </div>
          </div>
          <div className="al-detail-info">
            <h2>{m.name}</h2>
            <p className="al-detail-file">{m.file}</p>
            <div className="al-detail-tags">
              <span className="al-tag">项目产出</span>
              <a href="#al-src" className="al-jump">
                来源项目 ↓
              </a>
            </div>
            <section>
              <h3>文件与关联</h3>
              <dl className="al-filebox">
                <div>
                  <dt>格式</dt>
                  <dd>{m.kind === 'video' ? 'MP4' : 'JPG'}</dd>
                </div>
                <div>
                  <dt>尺寸</dt>
                  <dd>{m.kind === 'video' ? '720 × 1280' : '1024 × 1024'}</dd>
                </div>
                <div>
                  <dt>大小</dt>
                  <dd>{m.size}</dd>
                </div>
              </dl>
              <Row k="客户">轻羽·服饰内容组</Row>
              <Row k="关联商品">
                <span className="al-prod">
                  <span>
                    <small>系列</small>
                    {m.series}
                  </span>
                  <span>
                    <small>商品</small>
                    {m.product}
                  </span>
                </span>
                <button type="button" className="al-mini">
                  修改
                </button>
              </Row>
              <Row k="关联店铺">未关联</Row>
              <Row k="投放计划">{m.plans} 个</Row>
            </section>
            <section className="al-two">
              <h3>时间与状态</h3>
              <Row k="制作人">{m.maker}</Row>
              <Row k="入库时间">{m.date} 12:04</Row>
              <Row k="交付时间">{m.date}</Row>
              <Row k="入库类型">{m.entry}</Row>
              <Row k="素材状态">
                <StatusPill s={m.status} />
              </Row>
              <Row k="投放渠道">{m.plans ? '千川' : '未关联'}</Row>
            </section>
            <section>
              <h3>素材标签</h3>
              <Row k="系统标签">
                <span className="al-tag">{m.kind === 'video' ? '视频' : '图片'}</span>
              </Row>
              <Row k="个人标签">
                <span className="al-muted">未设置</span>
                <button type="button" className="al-mini">
                  修改
                </button>
              </Row>
            </section>
            <section id="al-src">
              <h3>来源项目</h3>
              <Row k="项目">{m.product} · 测试批次</Row>
              <Row k="版本">V{(index % 4) + 1}</Row>
              <Row k="出片要求">
                <span className="al-muted">没有记录出片时的要求</span>
              </Row>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="al-row">
      <span>{k}</span>
      <div>{children}</div>
    </div>
  );
}
