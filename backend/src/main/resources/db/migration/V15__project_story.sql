-- 故事模式（STORY）：商品 → 剧本 → 分镜 → 出片。
-- 不复用 V10 的 project_storyboards（它绑着参考视频 reference_id NOT NULL），也不复用 V11 的 project_directions（data_json 是方向的固定格子，
-- 资产库按方向读它），所以剧本和故事分镜单独建表；审片（job_verdicts）、广告用语忽略（project_ad_ignores）、每一版出片（jobs）照旧复用。
-- 设置（画幅、分辨率、人群）继续放在 projects.config。

-- 对话：项目级，按 seq 排序；role 只有 user / assistant。AI 回复改了剧本时，script_revision 指向改完后的那一版剧本快照，changes_json 是改了哪些地方。
CREATE TABLE project_story_messages (
 id VARCHAR(36) PRIMARY KEY,
 project_id VARCHAR(36) NOT NULL REFERENCES projects(id),
 client_id VARCHAR(36) NOT NULL REFERENCES clients(id),
 seq INTEGER NOT NULL,
 role VARCHAR(10) NOT NULL,
 content TEXT NOT NULL,
 script_revision INTEGER,
 changes_json TEXT,
 created_by VARCHAR(100) NOT NULL,
 created_at TIMESTAMP NOT NULL,
 UNIQUE(project_id, seq),
 CHECK (role IN ('user','assistant'))
);
CREATE INDEX idx_story_messages_client ON project_story_messages(client_id);

-- 剧本：结构化 JSON（标题、梗概、时长、人物 / 场景 / 道具设定、分场）；origin_json 是 AI 最近一次写的原文（手写的剧本为空）。
CREATE TABLE project_story_scripts (
 project_id VARCHAR(36) PRIMARY KEY REFERENCES projects(id),
 client_id VARCHAR(36) NOT NULL REFERENCES clients(id),
 script_json TEXT NOT NULL,
 origin_json TEXT,
 source VARCHAR(10) NOT NULL,
 confirmed BOOLEAN NOT NULL DEFAULT FALSE,
 revision INTEGER NOT NULL DEFAULT 0,
 updated_by VARCHAR(100) NOT NULL,
 updated_at TIMESTAMP NOT NULL
);
CREATE INDEX idx_story_scripts_client ON project_story_scripts(client_id);

-- 剧本的每一版快照（AI 改的、手动改的都记），对话消息用 (project_id, revision) 引用
CREATE TABLE project_story_script_snapshots (
 project_id VARCHAR(36) NOT NULL REFERENCES projects(id),
 revision INTEGER NOT NULL,
 client_id VARCHAR(36) NOT NULL REFERENCES clients(id),
 script_json TEXT NOT NULL,
 source VARCHAR(10) NOT NULL,
 created_by VARCHAR(100) NOT NULL,
 created_at TIMESTAMP NOT NULL,
 PRIMARY KEY (project_id, revision)
);

-- 故事分镜：每镜的画面、运镜、光线、人物动作、商品露出、台词、声音、出片提示词，以及 AI 写出来时的原文（可以恢复）。
-- script_revision 记下按哪一版剧本拆的，剧本再改过就提示重拆。
CREATE TABLE project_story_boards (
 project_id VARCHAR(36) PRIMARY KEY REFERENCES projects(id),
 client_id VARCHAR(36) NOT NULL REFERENCES clients(id),
 script_revision INTEGER NOT NULL,
 source VARCHAR(10) NOT NULL,
 shots_json TEXT NOT NULL,
 confirmed BOOLEAN NOT NULL DEFAULT FALSE,
 revision INTEGER NOT NULL DEFAULT 0,
 updated_by VARCHAR(100) NOT NULL,
 updated_at TIMESTAMP NOT NULL
);
CREATE INDEX idx_story_boards_client ON project_story_boards(client_id);
