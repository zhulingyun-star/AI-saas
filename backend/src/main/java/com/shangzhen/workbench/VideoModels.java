package com.shangzhen.workbench;

import java.util.*;

/**
 * 出片模型系列，建项目时选定，存在项目 config.videoFamily。
 * seedance-2.5：最长 30 秒，每次出片按实时价目表自动选最便宜的通道（见 {@link VideoPricing}）；
 * happy-wan：最长 45 秒，固定先 happy-wan-prime、失败改用 happy-wan。
 * 老项目没有 videoFamily，按 happy-wan 处理（2026-12-13 之前就是用它出片）。
 */
final class VideoModels {
    static final String SEEDANCE="seedance-2.5",WAN="happy-wan",DEFAULT=WAN;
    static final List<String> FAMILIES=List.of(SEEDANCE,WAN);

    static boolean valid(String family){return FAMILIES.contains(family);}
    static String family(Map<String,Object> config){Object f=config==null?null:config.get("videoFamily");return f instanceof String s&&valid(s)?s:DEFAULT;}
    static String family(Models.Project p){return family(p==null?null:p.config());}
    static int maxSeconds(String family){return WAN.equals(family)?45:30;}
    static int maxSeconds(Models.Project p){return maxSeconds(family(p));}
    /** 写剧本、选方向时可选的整档时长 */
    static List<Integer> durations(String family){return WAN.equals(family)?List.of(15,30,45):List.of(15,30);}
    static List<Integer> durations(Models.Project p){return durations(family(p));}
    static String label(String family){return WAN.equals(family)?"Happy Wan":"Seedance 2.5";}
    /** 由具体通道名反推系列（提交时校验时长用） */
    static String familyOfModel(String model){return model!=null&&model.toLowerCase(Locale.ROOT).contains("wan")?WAN:SEEDANCE;}
    static String durationText(String family){List<Integer> d=durations(family);StringBuilder b=new StringBuilder();for(int i=0;i<d.size();i++){if(i>0)b.append(i==d.size()-1?" 或 ":"、");b.append(d.get(i));}return b+" 秒";}
}
