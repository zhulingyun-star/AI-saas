-- B3 资产库：素材元数据（成片/生产资料分区、收藏、导出状态）、导出记录、导出批次、资产文件夹。仅增量，不改旧表。
CREATE TABLE asset_library_meta(
  asset_id VARCHAR(64) PRIMARY KEY,
  client_id VARCHAR(64) NOT NULL,
  library VARCHAR(20) NOT NULL,
  section VARCHAR(20) NOT NULL,
  category VARCHAR(20),
  favorite BOOLEAN NOT NULL DEFAULT FALSE,
  spu_id VARCHAR(64),
  spu_name VARCHAR(200),
  sku_id VARCHAR(64),
  sku_name VARCHAR(200),
  sku_code VARCHAR(100),
  folder_id VARCHAR(64),
  shop VARCHAR(100),
  project_id VARCHAR(64),
  project_name VARCHAR(200),
  creation_id VARCHAR(64),
  creation_mode VARCHAR(20),
  creator VARCHAR(100),
  delivered_at TIMESTAMP,
  export_status VARCHAR(20) NOT NULL DEFAULT 'NOT_EXPORTED',
  exported_at TIMESTAMP,
  export_count INTEGER NOT NULL DEFAULT 0,
  tags_json TEXT,
  revision INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL,
  updated_at TIMESTAMP NOT NULL
);
CREATE INDEX idx_asset_meta_client ON asset_library_meta(client_id,section,library);
CREATE INDEX idx_asset_meta_spu ON asset_library_meta(client_id,spu_id);
CREATE INDEX idx_asset_meta_folder ON asset_library_meta(client_id,folder_id);

CREATE TABLE asset_exports(
  id VARCHAR(64) PRIMARY KEY,
  client_id VARCHAR(64) NOT NULL,
  asset_id VARCHAR(64) NOT NULL,
  format VARCHAR(20) NOT NULL,
  batch_id VARCHAR(64),
  exported_by VARCHAR(100) NOT NULL,
  exported_at TIMESTAMP NOT NULL
);
CREATE INDEX idx_asset_exports_asset ON asset_exports(client_id,asset_id);

CREATE TABLE asset_export_batches(
  id VARCHAR(64) PRIMARY KEY,
  client_id VARCHAR(64) NOT NULL,
  format VARCHAR(20) NOT NULL,
  status VARCHAR(20) NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0,
  ids_json TEXT NOT NULL,
  failed_json TEXT,
  zip_name VARCHAR(100),
  created_by VARCHAR(100) NOT NULL,
  created_at TIMESTAMP NOT NULL,
  updated_at TIMESTAMP NOT NULL
);

CREATE TABLE asset_folders(
  id VARCHAR(36) PRIMARY KEY,
  client_id VARCHAR(36) NOT NULL,
  parent_id VARCHAR(36),
  name VARCHAR(30) NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  revision INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL,
  UNIQUE(client_id,name)
);

-- 参考片解析：承接契约 §5；旧 reference_storyboards 保留，由默认解析器读取。
CREATE TABLE reference_analyses(
  id VARCHAR(64) PRIMARY KEY,
  client_id VARCHAR(64) NOT NULL,
  asset_id VARCHAR(64) NOT NULL,
  version INTEGER NOT NULL,
  status VARCHAR(20) NOT NULL,
  structure_json TEXT,
  style_json TEXT,
  error VARCHAR(500),
  analyzer VARCHAR(60),
  task_id VARCHAR(64),
  created_at TIMESTAMP NOT NULL,
  updated_at TIMESTAMP NOT NULL
);
CREATE INDEX idx_reference_analyses_asset ON reference_analyses(client_id,asset_id,version);
