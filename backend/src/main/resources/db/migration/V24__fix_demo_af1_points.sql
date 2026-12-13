-- 演示数据纠错：Nike Air Force 1 '07 是皮革鞋面、橡胶杯底内置封闭式 Air 气垫，
-- 不是「翻毛皮拼接网布」「EVA 中底」。只改演示账号（guangyingyunceshi）自己的数据，别的客户不动。
UPDATE product_analyses SET result_json=REPLACE(REPLACE(result_json,'翻毛皮拼接网布','皮革鞋面'),'EVA 中底回弹缓震','橡胶杯底内置 Air 气垫')
 WHERE client_id IN (SELECT id FROM clients WHERE owner='guangyingyunceshi') AND result_json LIKE '%翻毛皮拼接网布%';
UPDATE product_profiles SET spec_json=REPLACE(REPLACE(spec_json,'翻毛皮拼接网布','皮革鞋面'),'EVA 中底回弹缓震','橡胶杯底内置 Air 气垫')
 WHERE client_id IN (SELECT id FROM clients WHERE owner='guangyingyunceshi') AND spec_json LIKE '%翻毛皮拼接网布%';
UPDATE projects SET facts=REPLACE(REPLACE(facts,'翻毛皮拼接网布','皮革鞋面'),'EVA 中底回弹缓震','橡胶杯底内置 Air 气垫')
 WHERE client_id IN (SELECT id FROM clients WHERE owner='guangyingyunceshi') AND facts LIKE '%翻毛皮拼接网布%';
UPDATE knowledge_qa_logs SET answer=REPLACE(answer,'AF1 中底为 EVA，不讲气垫科技；','AF1 ''07 鞋底内置封闭式 Air 气垫，可以讲缓震体验；')
 WHERE client_id IN (SELECT id FROM clients WHERE owner='guangyingyunceshi') AND answer LIKE '%AF1 中底为 EVA%';
