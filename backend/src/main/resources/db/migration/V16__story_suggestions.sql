-- 故事模式讨论优先：AI 每回合回复下面可以带 2 到 4 个「快捷回复」（点了就当用户发这句话），存成 JSON 字符串数组；旧消息为空。
-- 参考视频、这次的活动、纯净版、商品图规格放在 projects.config，每镜的画面文案、参考图、指定商品图放在 project_story_boards.shots_json，都不用改表。
ALTER TABLE project_story_messages ADD COLUMN suggestions_json TEXT;
