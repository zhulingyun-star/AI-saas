package com.shangzhen.workbench;

import java.util.*;

/**
 * 视频收尾要不要引导下单（项目 config.closing，建项目后在「出片参数」里选）。
 * AI：交给 AI 按这条视频的目的判断（默认）；CTA：最后一镜必须引导下单；NONE：不出现购买话术，以商品印象收尾。
 * 不管哪种都不编造价格和活动，价格只能来自用户填的活动。
 */
final class Closing {
    static final String AI="AI",CTA="CTA",NONE="NONE";
    static final List<String> ALL=List.of(AI,CTA,NONE);

    static String of(Map<String,Object> config){Object v=config==null?null:config.get("closing");return v instanceof String s&&ALL.contains(s)?s:AI;}
    static String of(Models.Project p){return of(p==null?null:p.config());}

    /** settings 接口用：写进 config，值不对就报错 */
    static void apply(Map<String,Object> config,String value){
        if(value==null) return;
        if(!ALL.contains(value)) throw Store.bad("收尾只能选：交给 AI 判断、引导下单、不引导");
        config.put("closing",value);
    }

    /** 拼进写分镜 / 写剧本提示词的收尾规则 */
    static String rule(String closing){
        return switch(closing){
            case CTA -> "收尾：最后一镜必须明确引导下单（台词或画面文案里写清怎么买，例如“点下方链接”“戳购物车”），只引导动作，不编造价格、库存和活动；输入里有活动（promo）时可以照原文说。";
            case NONE -> "收尾：这条视频不做购买引导，最后一镜不要出现“下单、购买、链接、购物车、抢”这类话术，用商品画面或一句态度收住。";
            default -> "收尾：自己判断这条视频需不需要引导下单——投流带货、有活动时通常需要，最后一镜写清怎么买（不编造价格、库存和活动）；纯种草、剧情铺垫类可以不引导，用商品画面收住。";
        };
    }
}
