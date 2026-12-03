import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { RotateCw } from 'lucide-react';
import { LIB_TABS, type LibTab } from './data';
import MaterialView from './MaterialView';
import TaskView from './TaskView';
import GoodsTab from './GoodsTab';
import TemplatesTab from './TemplatesTab';
import RefLibTab from './RefLibTab';
import './assetlib.css';

const fmt = (n?: number) =>
  n == null ? '' : n >= 10000 ? `${(n / 10000).toFixed(1)}万` : String(n);

/**
 * 资产库：顶部一排胶囊页签切换八个库；「成片产出」再分素材视图 / 任务视图。
 * 布局参考 Wellflow 资产库，数据先用示例。
 */
export default function AssetLibrary() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('library') as LibTab) || 'production';
  const view = params.get('view') === 'tasks' ? 'tasks' : 'materials';
  const [spin, setSpin] = useState(0);
  const set = (k: string, v: string | null) => {
    const next = new URLSearchParams(params);
    if (v == null) next.delete(k);
    else next.set(k, v);
    if (k === 'library') next.delete('view');
    setParams(next, { replace: true });
  };
  const body = useMemo(() => {
    switch (tab) {
      case 'products':
        return <GoodsTab />;
      case 'templates':
        return <TemplatesTab />;
      case 'models':
      case 'outfits':
      case 'scenes':
        return <RefLibTab kind={tab} />;
      case 'uploads':
        return <MaterialView mode="uploads" />;
      case 'favorites':
        return <MaterialView mode="favorites" />;
      default:
        return view === 'tasks' ? <TaskView /> : <MaterialView mode="production" />;
    }
  }, [tab, view]);
  return (
    <div className="al gy-new" key={spin}>
      <div className="al-tabrow">
        <nav className="al-tabs" aria-label="资产库分类">
          {LIB_TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              aria-pressed={t.key === tab}
              className={t.key === tab ? 'on' : ''}
              onClick={() => set('library', t.key)}
            >
              {t.label}
              {t.count != null && <span className="al-tab-n">{fmt(t.count)}</span>}
            </button>
          ))}
        </nav>
        <button
          type="button"
          className="al-refresh"
          aria-label="刷新"
          title="刷新"
          onClick={() => setSpin((x) => x + 1)}
        >
          <RotateCw size={15} aria-hidden="true" />
        </button>
      </div>
      {tab === 'production' && (
        <nav className="al-views" aria-label="视图">
          {(
            [
              ['materials', '素材视图'],
              ['tasks', '任务视图'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              aria-pressed={view === k}
              className={view === k ? 'on' : ''}
              onClick={() => set('view', k === 'materials' ? null : k)}
            >
              {label}
            </button>
          ))}
        </nav>
      )}
      {body}
    </div>
  );
}
