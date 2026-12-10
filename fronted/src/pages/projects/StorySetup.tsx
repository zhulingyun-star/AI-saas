import { useState } from 'react';
import { put } from '../../api';
import { useWorkspace } from '../../components/UI';
import { Btn, Card, Notice } from '../../gy/ui';
import { StoryRefChips, Thumb } from './StoryParts';
import { TopBar } from './parts';
import type { StoryFlow } from './data';
import type { StoryStepProps } from './StoryDetail';

/**
 * 短剧第 2 步 · 设定：参考视频（照它改编）、这次的活动（价格核对的依据）、字幕规格、商品图规格，
 * 以及剧本带出的设定三栏（人物 / 场景 / 道具，剧本步可对话修改）。
 * 所有改动走 PUT /projects/{id}/story/setup（部分字段更新，没传的不变）。
 */
export default function StorySetupStep({ flow: f, apply, go }: StoryStepProps) {
  const { client, notify } = useWorkspace();
  const id = f.project.id;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [promo, setPromo] = useState<string | null>(null);
  const [labels, setLabels] = useState<Record<string, string> | null>(null);

  const run = async (fn: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    setErr('');
    try {
      await fn();
      if (done) notify(done);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const setup = (body: Record<string, unknown>, done?: string) =>
    void run(async () => {
      apply(
        await put<StoryFlow>(`/clients/${client.id}/projects/${id}/story/setup`, {
          revision: f.revision,
          ...body,
        }),
      );
    }, done);

  const sc = f.script;
  const s = sc.data;
  const promoNow = promo ?? f.setup.promo;

  return (
    <>
      <TopBar
        actions={
          <Btn variant="primary" onClick={() => go(3)}>
            下一步：剧本
          </Btn>
        }
      >
        设定这部戏的舞台：参考、活动、字幕和商品图规格。
      </TopBar>
      {err && <Notice tone="error">{err}</Notice>}

      <Card className="gy-pjs">
        <h3>
          参考视频<small>照爆款的剧情和节奏改编，最多 2 条；剧本步也能加、能换</small>
        </h3>
        <StoryRefChips
          refs={f.setup.references.map((r) => ({
            assetId: r.assetId,
            name: r.name,
            ready: r.ready,
            status: r.status,
            shotCount: r.shotCount,
          }))}
          busy={busy}
          onChange={(next) => setup({ referenceIds: next.map((x) => x.assetId) }, '参考视频已更新')}
        />
      </Card>

      <Card className="gy-pjs">
        <h3>
          这次的活动<small>填了以后，台词里的价格和折扣会照它核对；没填就不许出现价格说法</small>
        </h3>
        <textarea
          className="gy-textarea"
          rows={2}
          maxLength={400}
          aria-label="这次的活动"
          placeholder="例：双12 到手价 ¥649，跨店满 300 减 40"
          value={promoNow}
          onChange={(e) => setPromo(e.target.value)}
        />
        {promo !== null && promo !== f.setup.promo && (
          <span className="gy-row">
            <Btn size="xs" variant="ghost" disabled={busy} onClick={() => setPromo(null)}>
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
                      promo,
                    }),
                  );
                  setPromo(null);
                }, '活动已保存')
              }
            >
              保存活动
            </Btn>
          </span>
        )}
      </Card>

      <Card className="gy-pjs">
        <h3>
          字幕<small>纯净版不要字幕和花字，画面更干净</small>
        </h3>
        <label className="gy-check">
          <input
            type="checkbox"
            checked={f.setup.clean}
            disabled={busy}
            onChange={(e) =>
              setup(
                { clean: e.target.checked },
                e.target.checked ? '已切成纯净版' : '已恢复按每镜文案',
              )
            }
          />
          纯净版，不要字幕和花字
        </label>
      </Card>

      <Card className="gy-pjs">
        <h3>
          商品图<small>同一商品有几种包装时标一下，分镜里每镜可以指定用哪张</small>
        </h3>
        <div className="gy-splabels">
          {f.product.imageIds.map((img, i) => (
            <label key={img} className="gy-splabel">
              <Thumb id={img} label={`图${i + 1}`} />
              <input
                className="gy-input"
                maxLength={20}
                aria-label={`图${i + 1} 的规格`}
                placeholder="规格（可空）"
                value={(labels ?? f.setup.imageLabels)[img] ?? ''}
                onChange={(e) =>
                  setLabels({ ...(labels ?? f.setup.imageLabels), [img]: e.target.value })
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

      <Card className="gy-pjs">
        <h3>
          设定<small>由剧本带出；要改人物、场景或道具，去剧本步对 AI 说一句</small>
        </h3>
        <div className="gy-bible">
          <section>
            <b>人物</b>
            {s.characters.length ? (
              s.characters.map((c) => (
                <span key={c.id} className="it">
                  <b>{c.name}</b>
                  {c.role && <small>{c.role}</small>}
                  {c.look && <span className="look">{c.look}</span>}
                </span>
              ))
            ) : (
              <em>还没有人物</em>
            )}
          </section>
          <section>
            <b>场景</b>
            {s.places.length ? (
              s.places.map((c) => (
                <span key={c.id} className="it">
                  <b>{c.name}</b>
                  {c.look && <span className="look">{c.look}</span>}
                </span>
              ))
            ) : (
              <em>还没有场景</em>
            )}
          </section>
          <section>
            <b>道具</b>
            {s.props.length ? (
              s.props.map((c) => (
                <span key={c.id} className="it">
                  <b>{c.name}</b>
                  {c.product && <i className="gy-srctag">商品</i>}
                  {c.look && <span className="look">{c.look}</span>}
                </span>
              ))
            ) : (
              <em>还没有道具</em>
            )}
          </section>
        </div>
        {!sc.saved && (
          <span className="gy-fine">
            剧本生成后会自动带出人物、场景和道具；现在可以先去「剧本」步写一版。
          </span>
        )}
      </Card>
    </>
  );
}
