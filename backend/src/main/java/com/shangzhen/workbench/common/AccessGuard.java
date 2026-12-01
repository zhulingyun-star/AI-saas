package com.shangzhen.workbench.common;

import com.shangzhen.workbench.Store;
import org.springframework.stereotype.Component;

/** 品牌方访问校验：无权或不存在统一 404。新模块通过它而不是直接用 Store.access。 */
@Component
public class AccessGuard {
    private final Store store;
    public AccessGuard(Store store){this.store=store;}
    public void check(String client,String user){store.access(client,user);}
}
