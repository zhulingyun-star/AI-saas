import { useState } from 'react';
import { ArrowRight, Clapperboard } from 'lucide-react';
import { post } from '../../api';

export default function Login({ onLogin }: { onLogin: () => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <main className="f1-login">
      <div className="f1-login-brand"><span className="f1-brand-mark"><Clapperboard size={18} /></span><strong>光影云</strong></div>
      <section className="f1-login-card">
        <div className="f1-login-heading"><span>光影云工作台</span><h1>登录</h1><p>让商品视频创作更有条理</p></div>
        <form onSubmit={async (event) => {
          event.preventDefault();
          setError('');
          setBusy(true);
          try { await post('/auth/login', Object.fromEntries(new FormData(event.currentTarget))); onLogin(); }
          catch (failure) { setError((failure as Error).message); }
          finally { setBusy(false); }
        }}>
          <label>账号<input name="username" autoComplete="username" required placeholder="请输入账号" /></label>
          <label>密码<input name="password" type="password" autoComplete="current-password" required placeholder="请输入密码" /></label>
          {error && <p className="f1-form-error" role="alert">{error}</p>}
          <button type="submit" className="f1-primary" disabled={busy}>{busy ? '登录中' : '登录'}<ArrowRight size={16} /></button>
        </form>
        <p className="f1-login-help">账号或密码有疑问？请联系团队管理员</p>
      </section>
      <footer>光影云 · 电商视频创作工作台</footer>
    </main>
  );
}
