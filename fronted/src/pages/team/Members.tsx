import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { X } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { put, request } from '../../api';
import { useWorkspace } from '../../components/UI';
import { Btn, Card, Dialog, Field, Notice } from '../../gy/ui';
import {
  ROLES,
  roleOf,
  useMe,
  useTeam,
  useTeamEvents,
  useTeamRefresh,
  when,
  withinDays,
  type Member,
  type Role,
  type TeamData,
  type TeamOutput,
} from './data';
import TeamFrame from './TeamFrame';

/** /billing/overview 里本页用到的部分 */
interface UsageOverview {
  records: { kind: string; label: string; points: number; by: string; at: string }[];
}
/** 调用流水的类型：种子数据直接写中文类型，系统记录写英文代号 */
const USAGE_KIND: Record<string, string> = {
  ASSISTANT: '数据助手',
  KNOWLEDGE_QA: '知识问答',
  VIDEO: '视频生成',
  ANALYSIS: '商品分析',
};
import { I } from '../../dz/Icon';
import { Avatar, ClientPicker, RolePicker, StatusDot } from './parts';

/** 团队管理 · 成员与权限：成员列表，点一行在右边改角色和负责的客户、停用、重设密码（只有管理员能改，后端也会拦）。 */
export default function Members() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const team = useTeam();
  const me = useMe();
  const canManage = !!team.data?.canManage;
  const events = useTeamEvents(canManage);
  const [query, setQuery] = useState('');
  const [role, setRole] = useState<Role | ''>('');
  const [ownPw, setOwnPw] = useState(false);
  const open = params.get('m');
  const setOpen = (u: string | null) => {
    const next = new URLSearchParams(params);
    if (u) next.set('m', u);
    else next.delete('m');
    setParams(next, { replace: true });
  };
  const data = team.data;
  const members = data?.members ?? [];
  const q = query.trim().toLowerCase();
  const rows = members.filter(
    (m) =>
      (!role || m.role === role) &&
      (!q || `${m.displayName} ${m.username}`.toLowerCase().includes(q)),
  );
  const count = (s: Member['status']) => members.filter((m) => m.status === s).length;
  const active = members.filter((m) => m.status !== 'DISABLED');
  const clientsWithoutLead = (data?.clients ?? []).filter(
    (c) => !active.some((m) => m.role === 'LEAD' && m.clients.some((x) => x.id === c.id)),
  );
  const selected = members.find((m) => m.username === open);

  const STATUS_TEXT = { ACTIVE: '正常', PENDING: '待首次登录', DISABLED: '已停用' } as const;
  const STATUS_CLS = { ACTIVE: 'is-ok', PENDING: 'is-warn', DISABLED: 'is-off' } as const;
  return (
    <TeamFrame>
      <div className="page-head">
        <div className="page-title">
          <h1>成员与权限</h1>
          {data && (
            <span className="cnt num" aria-hidden="true">
              {members.length}
            </span>
          )}
        </div>
        <div className="tm-actions">
          {me.data?.status && (
            <button type="button" className="btn-outline" onClick={() => setOwnPw(true)}>
              <I n="shield" size="sm" />
              <span>改我的密码</span>
            </button>
          )}
          {canManage && (
            <button type="button" className="btn-dark" onClick={() => navigate('/team/new')}>
              <I n="plus" size="sm" />
              <span>新增成员</span>
            </button>
          )}
        </div>
      </div>
      {team.error ? (
        <p className="tm-note is-bad" role="alert">
          成员列表加载失败：{(team.error as Error).message}
        </p>
      ) : !data ? (
        <p className="tm-note">正在读取成员…</p>
      ) : (
        <>
          {!canManage && (
            <p className="tm-note">
              你是{roleOf(me.data?.role).label}
              ，可以看团队成员；开通成员、改角色和负责的客户要找管理员。
            </p>
          )}
          <section className="kpi-grid">
            <div className="kpi-card">
              <span className="kpi-label">成员总数</span>
              <span className="kpi-value num">{members.length}</span>
              <span className="kpi-meta">
                正常 {count('ACTIVE')} · 待首次登录 {count('PENDING')} · 停用 {count('DISABLED')}
              </span>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">客户空间</span>
              <span className="kpi-value num">{data.clients.length}</span>
              <span className="kpi-meta">
                {!data.clients.length
                  ? '还没有客户'
                  : clientsWithoutLead.length
                    ? `${clientsWithoutLead.length} 个还没有项目负责人`
                    : '都有项目负责人'}
              </span>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">本周活跃成员</span>
              <span className="kpi-value num">
                {active.filter((m) => withinDays(m.lastLoginAt, 7)).length}
              </span>
              <span className="kpi-meta">最近 7 天登录过 · 在用账号 {active.length} 个</span>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">管理员</span>
              <span className="kpi-value num">
                {active.filter((m) => m.role === 'ADMIN').length}
              </span>
              <span className="kpi-meta">能开通成员、改角色和新建客户</span>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">本周积分消耗</span>
              <span className="kpi-value num">
                {(data.output?.pointsWeek ?? 0).toLocaleString('en-US')}
              </span>
              <span className="kpi-meta">最近 7 天调用流水合计</span>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">本周成片</span>
              <span className="kpi-value num">{data.output?.week ?? 0}</span>
              <span className="kpi-meta">累计 {data.output?.total ?? 0} 条</span>
            </div>
          </section>
          <div className="filter-row">
            <nav className="role-pills" role="group" aria-label="角色筛选">
              <button
                type="button"
                className={`role-pill${!role ? ' is-active' : ''}`}
                aria-pressed={!role}
                onClick={() => setRole('')}
              >
                全部 <em className="num">{members.length}</em>
              </button>
              {ROLES.map((r) => (
                <button
                  key={r.key}
                  type="button"
                  className={`role-pill${role === r.key ? ' is-active' : ''}`}
                  aria-pressed={role === r.key}
                  onClick={() => setRole(role === r.key ? '' : r.key)}
                >
                  {r.label}{' '}
                  <em className="num">{members.filter((m) => m.role === r.key).length}</em>
                </button>
              ))}
            </nav>
            <label className="search-box">
              <I n="search" size="sm" />
              <input
                aria-label="搜索成员"
                placeholder="搜索姓名或登录账号"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
          </div>
          <section className="table-card">
            <table className="member-table">
              <thead>
                <tr>
                  <th>成员</th>
                  <th>账号</th>
                  <th>角色</th>
                  <th>负责客户空间</th>
                  <th className="num">本周成片</th>
                  <th className="num">本周积分消耗</th>
                  <th className="num">累计成片</th>
                  <th>状态</th>
                  <th>最近登录</th>
                  <th aria-label="操作" />
                </tr>
              </thead>
              <tbody>
                {rows.map((m) => (
                  <tr
                    key={m.username}
                    tabIndex={0}
                    aria-label={`查看成员 ${m.displayName}`}
                    className={m.username === open ? 'is-on' : undefined}
                    onClick={() => setOpen(m.username)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') setOpen(m.username);
                    }}
                  >
                    <td>
                      <div className="member-cell">
                        <span className="m-avatar">{m.displayName.slice(0, 1)}</span>
                        <b>{m.displayName}</b>
                        {m.you && <span className="m-you">你</span>}
                      </div>
                    </td>
                    <td>
                      <span className="acct">{m.username}</span>
                    </td>
                    <td>
                      <span className={`role-tag${m.role === 'ADMIN' ? ' is-admin' : ''}`}>
                        {roleOf(m.role).label}
                      </span>
                      {m.owner && <small className="m-owner">团队主账号</small>}
                    </td>
                    <td className="m-clients">
                      {m.allClients
                        ? '全部客户空间'
                        : m.clients.length
                          ? m.clients.map((c) => c.name).join('、')
                          : '还没分客户'}
                    </td>
                    <td className="num">
                      <b className="cell-strong">{m.outputWeek ?? 0}</b>
                    </td>
                    <td className="num">{m.pointsWeek ?? 0}</td>
                    <td className="num">{m.outputTotal ?? 0}</td>
                    <td>
                      <span className={`st ${STATUS_CLS[m.status]}`}>
                        <i />
                        {STATUS_TEXT[m.status]}
                      </span>
                    </td>
                    <td>
                      <span className="acct">{when(m.lastLoginAt, '—')}</span>
                    </td>
                    <td className="m-more">
                      <button
                        type="button"
                        aria-label={`${canManage ? '编辑' : '查看'} ${m.displayName}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpen(m.username);
                        }}
                      >
                        <I n="edit" size="sm" />
                      </button>
                    </td>
                  </tr>
                ))}
                {!rows.length && (
                  <tr>
                    <td colSpan={9} className="m-empty">
                      没有找到匹配的成员
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>
          {members.length <= 1 && (
            <p className="tm-note">
              团队暂无其他成员。
              {canManage
                ? '点「新增成员」给同事开通账号，选好角色和负责的客户，对方用你告诉他的初始密码登录。'
                : '等管理员开通同事的账号后，会显示在这里。'}
            </p>
          )}
          <div className="gy-new tm-extra">
            {data.output && (
              <TeamOutputPanel
                output={data.output}
                names={Object.fromEntries(members.map((m) => [m.username, m.displayName || m.username]))}
              />
            )}
            {canManage && !!events.data?.length && (
              <Card className="gy-tm-events">
                <h3>最近的成员变更</h3>
                <ul>
                  {events.data.slice(0, 8).map((e, i) => (
                    <li key={i}>
                      <span className="gy-muted">{when(e.createdAt)}</span>
                      <span>
                        <b>{e.actor}</b> {e.action} <b>{e.target}</b>
                      </span>
                      <small className="gy-muted">{e.detail}</small>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </div>
        </>
      )}
      {selected && data && (
        <MemberDrawer
          key={`${selected.username}:${selected.revision}`}
          m={selected}
          data={data}
          onClose={() => setOpen(null)}
        />
      )}
      {ownPw && <OwnPassword onClose={() => setOwnPw(false)} />}
    </TeamFrame>
  );
}

/** 右侧抽屉：保存 / 取消放在抽屉顶部的操作条；停用和重设密码在下面「账号」一栏，各自再确认一次。 */
function MemberDrawer({ m, data, onClose }: { m: Member; data: TeamData; onClose: () => void }) {
  const { notify } = useWorkspace();
  const refresh = useTeamRefresh();
  const can = data.canManage;
  const [name, setName] = useState(m.displayName);
  const [role, setRole] = useState<Role>(m.role);
  const [clients, setClients] = useState(m.clients.map((c) => c.id));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [confirm, setConfirm] = useState<'status' | 'password' | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirm) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirm, onClose]);
  const roleLocked = m.owner
    ? '团队主账号一直是管理员'
    : m.you
      ? '不能改自己的角色，请让另一位管理员来改'
      : '';
  const dirty =
    name.trim() !== m.displayName ||
    role !== m.role ||
    (role !== 'ADMIN' && clients.join() !== m.clients.map((c) => c.id).join());
  const save = async () => {
    setBusy(true);
    setErr('');
    try {
      await put(`/team/members/${encodeURIComponent(m.username)}`, {
        displayName: name.trim(),
        role,
        clientIds: role === 'ADMIN' ? [] : clients,
        revision: m.revision,
      });
      await refresh();
      notify(`已保存 ${name.trim()} 的设置`);
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="gy-new">
      <div className="gy-drawer-bg" onMouseDown={onClose} />
      <aside
        className="gy-drawer gy-tm-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={`${can ? '编辑' : '查看'}成员 ${m.displayName}`}
      >
        <div className="gy-tm-dh">
          <Avatar name={m.displayName} role={m.role} size="lg" />
          <span>
            <b>{m.displayName}</b>
            <small>登录账号 {m.username}</small>
            <small>
              最近登录 {when(m.lastLoginAt, '还没登录过')} · <StatusDot status={m.status} />
            </small>
          </span>
          <button type="button" className="gy-icon-btn" aria-label="关闭" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        {can && (
          <div className="gy-tm-dbar" role="toolbar" aria-label="保存成员设置">
            <span className="gy-muted">{dirty ? '有改动还没保存' : '改完点保存'}</span>
            <Btn variant="ghost" onClick={onClose}>
              取消
            </Btn>
            <Btn variant="primary" busy={busy} disabled={!dirty || !name.trim()} onClick={save}>
              保存
            </Btn>
          </div>
        )}
        <div className="gy-drawer-body gy-tm-db">
          {err && <Notice tone="error">{err}</Notice>}
          {!can && <Notice tone="info">只有管理员能改成员设置，这里只能看。</Notice>}
          {can && (
            <Field label="姓名" htmlFor="tm-name">
              <input
                id="tm-name"
                className="gy-input"
                value={name}
                maxLength={60}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
          )}
          <div>
            <span className="gy-label">角色</span>
            <RolePicker
              value={role}
              onChange={setRole}
              disabled={!can || !!roleLocked}
              lockedNote={can ? roleLocked : ''}
            />
          </div>
          <div>
            <span className="gy-label">负责的客户</span>
            {role === 'ADMIN' ? (
              <span className="gy-muted">
                管理员能进团队的全部客户（{data.clients.length} 个），不用单独分配。
              </span>
            ) : (
              <ClientPicker
                all={data.clients}
                value={clients}
                onChange={setClients}
                disabled={!can}
              />
            )}
          </div>
          {can && !m.you && !m.owner && (
            <div className="gy-tm-acct">
              <span className="gy-label">账号</span>
              <div className="gy-row">
                <Btn size="xs" onClick={() => setConfirm('password')}>
                  重设密码
                </Btn>
                <Btn
                  size="xs"
                  variant="ghost"
                  danger={m.status !== 'DISABLED'}
                  onClick={() => setConfirm('status')}
                >
                  {m.status === 'DISABLED' ? '重新启用' : '停用账号'}
                </Btn>
              </div>
              <small className="gy-muted">
                停用后这个账号登录不了，也进不了任何客户；做过的项目和记录都保留。
              </small>
            </div>
          )}
        </div>
      </aside>
      {confirm === 'status' && <StatusConfirm m={m} onClose={() => setConfirm(null)} />}
      {confirm === 'password' && <ResetPassword m={m} onClose={() => setConfirm(null)} />}
    </div>
  );
}

function StatusConfirm({ m, onClose }: { m: Member; onClose: () => void }) {
  const { notify } = useWorkspace();
  const refresh = useTeamRefresh();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const enable = m.status === 'DISABLED';
  const go = async () => {
    setBusy(true);
    setErr('');
    try {
      await put(`/team/members/${encodeURIComponent(m.username)}/status`, {
        enabled: enable,
        revision: m.revision,
      });
      await refresh();
      notify(enable ? `已重新启用 ${m.displayName}` : `已停用 ${m.displayName}`);
      onClose();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Dialog
      title={enable ? `重新启用 ${m.displayName}` : `停用 ${m.displayName}`}
      onClose={onClose}
      footer={
        <>
          <Btn variant="ghost" onClick={onClose}>
            取消
          </Btn>
          <Btn variant="primary" danger={!enable} busy={busy} onClick={go}>
            {enable ? '重新启用' : '停用'}
          </Btn>
        </>
      }
    >
      {err && <Notice tone="error">{err}</Notice>}
      <p>
        {enable
          ? '启用后可以用原来的密码登录，负责的客户和角色不变。'
          : '停用后马上登录不了，已经打开的页面也读不到客户数据。项目、成片和记录都保留，可以随时重新启用。'}
      </p>
    </Dialog>
  );
}

function ResetPassword({ m, onClose }: { m: Member; onClose: () => void }) {
  const { notify } = useWorkspace();
  const refresh = useTeamRefresh();
  const [pw, setPw] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const bad = pw.length < 12 ? '至少 12 位' : pw !== again ? '两次输入的不一样' : '';
  const go = async () => {
    setBusy(true);
    setErr('');
    try {
      await put(`/team/members/${encodeURIComponent(m.username)}/password`, {
        password: pw,
        revision: m.revision,
      });
      await refresh();
      notify(`已重设 ${m.displayName} 的密码`);
      onClose();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Dialog
      title={`重设 ${m.displayName} 的密码`}
      onClose={onClose}
      footer={
        <>
          <Btn variant="ghost" onClick={onClose}>
            取消
          </Btn>
          <Btn variant="primary" busy={busy} disabled={!!bad} onClick={go}>
            重设密码
          </Btn>
        </>
      }
    >
      {err && <Notice tone="error">{err}</Notice>}
      <Field label="新密码（至少 12 位）" htmlFor="tm-rpw">
        <input
          id="tm-rpw"
          className="gy-input"
          type="password"
          autoComplete="new-password"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
        />
      </Field>
      <Field label="确认密码" htmlFor="tm-rpw2">
        <input
          id="tm-rpw2"
          className="gy-input"
          type="password"
          autoComplete="new-password"
          value={again}
          onChange={(e) => setAgain(e.target.value)}
        />
      </Field>
      <small className="gy-muted">
        {pw && bad ? bad : '保存后不会再显示，请用安全的方式告诉对方；对方登录后可以自己改。'}
      </small>
    </Dialog>
  );
}

function OwnPassword({ onClose }: { onClose: () => void }) {
  const { notify } = useWorkspace();
  const [cur, setCur] = useState('');
  const [pw, setPw] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const bad = !cur
    ? '先输入现在的密码'
    : pw.length < 12
      ? '新密码至少 12 位'
      : pw !== again
        ? '两次输入的新密码不一样'
        : '';
  const go = async () => {
    setBusy(true);
    setErr('');
    try {
      await put('/team/me/password', { current: cur, next: pw });
      notify('密码已修改，下次登录用新密码');
      onClose();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Dialog
      title="改我的密码"
      onClose={onClose}
      footer={
        <>
          <Btn variant="ghost" onClick={onClose}>
            取消
          </Btn>
          <Btn variant="primary" busy={busy} disabled={!!bad} onClick={go}>
            修改密码
          </Btn>
        </>
      }
    >
      {err && <Notice tone="error">{err}</Notice>}
      <Field label="现在的密码" htmlFor="tm-cur">
        <input
          id="tm-cur"
          className="gy-input"
          type="password"
          autoComplete="current-password"
          value={cur}
          onChange={(e) => setCur(e.target.value)}
        />
      </Field>
      <Field label="新密码（至少 12 位）" htmlFor="tm-new">
        <input
          id="tm-new"
          className="gy-input"
          type="password"
          autoComplete="new-password"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
        />
      </Field>
      <Field label="确认新密码" htmlFor="tm-new2">
        <input
          id="tm-new2"
          className="gy-input"
          type="password"
          autoComplete="new-password"
          value={again}
          onChange={(e) => setAgain(e.target.value)}
        />
      </Field>
      {(cur || pw) && bad && <small className="gy-muted">{bad}</small>}
    </Dialog>
  );
}

/** 积分消耗明细 + 本周成片产出 TOP 5（设计稿团队页底部 duo-grid）：明细读当前客户真实的调用流水，产出只数真实成片 */
function TeamOutputPanel({ output, names }: { output: TeamOutput; names: Record<string, string> }) {
  const { client } = useWorkspace();
  const usage = useQuery({
    queryKey: [client.id, 'billing'],
    queryFn: () => request<UsageOverview>(`/clients/${client.id}/billing/overview`),
  });
  const weekAgo = Date.now() - 7 * 86400_000;
  const records = (usage.data?.records ?? []).filter((r) => new Date(r.at).getTime() >= weekAgo);
  const max = Math.max(1, ...output.top.map((t) => t.count));
  const at = (iso: string) => iso.replace('T', ' ').slice(5, 16);
  return (
    <section className="duo-grid">
      <div className="table-card sub-card">
        <div className="sub-head">
          <h2 className="card-title">积分消耗明细</h2>
          <small>近 7 日 · 按时间倒序</small>
        </div>
        {records.length ? (
          <table className="cost-table">
            <thead>
              <tr>
                <th>时间</th>
                <th>成员</th>
                <th>事项</th>
                <th>类型</th>
                <th className="num">积分</th>
              </tr>
            </thead>
            <tbody>
              {records.slice(0, 8).map((r, i) => (
                <tr key={`${r.at}-${i}`}>
                  <td className="num muted">{at(r.at)}</td>
                  <td>{names[r.by] ?? r.by}</td>
                  <td>{r.label}</td>
                  <td>
                    <span className="kind-pill">{USAGE_KIND[r.kind] ?? r.kind}</span>
                  </td>
                  <td className="num cost-val">{r.points ? `-${r.points}` : '0'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted">{usage.isPending ? '正在加载…' : '最近 7 天还没有消耗记录。'}</p>
        )}
      </div>
      <div className="table-card sub-card">
        <div className="sub-head">
          <h2 className="card-title">本周成片产出</h2>
          <small>TOP 5 · 全队 {output.week} 条</small>
        </div>
        {output.top.length ? (
          <div className="rank-list">
            {output.top.map((t) => (
              <div key={t.username} className="rank-row">
                <span className="rank-name">{t.name}</span>
                <div className="rank-bar">
                  <i style={{ width: `${(t.count / max) * 100}%` }} />
                </div>
                <span className="rank-cnt num">{t.count}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted">最近 7 天还没有人出片。</p>
        )}
      </div>
    </section>
  );
}
