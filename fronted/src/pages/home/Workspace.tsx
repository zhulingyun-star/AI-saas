import '../assetlib/assetlib.css';
import './home.css';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  FileText,
  Folder,
  Heart,
  Layers,
  Pencil,
  RotateCw,
  Search,
  Trash2,
} from 'lucide-react';
import { DAY_GROUPS, FOLDERS } from './data';
import { Select } from '../assetlib/parts';

/** 项目文件夹：标题 + 需求文档条，左侧按日期的任务目录，右侧筛选条和按日期分组的任务卡。 */
export default function Workspace() {
  const { id } = useParams();
  const folder = FOLDERS.find((f) => f.id === id) ?? FOLDERS[0];
  const [day, setDay] = useState('all');
  const [onlyFav, setOnlyFav] = useState(false);
  const [favs, setFavs] = useState(() =>
    DAY_GROUPS.flatMap((g) => g.items.filter((i) => i.fav).map((i) => i.id)),
  );
  const groups = DAY_GROUPS.filter((g) => day === 'all' || g.date === day).map((g) => ({
    ...g,
    items: g.items.filter((i) => !onlyFav || favs.includes(i.id)),
  }));
  const total = DAY_GROUPS.reduce((n, g) => n + g.items.length, 0);
  return (
    <div className="ws gy-new">
      <div className="ws-top">
        <Link to="/home" className="ws-back">
          <ChevronLeft size={14} aria-hidden="true" />
          返回
        </Link>
        <button type="button" className="al-refresh" aria-label="刷新">
          <RotateCw size={15} aria-hidden="true" />
        </button>
      </div>
      <div className="ws-title">
        <h1>
          <Folder size={22} aria-hidden="true" />
          {folder.name}
          <button type="button" className="ws-edit" aria-label="改名">
            <Pencil size={14} aria-hidden="true" />
          </button>
        </h1>
        <button type="button" className="al-btn">
          <Folder size={14} aria-hidden="true" />
          交付记录 3
        </button>
      </div>
      <div className="ws-doc">
        <FileText size={20} aria-hidden="true" />
        <div>
          <b>从需求文档开始</b>
          <small>按需求带入商品、品类和制作人</small>
        </div>
        <input
          className="al-input ws-doc-url"
          placeholder="粘贴需求表格或文档链接"
          aria-label="需求文档链接"
        />
        <button type="button" className="al-btn dark sq">
          读取文档
        </button>
      </div>
      <div className="ws-body">
        <aside className="ws-dir" aria-label="任务目录">
          <div className="ws-dir-h">
            <b>任务目录</b>
            <small>{total} 个任务</small>
          </div>
          <label className={`ws-dir-row top${day === 'all' ? ' on' : ''}`}>
            <input type="checkbox" aria-label="全选全部任务" />
            <button type="button" onClick={() => setDay('all')}>
              <Layers size={14} aria-hidden="true" />
              <span>
                <b>全部任务</b>
                <small>{total * 9} 张</small>
              </span>
            </button>
          </label>
          {DAY_GROUPS.map((g) => (
            <label key={g.date} className={`ws-dir-row${day === g.date ? ' on' : ''}`}>
              <ChevronRight size={12} aria-hidden="true" />
              <input type="checkbox" aria-label={`选择 ${g.date}`} />
              <button type="button" onClick={() => setDay(g.date)}>
                <span>
                  <b>{g.date}</b>
                  <small>
                    {g.items.length} 个任务 · {g.items.length * 9} 张图
                  </small>
                </span>
              </button>
            </label>
          ))}
        </aside>
        <section className="ws-main">
          <div className="ws-filters">
            <button type="button" className="al-btn ghost sq" disabled>
              标为已发客户
            </button>
            <button type="button" className="al-btn ghost sq" disabled>
              标为未发
            </button>
            <label className="al-search sq">
              <Search size={14} aria-hidden="true" />
              <input placeholder="搜索需求、商品" aria-label="搜索需求" />
            </label>
            <button
              type="button"
              className={`al-btn sq${onlyFav ? ' fav' : ''}`}
              aria-pressed={onlyFav}
              onClick={() => setOnlyFav(!onlyFav)}
            >
              <Heart size={14} aria-hidden="true" />
              满意
            </button>
            <Select
              label="品类"
              hideLabel
              value="全部品类"
              options={['全部品类', '服饰', '鞋靴', '美妆']}
            />
            <Select
              label="制作人"
              hideLabel
              value="所有制作人"
              options={['所有制作人', '林晓', '周一', '陈默']}
            />
            <Select
              label="日期"
              hideLabel
              value="全部日期"
              options={['全部日期', ...DAY_GROUPS.map((g) => g.date)]}
            />
            <Select
              label="状态"
              hideLabel
              value="全部状态"
              options={['全部状态', '出片中', '已完成', '有失败']}
            />
            <button
              type="button"
              className="al-link"
              onClick={() => {
                setDay('all');
                setOnlyFav(false);
              }}
            >
              重置
            </button>
          </div>
          {groups.map((g) => (
            <section key={g.date} className="ws-day" aria-label={g.date}>
              <div className="ws-day-h">
                <h2>
                  {g.date}
                  <small>
                    {g.items.length} 个需求 · {g.items.reduce((n, i) => n + i.subs, 0)} 个子任务
                  </small>
                </h2>
                <button type="button" className="ws-del">
                  <Trash2 size={13} aria-hidden="true" />
                  删除这一天
                </button>
              </div>
              <div className="ws-cards">
                {g.items.map((it) => {
                  const fav = favs.includes(it.id);
                  return (
                    <article key={it.id} className="ws-card">
                      <div className="ws-cover">
                        <img src={it.img} alt="" loading="lazy" />
                        <label className="al-card-check">
                          <input type="checkbox" aria-label={`选择 ${it.title}`} />
                        </label>
                        {it.shared && <span className="ws-shared">已发客户</span>}
                        <span className="ws-cat">{it.cat}</span>
                      </div>
                      <div className="ws-card-b">
                        <div className="ws-meta">
                          <span>{g.date}</span>
                          <span>客户：轻羽</span>
                        </div>
                        <div className="ws-name">
                          <b>{it.title}</b>
                          <button
                            type="button"
                            className={`ws-heart${fav ? ' on' : ''}`}
                            aria-label={fav ? '取消满意' : '标为满意'}
                            aria-pressed={fav}
                            onClick={() =>
                              setFavs((f) => (fav ? f.filter((x) => x !== it.id) : [...f, it.id]))
                            }
                          >
                            <Heart size={14} aria-hidden="true" />
                          </button>
                        </div>
                        <small className="ws-progress">
                          {it.subs} 个子任务 · {it.done}/{it.subs} 已出片
                          {it.fail > 0 && <em> · 失败 {it.fail} 次</em>}
                        </small>
                        <div className="ws-foot">
                          <span>
                            {it.maker} · {it.subs} 个子任务
                          </span>
                          <Link to={`/workbench/${it.id}`} className="ws-open">
                            打开项目
                            <ArrowRight size={13} aria-hidden="true" />
                          </Link>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </section>
      </div>
      <button
        type="button"
        className="al-top"
        aria-label="回到顶部"
        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      >
        <ArrowUp size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
