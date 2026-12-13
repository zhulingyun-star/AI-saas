import type { ReactNode } from 'react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { fileUrl, jobUrl, put } from '../../api';
import { useWorkspace } from '../../components/UI';
import GySelect from '../../gy/Select';
import { useListBack } from '../../gy/listNavigation';
import { folderPath, InlineName, orderedFolders, type Folder } from '../../gy/folders';
import { I } from '../../dz/Icon';
import { RatioPicker, type Step } from './parts';
import { formatRR, type ProductInfo, type Version, CLOSINGS } from './data';

export type StepState = 'done' | 'now' | 'wait';

/**
 * 项目制作页的外框（设计稿 v-studio / v-output）：
 * 顶部「项目 / 名称 + 方式」面包屑和四步流程条；下面三栏——左边项目信息，中间当前这一步，右边成片预览和模型费用。
 * 出片这一步按设计稿是两栏：左边内容，右边项目信息和费用。
 */
export default function ProjectFrame({
  name,
  mode,
  revision,
  projectId,
  steps,
  step,
  go,
  onRenamed,
  notices,
  left,
  preview,
  wide,
  children,
  dialogs,
}: {
  name: string;
  mode: string;
  revision: number;
  projectId: string;
  steps: [string, string, StepState][];
  step: Step;
  go: (s: Step) => void;
  onRenamed: (name: string) => Promise<unknown>;
  notices?: ReactNode;
  /** 项目信息面板（左栏，每一步都在左边） */
  left: ReactNode;
  /** 成片预览和费用（右栏） */
  preview: ReactNode;
  /** 只要中间一栏（短剧写剧本） */
  wide?: boolean;
  children: ReactNode;
  dialogs?: ReactNode;
}) {
  const { client, notify } = useWorkspace();
  const back = useListBack('/', true);
  const [renaming, setRenaming] = useState(false);
  const output = step === steps.length;
  return (
    <section className={`dz-view view-studio${output ? ' is-output' : ''}`}>
      <div className="proj-head">
        <div className="proj-title-row">
          <button type="button" className="back-link" onClick={back} aria-label="返回项目列表">
            <I n="chev-l" size="sm" />
            <span>项目</span>
          </button>
          <span className="crumb-sep">/</span>
          {renaming ? (
            <span className="gy-new">
              <InlineName
                label="项目名称"
                initial={name}
                maxLength={150}
                className="gy-rename"
                onDone={(v) => {
                  setRenaming(false);
                  const next = v?.trim();
                  if (!next || next === name) return;
                  void put(`/clients/${client.id}/projects/${projectId}/name`, {
                    name: next,
                    revision,
                  })
                    .then(() => onRenamed(next))
                    .then(() => notify(`已改名为「${next}」`))
                    .catch((e: Error) => notify(e.message));
                }}
              />
            </span>
          ) : (
            <>
              <h1>{name}</h1>
              <button
                type="button"
                className="pf-rename"
                aria-label="重命名项目"
                title="重命名"
                onClick={() => setRenaming(true)}
              >
                <I n="edit" size="sm" />
              </button>
            </>
          )}
          <span className="tag-pill is-dark">{mode}</span>
        </div>
        <nav aria-label="制作步骤">
          <ol className="stepper">
            {steps.map(([t, small, state], i) => (
              <li
                key={t}
                className={`step${state === 'done' ? ' is-done' : ''}${step === i + 1 ? ' is-now' : ''}`}
              >
                <button
                  type="button"
                  aria-label={`第 ${i + 1} 步：${t}，${small}`}
                  aria-current={step === i + 1 ? 'step' : undefined}
                  title={small}
                  onClick={() => go((i + 1) as Step)}
                >
                  <i>{state === 'done' && step !== i + 1 ? <I n="check" size="xs" /> : i + 1}</i>
                  <span className="st-t">{t}</span>
                  <small>{small}</small>
                </button>
              </li>
            ))}
          </ol>
        </nav>
        {notices && <div className="gy-new pf-notices">{notices}</div>}
      </div>
      <div className={`studio-grid${output ? ' is-two' : ''}${wide ? ' is-wide' : ''}`}>
        {/* 项目信息每一步都在左栏；出片这一步没有单独的预览栏，费用接在信息下面，中间放宽 */}
        {!wide && (
          <aside className="col-left" aria-label="项目信息">
            {left}
            {output && preview}
          </aside>
        )}
        <div className="col-center gy-new gy-pjcol">{children}</div>
        {!wide && !output && (
          <aside className="col-right" aria-label="成片预览和费用">
            {preview}
          </aside>
        )}
      </div>
      {dialogs}
    </section>
  );
}

