-- B2 商品库：SPU + SKU 两级实体。仅增量，旧表保留。
CREATE TABLE spus(
  id VARCHAR(128) PRIMARY KEY,
  client_id VARCHAR(64) NOT NULL,
  name VARCHAR(150) NOT NULL,
  category VARCHAR(60) NOT NULL DEFAULT '',
  brand VARCHAR(100) NOT NULL DEFAULT '',
  shop VARCHAR(100) NOT NULL DEFAULT '',
  series_folder_id VARCHAR(36),
  facts_json TEXT NOT NULL,
  cover_asset_id VARCHAR(64),
  legacy_group_id VARCHAR(100),
  revision INTEGER NOT NULL DEFAULT 0,
  deleted_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL,
  updated_at TIMESTAMP NOT NULL
);
CREATE INDEX idx_spus_client ON spus(client_id,deleted_at,updated_at);
CREATE INDEX idx_spus_legacy ON spus(client_id,legacy_group_id);

CREATE TABLE products(
  id VARCHAR(128) PRIMARY KEY,
  client_id VARCHAR(64) NOT NULL,
  spu_id VARCHAR(128) NOT NULL REFERENCES spus(id),
  sku_code VARCHAR(160) NOT NULL,
  name VARCHAR(150) NOT NULL,
  spec_label VARCHAR(100) NOT NULL DEFAULT '',
  facts_json TEXT NOT NULL,
  cover_asset_id VARCHAR(64),
  completeness INTEGER NOT NULL DEFAULT 0,
  completeness_json TEXT,
  revision INTEGER NOT NULL DEFAULT 0,
  deleted_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL,
  updated_at TIMESTAMP NOT NULL,
  CONSTRAINT uq_products_sku UNIQUE(client_id,sku_code)
);
CREATE INDEX idx_products_spu ON products(spu_id);
CREATE INDEX idx_products_client ON products(client_id,deleted_at);
