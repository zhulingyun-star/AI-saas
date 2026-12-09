/** 新建商品的四步（设计稿 product-new 顶部）：上传素材 → 识别 / 填写 → 确认快照 → 提交建档 */
const STEPS = ['上传素材', '识别 / 填写', '确认快照', '提交建档'];

export default function NewSteps({ at, manual }: { at: number; manual?: boolean }) {
  // 人工建档没有 AI 识别，也就没有要确认的分析结果：第三步直接跳过
  const steps = manual ? ['上传素材', '填写信息', '提交建档'] : STEPS;
  return (
    <ol className="gy-np-steps" aria-label="新建商品进度">
      {steps.map((t, i) => (
        <li
          key={t}
          className={i < at ? 'done' : i === at ? 'now' : undefined}
          aria-current={i === at ? 'step' : undefined}
        >
          <i aria-hidden="true">{i < at ? '✓' : i + 1}</i>
          {t}
        </li>
      ))}
    </ol>
  );
}
