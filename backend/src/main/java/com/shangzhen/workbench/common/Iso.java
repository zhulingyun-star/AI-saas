package com.shangzhen.workbench.common;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Timestamp;
import java.time.LocalDateTime;

/** 契约格式化：时间 ISO-8601 UTC，金额十进制字符串。 */
public final class Iso {
    private Iso(){}
    public static String time(Timestamp t){return t==null?null:t.toLocalDateTime().toString()+"Z";}
    public static String time(LocalDateTime t){return t==null?null:t+"Z";}
    public static String money(BigDecimal v){return v==null?null:v.setScale(2,RoundingMode.HALF_UP).toPlainString();}
}
