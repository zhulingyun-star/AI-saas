import { useState } from 'react';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { post, resetCsrf } from '../../api';
import './login.css';

/** 登录页（光影云视觉规范：顶部三色极光 + 居中纯白圆角卡 + 黑底主按钮；账号体系为用户名，非邮箱）。
 *  注册为纯前端演示（不发请求）：手机号 + 验证码（假倒计时）+ 密码，提交后提示等管理员开通。 */
export default function Login({ onLogin }: { onLogin: () => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [prefill, setPrefill] = useState('');

  /** 登录后回跳：只允许本站路径——禁反斜杠，用 URL 解析校验同源，且不以 /login 开头；不合法一律回首页 */
  const redirectTarget = () => {
    const raw = new URLSearchParams(window.location.search).get('redirect') ?? '';
    if (!raw || raw.includes('\\')) return '';
    try {
      const url = new URL(raw, window.location.origin);
      if (url.origin !== window.location.origin) return '';
      if (url.pathname.startsWith('/login')) return '';
      return url.pathname + url.search + url.hash;
    } catch {
      return '';
    }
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
        {mode === 'login' ? (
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
                  defaultValue={prefill || undefined}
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
            <p className="lg-help">
              账号或密码有疑问？请联系团队管理员。
              <button type="button" className="lg-switch" onClick={() => setMode('register')}>
                没有账号？手机号注册 ›
              </button>
            </p>
          </section>
        ) : (
          <RegisterCard
            onBack={() => setMode('login')}
            onRegistered={(p) => {
              setPrefill(p);
              setMode('login');
            }}
          />
        )}
      </main>
      <footer className="lg-foot">光影云 · 商品测试与出片工作台</footer>
    </div>
  );
}

/** 注册卡（真实接口）：手机号 + 团队/姓名选填 + 密码，提交即开通独立空白空间 */
function RegisterCard({
  onBack,
  onRegistered,
}: {
  onBack: () => void;
  onRegistered: (phone: string) => void;
}) {
  const [phone, setPhone] = useState('');
  const [team, setTeam] = useState('');
  const [pwd, setPwd] = useState('');
  const [show, setShow] = useState(false);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const phoneOk = /^1[3-9]\d{9}$/.test(phone);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phoneOk) return setError('请输入正确的 11 位手机号');
    if (pwd.length < 12) return setError('密码至少 12 位');
    if (pwd.length > 72) return setError('密码最多 72 位');
    setError('');
    setBusy(true);
    try {
      await post('/auth/register', { phone, password: pwd, displayName: team.trim() || undefined });
      setDone(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="lg-card gy-new" aria-labelledby="rg-title">
      <div className="lg-eyebrow">GUANGYINGYUN STUDIO</div>
      <h1 id="rg-title">注册光影云账号</h1>
      <p className="lg-sub">手机号即账号，提交后立即开通专属空白工作空间。</p>
      {done ? (
        <div className="lg-done" role="status">
          <b>账号已开通 ✓</b>
          <p>你的专属空白工作空间已就绪，现在用刚才的手机号和密码登录。</p>
          <button
            type="button"
            className="lg-submit"
            onClick={() => {
              onRegistered(phone);
            }}
          >
            去登录
            <ArrowRight size={16} aria-hidden="true" />
          </button>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            void submit(e);
          }}
        >
          <label className="lg-field">
            <span>手机号</span>
            <input
              name="phone"
              inputMode="numeric"
              autoComplete="tel"
              placeholder="请输入 11 位手机号"
              maxLength={11}
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
              required
            />
          </label>
          <label className="lg-field">
            <span>团队 / 姓名（选填）</span>
            <input
              name="organization"
              autoComplete="organization"
              placeholder="将作为你的工作空间名称"
              maxLength={60}
              value={team}
              onChange={(e) => setTeam(e.target.value)}
            />
          </label>
          <label className="lg-field">
            <span>设置密码</span>
            <span className="lg-pw">
              <input
                name="new-password"
                type={show ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="至少 12 位"
                maxLength={72}
                value={pwd}
                onChange={(e) => setPwd(e.target.value)}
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
          {error && (
            <p className="lg-error" role="alert">
              {error}
            </p>
          )}
          <button className="lg-submit" disabled={busy}>
            {busy ? '开通中…' : '注册并开通'}
            <ArrowRight size={16} aria-hidden="true" />
          </button>
        </form>
      )}
      <p className="lg-help">
        已有账号？
        <button type="button" className="lg-switch" onClick={onBack}>
          返回登录 ›
        </button>
      </p>
    </section>
  );
}
