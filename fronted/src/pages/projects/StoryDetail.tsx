import { useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { put } from '../../api';
import { useWorkspace } from '../../components/UI';
import { Btn, Card, Dialog, Notice } from '../../gy/ui';
import { folderPath, type Folder } from '../../gy/folders';
import ProductPicker from './ProductPicker';
import { ProductButton, TopBar, type Step } from './parts';
import ProjectFrame, { ParamsPanel, PreviewPanels, ProductPanel } from './ProjectFrame';
import StepOutput, { type Lane } from './StepOutput';
import StoryScriptStep from './StoryScript';
import StoryBoardStep from './StoryBoard';
import { Thumb } from './StoryParts';
import {
  formatRR,
  MODE_LABEL,
  shortTime,
  storyAd,
  useRefreshProjects,
  versionRunning,
  type StoryFlow,
} from './data';

export interface StoryStepProps {
  flow: StoryFlow;
  apply: (next: StoryFlow) => void;
  go: (s: Step) => void;
  reload: () => Promise<unknown>;
}

function defaultStep(f: StoryFlow): Step {
  if (f.versions.length || (f.board.confirmed && !f.board.stale)) return 4;
  if (f.script.confirmed) return 3;
  return 2;
}
/** 分镜确认了、而且是按现在的剧本拆的，才能出片 */
export const storyReady = (f: StoryFlow) =>
  f.script.confirmed && f.board.confirmed && !f.board.stale;

/** 故事的四步详情：商品 → 剧本（左边对话、右边剧本）→ 分镜（每镜提示词）→ 出片（和别的创作方式同一套） */
export default function StoryDetail({
  flow: f,
  apply,
  reload,
  folders,
}: {
  flow: StoryFlow;
  apply: (next: StoryFlow) => void;
  reload: () => Promise<unknown>;
  folders: Folder[];
}) {
  const { client, notify } = useWorkspace();
  const { state } = useLocation();
  const refresh = useRefreshProjects();
  const [params, setParams] = useSearchParams();
  const p = f.project;
  const id = p.id;
  const stepParam = Number(params.get('step'));
  const step: Step = [1, 2, 3, 4].includes(stepParam) ? (stepParam as Step) : defaultStep(f);
  const go = (s: Step) => {
    const next = new URLSearchParams(params);
    next.set('step', String(s));
    setParams(next, { state });
    window.scrollTo?.({ top: 0 });
  };
  const [picker, setPicker] = useState(false);
  const [pending, setPending] = useState<{ anchorId: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [labels, setLabels] = useState<Record<string, string> | null>(null);
  const run = async (fn: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    setErr('');
    try {
      await fn();
      if (done) notify(done);
      return true;
    } catch (e) {
      setErr((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const settings = (body: Record<string, unknown>, done?: string) =>
    run(async () => {
      apply(
        await put<StoryFlow>(`/clients/${client.id}/projects/${id}/settings`, {
          revision: f.revision,
          ...body,
        }),
      );
    }, done);

  const sc = f.script;
  const b = f.board;
  const running = f.versions.find(versionRunning);
  const ready = storyReady(f);
  const steps: [string, string, 'done' | 'now' | 'wait'][] = [
    ['商品', `${f.product.name} · 事实已核对`, 'done'],
    [
      '剧本',
      sc.confirmed
        ? `「${sc.data.title}」· ${sc.data.scenes.length} 场 · 已确认`
        : sc.saved
          ? `${sc.data.scenes.length} 场 · 还没确认`
          : '还没写',
      sc.confirmed ? 'done' : 'now',
    ],
    [
      '分镜',
      !sc.confirmed
        ? '剧本确认后拆'
        : b.stale
          ? '剧本改过了，要重拆'
          : b.confirmed
            ? `${b.shots.length} 个镜头 · 已确认`
            : b.saved
              ? `${b.shots.length} 个镜头 · 还没确认`
              : '待拆分镜',
      !sc.confirmed ? 'wait' : ready ? 'done' : 'now',
    ],
    [
      '出片',
      running
        ? `第 ${running.no} 版出片中`
        : f.versions.length
          ? `${f.versions.length} 个版本`
          : ready
            ? '可以出第一版'
            : '待确认分镜',
      running || (ready && !f.versions.length) ? 'now' : f.versions.length ? 'done' : 'wait',
    ],
  ];

  const moveFolder = (folderId: string | null) =>
    void run(
      async () => {
        await put(`/clients/${client.id}/projects/${id}/folder`, { folderId });
        await Promise.all([refresh(), reload()]);
      },
      `已移到「${folderPath(folders, folderId)}」`,
    );
  const left = (
    <>
      <ProductPanel product={f.product} onChange={() => setPicker(true)} />
      <ParamsPanel
        settings={f.settings}
        busy={busy}
        onRatio={(next) => void settings(next, `已改成 ${formatRR(next)}，只影响之后出的版本`)}
        folderId={p.folderId}
        folders={folders}
        onFolder={moveFolder}
        rows={[
          ['创作方式', MODE_LABEL[p.mode]],
          ['剧本', sc.data.title || '还没起名'],
          ['时长', `${sc.data.duration} 秒`],
          ['风格', sc.data.style || '不限'],
          ['参考', f.setup.references.map((r) => r.name).join('、') || '没有'],
          ['活动', f.setup.promo || '没有'],
          ['字幕', f.setup.clean ? '纯净版，不要字幕和花字' : '按每镜文案'],
          ['给谁看', f.settings.personaName || '没指定'],
          ['创建', shortTime(p.createdAt)],
        ]}
      />
    </>
  );

  const stepOne = (
    <>
      <TopBar
        actions={
          <Btn variant="primary" onClick={() => go(2)}>
            下一步：剧本
          </Btn>
        }
      >
        这个项目用 <b>{f.product.name}</b>。
      </TopBar>
      <Card className="gy-pjs">
        <h3>
          商品<small>在短剧里是一个固定道具</small>
        </h3>
        <ProductButton
          name={f.product.name}
          sku={f.product.sku}
          coverId={f.product.coverId}
          lines={[
            `${f.product.imageIds.length} 张图${f.product.analysis.category ? ` · ${f.product.analysis.category}` : ''}`,
            '商品事实已核对',
          ]}
          onClick={() => setPicker(true)}
        />
        <details className="gy-facts">
          <summary>这个项目用的商品事实</summary>
          <p>{f.settings.facts}</p>
        </details>
      </Card>
      <Card className="gy-pjs">
        <h3>
          商品图<small>同一商品有几种包装时标一下，分镜里每镜可以指定用哪张</small>
        </h3>
        <div className="gy-splabels">
          {f.product.imageIds.map((id, i) => (
            <label key={id} className="gy-splabel">
              <Thumb id={id} label={`图${i + 1}`} />
              <input
                className="gy-input"
                maxLength={20}
                aria-label={`图${i + 1} 的规格`}
                placeholder="规格（可空）"
                value={(labels ?? f.setup.imageLabels)[id] ?? ''}
                onChange={(e) =>
                  setLabels({ ...(labels ?? f.setup.imageLabels), [id]: e.target.value })
                }
              />
            </label>
          ))}
        </div>
        {labels && (
          <span className="gy-row">
            <Btn size="xs" variant="ghost" disabled={busy} onClick={() => setLabels(null)}>
              取消
            </Btn>
            <Btn
              size="xs"
              variant="primary"
              busy={busy}
              onClick={() =>
                void run(async () => {
                  apply(
                    await put<StoryFlow>(`/clients/${client.id}/projects/${id}/story/setup`, {
                      revision: f.revision,
                      imageLabels: labels,
                    }),
                  );
                  setLabels(null);
                }, '商品图的规格已保存')
              }
            >
              保存规格
            </Btn>
          </span>
        )}
      </Card>
    </>
  );

  const lane: Lane = {
    versions: f.versions,
    draftSegments: b.draftSegments,
    ready,
    duration: sc.data.duration,
    hook: '',
    personaName: f.settings.personaName,
    ad: storyAd(f),
    notReady: !sc.confirmed
      ? {
          msg: '剧本待确认。',
          actions: (
            <Btn variant="primary" onClick={() => go(2)}>
              去确认剧本
            </Btn>
          ),
        }
      : {
          msg: b.stale ? '剧本改过了，分镜要重拆。' : '分镜待确认。',
          actions: (
            <Btn variant="primary" onClick={() => go(3)}>
              去确认分镜
            </Btn>
          ),
        },
  };

  let body: React.ReactNode;
  if (step === 1) body = stepOne;
  else if (step === 2)
    body = <StoryScriptStep key={id} flow={f} apply={apply} go={go} reload={reload} />;
  else if (step === 3)
    body = <StoryBoardStep key={id} flow={f} apply={apply} go={go} reload={reload} />;
  else body = <StepOutput key={id} flow={f} lane={lane} reload={reload} go={go} />;

  return (
    <ProjectFrame
      name={p.name}
      mode={MODE_LABEL[p.mode]}
      revision={f.revision}
      projectId={id}
      steps={steps}
      step={step}
      go={go}
      onRenamed={() => Promise.all([reload(), refresh()])}
      notices={
        (err || !f.product.analysis.hasReport) && (
          <>
            {err && <Notice tone="error">{err}</Notice>}
            {!f.product.analysis.hasReport && (
              <Notice tone="warn" title="商品还没有分析结果">
                先只查通用的违规说法。
              </Notice>
            )}
          </>
        )
      }
      left={left}
      wide={step === 2}
      preview={
        <PreviewPanels
          versions={f.versions}
          settings={f.settings}
          duration={sc.data.duration}
          videoEnabled={f.videoEnabled}
          aiEnabled={f.aiEnabled}
          showPreview={step !== 4}
        />
      }
    >
      {body}
      {picker && (
        <ProductPicker
          selected={f.product.anchorId}
          onClose={() => setPicker(false)}
          onPick={(x) => {
            setPicker(false);
            if (x.group.assets.some((a) => a.id === f.product.anchorId)) return;
            setPending({ anchorId: x.anchorId, name: x.group.productName });
          }}
        />
      )}
      {pending && (
        <Dialog
          title="换商品"
          onClose={() => !busy && setPending(null)}
          footer={
            <>
              <Btn variant="ghost" disabled={busy} onClick={() => setPending(null)}>
                取消
              </Btn>
              <Btn
                variant="primary"
                busy={busy}
                onClick={() =>
                  void run(async () => {
                    apply(
                      await put<StoryFlow>(`/clients/${client.id}/projects/${id}/product`, {
                        anchorId: pending.anchorId,
                        revision: f.revision,
                      }),
                    );
                    setPending(null);
                  }, `已换成「${pending.name}」`)
                }
              >
                确认换
              </Btn>
            </>
          }
        >
          <p>
            换成「{pending.name}
            」以后，剧本里的商品跟着换，剧本和分镜都要重新确认；选过的人群会清空。已经出过的版本不受影响。
          </p>
          {err && <Notice tone="error">{err}</Notice>}
        </Dialog>
      )}
    </ProjectFrame>
  );
}
