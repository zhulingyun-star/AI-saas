import { useState } from 'react';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { post } from '../../api';
import './login.css';

/** 登录页（布局参考 Wellflow 登录：浅底 + 顶部光晕 + 毛玻璃登录卡；右侧加三张版本卡示意）。 */
export default function Login({ onLogin }: { onLogin: () => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  return (
    <div className="gy lg">
      <header className="lg-top">
        <span className="gy-wordmark">
          <span className="gy-mark" aria-hidden="true" />
          <span>
            光影<em>云</em>
          </span>
        </span>
      </header>
      <main className="lg-main">
        <section className="lg-card gy-new" aria-labelledby="lg-title">
          <div className="lg-eyebrow">GUANGYINGYUN STUDIO</div>
          <h1 id="lg-title">登录光影云</h1>
          <p className="lg-sub">继续你的商品测试与出片。</p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setError('');
              setBusy(true);
              const fd = new FormData(e.currentTarget);
              try {
                await post('/auth/login', Object.fromEntries(fd));
                onLogin();
              } catch (err) {
                setError((err as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <label className="lg-field">
              <span>账号</span>
              <input name="username" autoComplete="username" placeholder="邮箱或用户名" required />
            </label>
            <label className="lg-field">
              <span>密码</span>
              <span className="lg-pw">
                <input
                  name="password"
                  type={show ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="输入密码"
                  required
                />
                <button
                  type="button"
                  aria-label={show ? '隐藏密码' : '显示密码'}
                  onClick={() => setShow(!show)}
                >
                  {show ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </span>
            </label>
            <div className="lg-row">
              <label className="lg-remember">
                <input type="checkbox" name="remember" defaultChecked />7 天内自动登录
              </label>
              <span className="lg-forgot">忘记密码请找管理员</span>
            </div>
            {error && (
              <p className="lg-error" role="alert">
                {error}
              </p>
            )}
            <button className="lg-submit" disabled={busy}>
              {busy ? '登录中…' : '登录'}
              {!busy && <ArrowRight size={16} aria-hidden="true" />}
            </button>
          </form>
          <p className="lg-help">账号由团队管理员开通。没有账号或登录不了，请找管理员。</p>
        </section>
        <aside className="lg-side" aria-hidden="true">
          <div className="lg-shot a">
            <img src="/demo/outfit.jpg" alt="" />
            <span className="lg-cap">
              <b>V1</b>已评差
            </span>
          </div>
          <div className="lg-shot b">
            <img src="/demo/fashion.jpg" alt="" />
            <span className="lg-badge ok">可投放</span>
            <span className="lg-cap">
              <b>V3</b>换了开头 3 秒
            </span>
          </div>
          <div className="lg-shot c">
            <img src="/demo/model-lin.jpg" alt="" />
            <span className="lg-badge run">出片中</span>
            <span className="lg-cap">
              <b>V4</b>排队中
            </span>
          </div>
        </aside>
      </main>
      <footer className="lg-foot">光影云 · 商品测试与出片工作台 · 示例图片不代表生成效果</footer>
    </div>
  );
}
