-- 出片模型路由：这条任务当前用的模型、已经试过的模型（逗号分隔），失败时按顺序换下一个
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS video_model VARCHAR(100);
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS video_tried VARCHAR(1000);
