-- V20 知识卡片的分类、召回次数、约束级别：单独一张表，不改 presets 的列（旧代码按位置写 presets 也不受影响）。
-- category: ALGO 平台算法 / BRAND 品牌硬规则 / OPS 运营话术；level: MUST 必达 / ON 生效中
CREATE TABLE preset_meta (
 preset_id VARCHAR(36) PRIMARY KEY REFERENCES presets(id),
 client_id VARCHAR(36) NOT NULL REFERENCES clients(id),
 category VARCHAR(20) NOT NULL DEFAULT '',
 recalls INTEGER NOT NULL DEFAULT 0,
 level VARCHAR(20) NOT NULL DEFAULT '',
 updated_at TIMESTAMP NOT NULL
);
CREATE INDEX idx_preset_meta_client ON preset_meta(client_id);

-- 热梗的热度与周环比（抖音热梗 TOP10 右侧的「9,820万 ▲12%」）：单独一张表，人工维护或以后接数据源
CREATE TABLE client_meme_heat (
 meme_id VARCHAR(36) PRIMARY KEY,
 client_id VARCHAR(36) NOT NULL REFERENCES clients(id),
 heat BIGINT NOT NULL DEFAULT 0,
 trend_pct DECIMAL(6,2) NOT NULL DEFAULT 0,
 updated_at TIMESTAMP NOT NULL
);
CREATE INDEX idx_client_meme_heat_client ON client_meme_heat(client_id);
-- 爆款选片：团队手工收录的爆款参考（标题、来源、热度、时长、品类、封面素材）；带货榜单数据源接入前只放人工收录
CREATE TABLE client_hot_picks (
 id VARCHAR(36) PRIMARY KEY,
 client_id VARCHAR(36) NOT NULL REFERENCES clients(id),
 title VARCHAR(100) NOT NULL,
 source VARCHAR(30) NOT NULL DEFAULT '',
 heat INTEGER NOT NULL DEFAULT 0,
 duration_sec INTEGER NOT NULL DEFAULT 0,
 category VARCHAR(30) NOT NULL DEFAULT '',
 cover_asset_id VARCHAR(36) REFERENCES assets(id),
 sample BOOLEAN NOT NULL DEFAULT FALSE,
 sort_order INTEGER NOT NULL DEFAULT 0,
 created_at TIMESTAMP NOT NULL
);
CREATE INDEX idx_client_hot_picks_client ON client_hot_picks(client_id);
