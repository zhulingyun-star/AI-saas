import { useState } from 'react';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { post, resetCsrf } from '../../api';
import './login.css';

/** 登录页（光影云视觉规范：顶部三色极光 + 居中纯白圆角卡 + 黑底主按钮；账号体系为用户名，非邮箱）。 */
export default function Login({ onLogin }: { onLogin: () => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);

  /** 登录后回跳：只允许站内路径（单个 / 开头，且不是 // 或 /login），其余回首页 */
  const redirectTarget = () => {
    const raw = new URLSearchParams(window.location.search).get('redirect') ?? '';
    return /^\/(?!\/)(?!login\b)/.test(raw) ? raw : '';
  };
  const capsOf = (e: React.KeyboardEvent) => e.getModifierState?.('CapsLock') ?? false;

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
                // 登录后 session 已轮换：清掉旧 CSRF token 与上一个账号的客户空间缓存
                resetCsrf();
                try {
                  localStorage.removeItem('shangzhen-client');
                } catch {
                  /* 存储不可用时忽略 */
                }
                const target = redirectTarget();
                if (target) window.location.assign(target);
                else onLogin();
              } catch (err) {
                setError((err as Error).message);
                setBusy(false);
              }
            }}
          >
            <label className="lg-field">
              <span>账号</span>
              <input
                name="username"
                autoComplete="username"
                placeholder="请输入账号"
                maxLength={100}
                required
              />
            </label>
            <label className="lg-field">
              <span>密码</span>
              <span className="lg-pw">
                <input
                  name="password"
                  type={show ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="输入密码"
                  maxLength={200}
                  required
                  onKeyDown={(e) => setCaps(capsOf(e))}
                  onKeyUp={(e) => setCaps(capsOf(e))}
                  onBlur={() => setCaps(false)}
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
            {caps && (
              <p className="lg-caps" role="status">
                大写锁定（Caps Lock）已打开
              </p>
            )}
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
          <p className="lg-help">账号或密码有疑问？请联系团队管理员。</p>
        </section>
      </main>
      <footer className="lg-foot">光影云 · 商品测试与出片工作台</footer>
    </div>
  );
}
