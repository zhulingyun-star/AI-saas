package com.shangzhen.workbench.asset;

import com.shangzhen.workbench.common.ApiException;
import org.springframework.stereotype.Component;
import java.nio.file.Path;
import java.util.List;

/** 剪映工程导出：预留，调用即 501 FEATURE_RESERVED。 */
@Component
class JianyingAssetExporter implements AssetExporter {
    public String format(){return "JIANYING";}
    public Result export(List<Source> sources,boolean forceZip,Path workDir){throw ApiException.reserved("剪映工程导出暂未开放");}
}
