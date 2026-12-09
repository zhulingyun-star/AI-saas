-- 知识库「防串牌黑名单」：每个客户自己维护的不能出现的说法（竞品名、竞品标志、非主推款等）。
-- 分镜、出片词的广告用语检查会把这些词标出来（只提醒，不拦截）。
CREATE TABLE client_guard_words (
 id VARCHAR(36) PRIMARY KEY,
 client_id VARCHAR(36) NOT NULL REFERENCES clients(id),
 word VARCHAR(30) NOT NULL,
 -- PLATFORM 平台规则 / BRAND 品牌规则 / USER 团队自定
 kind VARCHAR(10) NOT NULL,
 note VARCHAR(200) NOT NULL DEFAULT '',
 created_by VARCHAR(100) NOT NULL,
 created_at TIMESTAMP NOT NULL,
 UNIQUE(client_id, word)
);
CREATE INDEX idx_client_guard_words_client ON client_guard_words(client_id);

-- 参考视频「热梗」：团队人工维护的当下热梗（梗解释、爆点与适配、标签）。没有接任何外部热榜，不存热度数字。
CREATE TABLE client_hot_memes (
 id VARCHAR(36) PRIMARY KEY,
 client_id VARCHAR(36) NOT NULL REFERENCES clients(id),
 name VARCHAR(30) NOT NULL,
 meaning VARCHAR(300) NOT NULL DEFAULT '',
 fit VARCHAR(300) NOT NULL DEFAULT '',
 tags VARCHAR(200) NOT NULL DEFAULT '',
 sort_order INTEGER NOT NULL DEFAULT 0,
 revision INTEGER NOT NULL DEFAULT 0,
 created_by VARCHAR(100) NOT NULL,
 created_at TIMESTAMP NOT NULL,
 updated_at TIMESTAMP NOT NULL,
 UNIQUE(client_id, name)
);
CREATE INDEX idx_client_hot_memes_client ON client_hot_memes(client_id);
