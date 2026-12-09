-- 新建商品 SPU 时人工填写的档案：品牌、SPU 编号、品类、性别、条码、规格与价格、卖点与合规、发布设置
ALTER TABLE product_profiles ADD COLUMN spec_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE product_profiles ADD COLUMN spec_revision INTEGER NOT NULL DEFAULT 0;
