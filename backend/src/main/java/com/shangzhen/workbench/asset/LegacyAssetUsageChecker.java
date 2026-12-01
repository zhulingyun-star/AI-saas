package com.shangzhen.workbench.asset;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** 旧数据引用检查：作品(projects)的镜头/配置与制作任务(jobs)快照里出现该素材 id 即视为被引用。 */
@Component
class LegacyAssetUsageChecker implements AssetUsageChecker {
    private final JdbcTemplate db;
    LegacyAssetUsageChecker(JdbcTemplate db){this.db=db;}
    public boolean inUse(String client,String assetId){
        String like="%\""+assetId+"\"%";
        return db.queryForObject("SELECT COUNT(*) FROM projects WHERE client_id=? AND (shots LIKE ? OR config LIKE ?)",Integer.class,client,like,like)>0
            ||db.queryForObject("SELECT COUNT(*) FROM jobs WHERE client_id=? AND snapshot LIKE ?",Integer.class,client,like)>0;
    }
}
