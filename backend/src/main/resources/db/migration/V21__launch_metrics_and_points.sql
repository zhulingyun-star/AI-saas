-- V21：投放台千川 25 维里 job_performance 还没有的指标、团队积分额度、成片导出状态。只新增表，不改已有列。
-- 播放与互动、加购与转化（千川报表有就导入，没有就是 NULL，页面显示「—」）
CREATE TABLE job_performance_ext (
 perf_id VARCHAR(36) PRIMARY KEY REFERENCES job_performance(id),
 plays BIGINT,
 likes BIGINT,
 comments BIGINT,
 shares BIGINT,
 follows BIGINT,
 carts BIGINT,
 conversions BIGINT
);
-- 客户空间的积分总额度；余额 = 额度 − 调用流水合计（不涉及充值和支付）
CREATE TABLE client_points_quota (
 client_id VARCHAR(36) PRIMARY KEY REFERENCES clients(id),
 quota BIGINT NOT NULL DEFAULT 0,
 updated_by VARCHAR(100) NOT NULL,
 updated_at TIMESTAMP NOT NULL
);
-- 成片的导出状态：EXPORTED 已导出 / ARCHIVED 已归档；没有记录 = 未导出
CREATE TABLE job_export_states (
 job_id VARCHAR(36) PRIMARY KEY REFERENCES jobs(id),
 client_id VARCHAR(36) NOT NULL REFERENCES clients(id),
 state VARCHAR(10) NOT NULL,
 updated_by VARCHAR(100) NOT NULL,
 updated_at TIMESTAMP NOT NULL
);
CREATE INDEX idx_job_export_states_client ON job_export_states(client_id);

-- 参考视频文件夹置顶（每个人自己的，左栏图钉）
CREATE TABLE reference_folder_pins (
 client_id VARCHAR(36) NOT NULL REFERENCES clients(id),
 folder_id VARCHAR(36) NOT NULL,
 username VARCHAR(100) NOT NULL,
 created_at TIMESTAMP NOT NULL,
 PRIMARY KEY (client_id, folder_id, username)
);
