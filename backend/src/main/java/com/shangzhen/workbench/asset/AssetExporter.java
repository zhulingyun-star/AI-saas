package com.shangzhen.workbench.asset;

import java.io.IOException;
import java.nio.file.Path;
import java.util.List;

/** 素材导出 SPI。FILE 默认实现：单个直下，多个 zip；JIANYING 预留返回 501。 */
public interface AssetExporter {
    record Source(String id,String name,String mime,Path path) {}
    /** 导出产物：file 为实际文件；temporary 表示用后可删除。 */
    record Result(Path file,String filename,String mime,boolean temporary) {}
    String format();
    /** forceZip=true 时即使只有一个素材也打包 zip；产物写入 workDir。 */
    Result export(List<Source> sources,boolean forceZip,Path workDir) throws IOException;
}
