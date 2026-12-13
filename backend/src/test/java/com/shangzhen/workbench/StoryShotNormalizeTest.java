package com.shangzhen.workbench;

import org.junit.jupiter.api.*;
import java.util.*;
import static org.assertj.core.api.Assertions.*;

/** AI 拆分镜的时长、分场小毛病由程序纠正（45 秒剧本常见：单镜超过 10 秒、总长差几秒、分场 id 写错） */
class StoryShotNormalizeTest {
    static AiService.StoryShotDraft shot(String scene,Integer d){return new AiService.StoryShotDraft(scene,d,"","","画面","","",List.of(),"","提示词");}
    static final Set<String> SCENES=new LinkedHashSet<>(List.of("s1","s2","s3","s4","s5"));

    @Test void clampsAndRebalancesToExactTotal(){
        var in=new AiService.StoryShotsDraft(List.of(shot("s1",12),shot("s2",12),shot("s3",12),shot("s4",6),shot("s5",3)));
        var out=AiService.normalizeShots(in,SCENES,45);
        assertThat(out.shots()).allSatisfy(x->assertThat(x.duration()).isBetween(StoryScripts.SHOT_MIN,StoryScripts.SHOT_MAX));
        assertThat(out.shots().stream().mapToInt(AiService.StoryShotDraft::duration).sum()).isEqualTo(45);
    }
    @Test void wrongSceneIdFollowsPreviousShot(){
        var in=new AiService.StoryShotsDraft(List.of(shot("s1",5),shot("场景2",5),shot("s3",5)));
        var out=AiService.normalizeShots(in,SCENES,15);
        assertThat(out.shots()).extracting(AiService.StoryShotDraft::sceneId).containsExactly("s1","s1","s3");
    }
    @Test void impossibleCountIsLeftForValidation(){
        var in=new AiService.StoryShotsDraft(List.of(shot("s1",15),shot("s2",15),shot("s3",15)));
        assertThat(AiService.normalizeShots(in,SCENES,45)).as("3 镜最多 30 秒，凑不出 45 秒，原样交给校验报错").isSameAs(in);
    }
}
