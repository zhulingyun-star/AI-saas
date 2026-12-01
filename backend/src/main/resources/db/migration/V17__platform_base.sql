-- B1 基础与平台层：异步任务、费用估价、模型调用记录、品牌方设置、价目表。仅增量。
CREATE TABLE async_tasks(
  id VARCHAR(64) PRIMARY KEY,
  client_id VARCHAR(64) NOT NULL,
  type VARCHAR(40) NOT NULL,
  status VARCHAR(20) NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0,
  message VARCHAR(500),
  creation_id VARCHAR(64),
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  next_run_at TIMESTAMP NOT NULL,
  error_code VARCHAR(60),
  error_message VARCHAR(500),
  payload_json TEXT,
  result_json TEXT,
  locked_by VARCHAR(100),
  locked_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL,
  updated_at TIMESTAMP NOT NULL
);
CREATE INDEX idx_async_tasks_poll ON async_tasks(status,next_run_at);
CREATE INDEX idx_async_tasks_client ON async_tasks(client_id,created_at);
CREATE INDEX idx_async_tasks_creation ON async_tasks(creation_id);

CREATE TABLE cost_estimates(
  id VARCHAR(64) PRIMARY KEY,
  client_id VARCHAR(64) NOT NULL,
  creation_id VARCHAR(64) NOT NULL,
  storyboard_id VARCHAR(64),
  amount DECIMAL(14,2) NOT NULL,
  currency VARCHAR(8) NOT NULL DEFAULT 'CNY',
  breakdown_json TEXT NOT NULL,
  stale BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL
);
CREATE INDEX idx_cost_estimates_creation ON cost_estimates(creation_id,created_at);

CREATE TABLE usage_records(
  id VARCHAR(64) PRIMARY KEY,
  client_id VARCHAR(64),
  creation_id VARCHAR(64),
  task_id VARCHAR(64),
  model VARCHAR(100) NOT NULL,
  purpose VARCHAR(60) NOT NULL,
  usage_json TEXT,
  est_cost DECIMAL(14,4) NOT NULL DEFAULT 0,
  actual_cost DECIMAL(14,4),
  created_at TIMESTAMP NOT NULL
);
CREATE INDEX idx_usage_client ON usage_records(client_id,created_at);
CREATE INDEX idx_usage_creation ON usage_records(creation_id);

CREATE TABLE client_settings(
  client_id VARCHAR(64) PRIMARY KEY,
  auto_confirm_under DECIMAL(14,2) NOT NULL DEFAULT 0,
  monthly_budget DECIMAL(14,2),
  default_platform VARCHAR(40) NOT NULL DEFAULT 'DOUYIN',
  default_ratio VARCHAR(20) NOT NULL DEFAULT '9:16',
  default_duration INTEGER NOT NULL DEFAULT 15,
  prefs_json TEXT,
  revision INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMP NOT NULL
);

CREATE TABLE pricing_rules(
  rule_key VARCHAR(60) NOT NULL,
  model VARCHAR(100) NOT NULL,
  unit VARCHAR(20) NOT NULL,
  unit_price DECIMAL(14,6) NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY(rule_key,model)
);
-- 默认占位价目（model='*' 为兜底），仅用于估价演示，需按供应商实际价格人工校准。
INSERT INTO pricing_rules(rule_key,model,unit,unit_price,enabled) VALUES('TEXT','*','CALL',0.02,TRUE);
INSERT INTO pricing_rules(rule_key,model,unit,unit_price,enabled) VALUES('IMAGE','*','IMAGE',0.20,TRUE);
INSERT INTO pricing_rules(rule_key,model,unit,unit_price,enabled) VALUES('VIDEO','*','SECOND',0.50,TRUE);
