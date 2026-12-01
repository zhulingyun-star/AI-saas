-- B2 商品解析档案（可挂 SPU 或 SKU）与版本；并将旧 group 回填为「1 SPU + 1 默认 SKU」。仅增量，旧表保留。
CREATE TABLE product_dossiers(
  owner_type VARCHAR(10) NOT NULL,
  owner_id VARCHAR(128) NOT NULL,
  client_id VARCHAR(64) NOT NULL,
  current_version INTEGER,
  draft_version INTEGER,
  status VARCHAR(20) NOT NULL,
  updated_at TIMESTAMP NOT NULL,
  PRIMARY KEY(owner_type,owner_id)
);
CREATE INDEX idx_dossiers_client ON product_dossiers(client_id);
CREATE TABLE product_dossier_versions(
  id VARCHAR(64) PRIMARY KEY,
  client_id VARCHAR(64) NOT NULL,
  owner_type VARCHAR(10) NOT NULL,
  owner_id VARCHAR(128) NOT NULL,
  version INTEGER NOT NULL,
  dimensions_json TEXT NOT NULL,
  status VARCHAR(20) NOT NULL,
  analyzer VARCHAR(100),
  approved_by VARCHAR(100),
  approved_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL,
  CONSTRAINT uq_dossier_version UNIQUE(owner_type,owner_id,version)
);

-- 回填（幂等）：旧 group（来自 product_profiles / product_analyses）→ SPU + 默认 SKU
INSERT INTO spus(id,client_id,name,category,brand,shop,series_folder_id,facts_json,cover_asset_id,legacy_group_id,revision,created_at,updated_at)
SELECT 'lg-spu-'||g.group_id, g.client_id,
  COALESCE((SELECT a.name FROM product_analyses pa JOIN assets a ON a.id=pa.anchor_id WHERE pa.client_id=g.client_id AND pa.group_id=g.group_id),g.group_id),
  '','','',
  (SELECT p.folder_id FROM product_profiles p WHERE p.client_id=g.client_id AND p.group_id=g.group_id),
  '{"sellingPoints":[],"bannedWords":[]}',
  (SELECT pa.anchor_id FROM product_analyses pa WHERE pa.client_id=g.client_id AND pa.group_id=g.group_id),
  g.group_id,0,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP
FROM (SELECT client_id,group_id FROM product_profiles UNION SELECT client_id,group_id FROM product_analyses) g
WHERE NOT EXISTS(SELECT 1 FROM spus s WHERE s.client_id=g.client_id AND s.legacy_group_id=g.group_id);

INSERT INTO products(id,client_id,spu_id,sku_code,name,spec_label,facts_json,cover_asset_id,completeness,revision,created_at,updated_at)
SELECT 'lg-sku-'||s.legacy_group_id, s.client_id, s.id, 'LG-'||s.legacy_group_id, s.name, '',
  '{"sellingPoints":[],"specs":[],"price":{"list":"0.00","promo":null},"bannedWords":[]}',
  s.cover_asset_id,0,0,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP
FROM spus s
WHERE s.legacy_group_id IS NOT NULL AND s.id=('lg-spu-'||s.legacy_group_id)
  AND NOT EXISTS(SELECT 1 FROM products p WHERE p.id='lg-sku-'||s.legacy_group_id);

-- 已完成且已核对的旧分析 → SKU 档案 v1(APPROVED)；未核对 → 待审核草稿 v1
INSERT INTO product_dossier_versions(id,client_id,owner_type,owner_id,version,dimensions_json,status,analyzer,approved_by,approved_at,created_at)
SELECT 'lg-dv-'||pa.group_id, pa.client_id,'SKU','lg-sku-'||pa.group_id,1,pa.result_json,
  CASE WHEN pr.reviewed_analysis_at IS NOT NULL THEN 'APPROVED' ELSE 'DRAFT' END,
  'legacy',NULL,CASE WHEN pr.reviewed_analysis_at IS NOT NULL THEN pa.analyzed_at END,CURRENT_TIMESTAMP
FROM product_analyses pa LEFT JOIN product_profiles pr ON pr.client_id=pa.client_id AND pr.group_id=pa.group_id
WHERE pa.status='COMPLETED' AND pa.result_json IS NOT NULL
  AND EXISTS(SELECT 1 FROM products p WHERE p.id='lg-sku-'||pa.group_id)
  AND NOT EXISTS(SELECT 1 FROM product_dossier_versions v WHERE v.id='lg-dv-'||pa.group_id);

INSERT INTO product_dossiers(owner_type,owner_id,client_id,current_version,draft_version,status,updated_at)
SELECT 'SKU','lg-sku-'||pa.group_id,pa.client_id,
  CASE WHEN pr.reviewed_analysis_at IS NOT NULL THEN 1 END,
  CASE WHEN pr.reviewed_analysis_at IS NULL THEN 1 END,
  CASE WHEN pr.reviewed_analysis_at IS NOT NULL THEN 'APPROVED' ELSE 'PENDING_REVIEW' END,
  CURRENT_TIMESTAMP
FROM product_analyses pa LEFT JOIN product_profiles pr ON pr.client_id=pa.client_id AND pr.group_id=pa.group_id
WHERE pa.status='COMPLETED' AND pa.result_json IS NOT NULL
  AND EXISTS(SELECT 1 FROM product_dossier_versions v WHERE v.id='lg-dv-'||pa.group_id)
  AND NOT EXISTS(SELECT 1 FROM product_dossiers d WHERE d.owner_type='SKU' AND d.owner_id='lg-sku-'||pa.group_id);
