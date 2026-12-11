-- V19 预设功能持久化：资产收藏、知识库（原文档/问答/接口密钥）、费用流水与免确认额度
-- 只新增表，不动 V1–V18 的既有结构；兼容 H2（PostgreSQL 模式）与 PostgreSQL 16。
CREATE TABLE asset_favorites (
 client_id VARCHAR(36) NOT NULL REFERENCES clients(id),
 asset_id VARCHAR(36) NOT NULL REFERENCES assets(id),
 created_by VARCHAR(100) NOT NULL,
 created_at TIMESTAMP NOT NULL,
 PRIMARY KEY (client_id, asset_id)
);
CREATE TABLE knowledge_documents (
 id VARCHAR(36) PRIMARY KEY,
 client_id VARCHAR(36) NOT NULL REFERENCES clients(id),
 name VARCHAR(200) NOT NULL,
 content TEXT NOT NULL,
 size_bytes BIGINT NOT NULL DEFAULT 0,
 created_by VARCHAR(100) NOT NULL,
 created_at TIMESTAMP NOT NULL
);
CREATE INDEX idx_knowledge_documents_client ON knowledge_documents(client_id);
CREATE TABLE knowledge_qa_logs (
 id VARCHAR(36) PRIMARY KEY,
 client_id VARCHAR(36) NOT NULL REFERENCES clients(id),
 question TEXT NOT NULL,
 answer TEXT NOT NULL,
 hits INTEGER NOT NULL DEFAULT 0,
 elapsed_ms INTEGER NOT NULL DEFAULT 0,
 created_by VARCHAR(100) NOT NULL,
 created_at TIMESTAMP NOT NULL
);
CREATE INDEX idx_knowledge_qa_client ON knowledge_qa_logs(client_id);
CREATE TABLE client_api_keys (
 id VARCHAR(36) PRIMARY KEY,
 client_id VARCHAR(36) NOT NULL REFERENCES clients(id),
 name VARCHAR(100) NOT NULL,
 key_prefix VARCHAR(16) NOT NULL,
 key_hash VARCHAR(128) NOT NULL,
 created_at TIMESTAMP NOT NULL,
 last_used_at TIMESTAMP
);
CREATE INDEX idx_client_api_keys_client ON client_api_keys(client_id);
CREATE TABLE usage_records (
 id VARCHAR(36) PRIMARY KEY,
 client_id VARCHAR(36) NOT NULL REFERENCES clients(id),
 kind VARCHAR(32) NOT NULL,
 label VARCHAR(200) NOT NULL,
 points INTEGER NOT NULL DEFAULT 0,
 created_by VARCHAR(100) NOT NULL,
 created_at TIMESTAMP NOT NULL
);
CREATE INDEX idx_usage_records_client ON usage_records(client_id);
CREATE TABLE client_billing_settings (
 client_id VARCHAR(36) PRIMARY KEY REFERENCES clients(id),
 free_confirm_limit INTEGER NOT NULL DEFAULT 500,
 updated_at TIMESTAMP NOT NULL
);