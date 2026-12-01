package com.shangzhen.workbench.reference;

import java.io.IOException;
import java.io.InputStream;

/** 链接导入参考片的下载 SPI（默认 HTTP 实现；测试可替换）。 */
public interface ReferenceDownloader {
    record Download(String name,String mime,InputStream in) {}
    /** 失败抛 IOException；请求本身无效抛 IllegalArgumentException。 */
    Download fetch(String url) throws IOException;
}
