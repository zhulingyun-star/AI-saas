package com.shangzhen.workbench;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.*;
import java.util.*;
import static org.assertj.core.api.Assertions.*;

/** Seedance 2.5 按价路由：用 2026-12-13 网关价目表（test/resources/megaviews-pricing-20261213.json）算价排序。 */
class VideoPricingTest {
    static VideoPricing pricing;
    @BeforeAll static void load() throws Exception {
        var json=new ObjectMapper();pricing=new VideoPricing(json,"","");
        pricing.use(json.readTree(VideoPricingTest.class.getResourceAsStream("/megaviews-pricing-20261213.json")));
    }
    List<String> order(String res,int sec,int refVideo){return pricing.rank(res,sec,refVideo).stream().map(VideoPricing.Quote::channel).toList();}
    double cheapest(String res,int sec){return pricing.rank(res,sec,0).get(0).price();}

    @Test void shortClipsPickPerSecondChannels(){
        assertThat(order("480p",4,0).get(0)).isEqualTo("seedance-2.5-m1");
        assertThat(cheapest("480p",4)).isCloseTo(0.80,within(0.001));
        assertThat(order("480p",15,0).subList(0,2)).containsExactly("seedance-2.5-m1","seedance-2.5-m6");
    }
    @Test void longClipsPickPerCallChannels(){
        assertThat(order("720p",15,0).get(0)).isEqualTo("T3-seedance-2.5");
        assertThat(cheapest("720p",30)).isCloseTo(3.8,within(0.001));
        assertThat(order("1080p",15,0).get(0)).isEqualTo("T4-seedance-2.5");
    }
    @Test void capabilitiesFilterChannels(){
        assertThat(order("720p",12,0)).as("T3 只能出 10/15/20/25/30 秒").doesNotContain("T3-seedance-2.5");
        assertThat(order("480p",15,0)).as("T3、T5 只有 720p").doesNotContain("T3-seedance-2.5","T5-seedance-2.5");
        assertThat(order("720p",15,5)).as("带参考视频时排除不收视频的 T3、T4").doesNotContain("T3-seedance-2.5","T4-seedance-2.5");
        assertThat(order("720p",31,0)).isEmpty();
    }
    @Test void submitNamesFollowChannelTable(){
        assertThat(VideoApiClient.submitName("T5-seedance-2.5","720p")).isEqualTo("T5-seedance-2.5");
        assertThat(VideoApiClient.submitName("T3-seedance-2.5","720p")).isEqualTo("T3-seedance-2.5-720p");
        assertThat(VideoApiClient.submitName("happy-wan-prime","480p")).isEqualTo("happy-wan-prime-480p");
        assertThat(VideoApiClient.submitName("seedance-2.5-m1-480p","720p")).isEqualTo("seedance-2.5-m1-720p");
    }
    @Test void familyLimits(){
        assertThat(VideoModels.maxSeconds(VideoModels.SEEDANCE)).isEqualTo(30);assertThat(VideoModels.maxSeconds(VideoModels.WAN)).isEqualTo(45);
        assertThat(VideoModels.durations(VideoModels.WAN)).containsExactly(15,30,45);assertThat(VideoModels.durations(VideoModels.SEEDANCE)).containsExactly(15,30);
        assertThat(VideoModels.family((Map<String,Object>)null)).isEqualTo(VideoModels.WAN);
    }
}
