import { Link } from 'react-router-dom';
import { ArrowRight, Clapperboard, Film, MessagesSquare, Sparkles } from 'lucide-react';
import './home.css';
import Assistant from './Assistant';

/** 四种创作方式：对应新建项目里的 mode 参数。专业先进「对话 + 确认」的界面预览。 */
const MODES = [
  {
    to: '/p/new?mode=oneclick',
    icon: Sparkles,
    title: '简易',
    desc: '基于商品卖点，快速生成创意方案与分镜',
    steps: ['选择商品', '确定卖点', '生成方案', '出片'],
  },
  {
    to: '/create?preset=pro',
    icon: MessagesSquare,
    tag: '界面预览',
    title: '专业',
    desc: '对话式共创，逐层确认方向、剧本与分镜',
    steps: ['创意方向', '剧本', '分镜', '出片'],
  },
  {
    to: '/p/new?mode=remake',
    icon: Film,
    title: '复刻',
    desc: '解析参考视频的结构与节奏，替换为自有商品',
    steps: ['选择商品', '参考视频', '分镜改编', '出片'],
  },
  {
    to: '/p/new?mode=story',
    icon: Clapperboard,
    title: '短剧',
    desc: '剧情化带货，从人物设定生成完整剧本与分镜',
    steps: ['选择商品', '剧情设定', '剧本确认', '出片'],
  },
] as const;

/** 首页：一句话 + 四种创作方式的入口。 */
export default function Home() {
  return (
    <div className="gy-home gy-new">
      <Assistant />
      <h2 className="hm-modes-t">选择创作方式</h2>
      <p className="hm-sub">从商品到成片，四种方式覆盖不同的创作场景</p>
      <nav className="hm-modes" aria-label="创作方式">
        {MODES.map((m) => {
          const body = (
            <>
              <span className="hm-ic">
                <m.icon size={20} aria-hidden="true" />
              </span>
              <strong>
                {m.title}
                {'tag' in m && <small>{m.tag}</small>}
              </strong>
              <span className="hm-desc">{m.desc}</span>
              <span className="hm-steps">
                {m.steps.map((s, i) => (
                  <span key={s}>
                    {i > 0 && <i aria-hidden="true">›</i>}
                    {s}
                  </span>
                ))}
              </span>
              <span className="hm-go" aria-hidden="true">
                <ArrowRight size={15} />
              </span>
            </>
          );
          return (
            <Link key={m.title} to={m.to} className="hm-mode">
              {body}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