/** 左栏：商品（目标 SKU）面板 */
export function ProductPanel({
  product,
  onChange,
}: {
  product: ProductInfo;
  onChange?: () => void;
}) {
  const { client } = useWorkspace();
  const facts = [product.analysis.category, product.sku].filter(Boolean) as string[];
  return (
    <section className="panel">
      <div className="panel-head">
        <b>商品</b>
        {onChange && (
          <button type="button" className="head-link" onClick={onChange}>
            更换
          </button>
        )}
      </div>
      <Link className="sku-card" to={`/products/${product.anchorId}`}>
        {product.coverId ? (
          <img className="sku-thumb" src={fileUrl(client.id, product.coverId)} alt="" />
        ) : (
          <span className="sku-thumb" />
        )}
        <span className="sku-info">
          <b>{product.name}</b>
          <small>商品 · {product.imageIds.length} 张图</small>
        </span>
        {product.analysis.hasReport ? (
          <span className="st is-ok">
            <i />
            已核对
          </span>
        ) : (
          <span className="st is-warn">
            <i />
            未分析
          </span>
        )}
      </Link>
      {!!facts.length && (
        <div className="fact-chips">
          {facts.map((x) => (
            <span key={x}>{x}</span>
          ))}
        </div>
      )}
    </section>
  );
}

/** 左栏：出片参数（画幅、分辨率、文件夹可以直接改；其余只读） */
export function ParamsPanel({
  settings,
  busy,
  onRatio,
  folderId,
  folders,
  onFolder,
  rows,
  closing,
  onClosing,
}: {
  settings: { ratio: string; resolution: string };
  busy: boolean;
  onRatio: (next: { ratio: string; resolution: string }) => void;
  folderId: string | null | undefined;
  folders: Folder[];
  onFolder: (id: string | null) => void;
  rows: [string, ReactNode][];
  /** 收尾要不要引导下单；不传就不显示 */
  closing?: string;
  onClosing?: (v: string) => void;
}) {
  return (
    <section className="panel">
      <div className="panel-head">
        <b>出片参数</b>
        <span className="muted num">{formatRR(settings)}</span>
      </div>
      <div className="gy-new pf-ctl">
        <RatioPicker
          ratio={settings.ratio}
          resolution={settings.resolution}
          disabled={busy}
          onChange={onRatio}
        />
        <GySelect
          className="gy-select"
          aria-label="项目所在文件夹"
          value={folderId ?? ''}
          onChange={(e) => onFolder(e.target.value || null)}
        >
          <option value="">未分类</option>
          {orderedFolders(folders).map((x) => (
            <option key={x.id} value={x.id}>
              {folderPath(folders, x.id)}
            </option>
          ))}
        </GySelect>
        {onClosing && (
          <GySelect
            className="gy-select"
            aria-label="收尾：要不要引导下单"
            title="影响 AI 之后写的分镜和剧本最后一镜；已写好的不会自动改"
            value={closing || 'AI'}
            disabled={busy}
            onChange={(e) => onClosing(e.target.value)}
          >
            {CLOSINGS.map(([k, t]) => (
              <option key={k} value={k}>
                收尾：{t}
              </option>
            ))}
          </GySelect>
        )}
      </div>
      <div className="param-rows">
        {rows.map(([k, v]) => (
          <div key={k} className="param-row">
            <span>{k}</span>
            <b>{v}</b>
          </div>
        ))}
      </div>
    </section>
  );
}

/** 右栏：最新一版成片预览 + 模型费用说明（不做积分、钱包，只说明会调用哪些模型、去哪看调用记录） */
export function PreviewPanels({
  versions,
  settings,
  duration,
  videoEnabled,
  aiEnabled,
  showPreview = true,
}: {
  versions: Version[];
  settings: { ratio: string; resolution: string };
  duration: number;
  videoEnabled: boolean;
  aiEnabled: boolean;
  showPreview?: boolean;
}) {
  const { client } = useWorkspace();
  const latest = [...versions]
    .filter((v) => v.hasOutput)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const usable = versions.filter((v) => v.verdict?.use === 'USABLE').length;
  return (
    <>
      {showPreview && (
        <section className="panel">
          <div className="panel-head">
            <b>成片预览</b>
            <span className="muted num">
              {settings.ratio} · {duration}s
            </span>
          </div>
          <div className={`preview-screen${settings.ratio === '16:9' ? ' is-wide' : ''}`}>
            {latest ? (
              <video
                src={jobUrl(client.id, latest.id)}
                controls
                playsInline
                preload="metadata"
                aria-label={`第 ${latest.jobNo ?? latest.no} 版成片`}
              />
            ) : (
              <span className="pv-empty">
                <I n="film" />
                还没有出片
              </span>
            )}
          </div>
          {latest && <span className="muted pv-cap">最新：第 {latest.jobNo ?? latest.no} 版</span>}
        </section>
      )}
      <section className="panel">
        <div className="panel-head">
          <b>模型调用</b>
        </div>
        <div className="cost-rows">
          <div className="cost-row">
            <span>文本模型（拆解、写分镜）</span>
            <b>{aiEnabled ? '已启用' : '没启用'}</b>
          </div>
          <div className="cost-row">
            <span>视频模型（出片）</span>
            <b>{videoEnabled ? '已启用' : '没启用'}</b>
          </div>
          <div className="cost-row is-total">
            <span>已出 / 可投放</span>
            <b className="num">
              {versions.length} 版 / {usable}
            </b>
          </div>
        </div>
        <p className="pf-note">调用模型会产生费用，花费去「费用明细」看。</p>
        <Link className="btn-outline btn-block" to="/billing">
          <I n="wallet" size="sm" />
          <span>查看费用明细</span>
        </Link>
      </section>
    </>
  );
}
