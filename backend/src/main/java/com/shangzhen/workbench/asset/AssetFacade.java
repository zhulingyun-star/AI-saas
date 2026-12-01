package com.shangzhen.workbench.asset;

import java.io.InputStream;
import java.nio.file.Path;
import java.util.Optional;

/** 其他模块访问资产库的唯一入口（backend.md：跨模块只调用 Facade）。 */
public interface AssetFacade {
    /** 素材基本信息与磁盘文件位置。 */
    record AssetFile(String id,String clientId,String name,String kind,String mime,long sizeBytes,Path path) {}
    /** 成片登记：成片完成后写入资产库（section=OUTPUT, library=PLATFORM）。文件须已在存储根目录下，以 storageName 指向。 */
    record OutputSpec(String clientId,String name,String mime,long sizeBytes,String storageName,String creator,
        String projectId,String projectName,String creationId,String creationMode,String spuId,String skuId,String shop) {}

    Optional<AssetFile> find(String clientId,String assetId);
    /** 登记一条成片素材，返回素材 id。 */
    String registerOutput(OutputSpec spec);
    /** 以流存入一个素材（如链接导入的参考片），返回素材 id。kind 为旧分类（REFERENCE/MODEL/…），落为生产资料。 */
    String store(String clientId,String user,String name,String kind,String mime,InputStream in,long maxBytes) throws java.io.IOException;
    /** 契约 Asset 视图。 */
    java.util.Map<String,Object> view(String clientId,String assetId);
    /** 是否被创作/项目/任务引用（删除保护）。 */
    boolean inUse(String clientId,String assetId);
}
