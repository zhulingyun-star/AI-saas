package com.shangzhen.workbench;

import org.junit.jupiter.api.*;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.web.client.HttpClientErrorException;
import java.nio.charset.StandardCharsets;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

/** 出片模型路由：先 happy-wan-prime，拒绝受理或生成失败就改用 happy-wan；额度不足、结果不确定时不换。全部是模拟供应商，不真出片。 */
@SpringBootTest(properties={"spring.datasource.url=jdbc:h2:mem:video-route;MODE=PostgreSQL;DB_CLOSE_DELAY=-1;DATABASE_TO_LOWER=TRUE","app.storage=./target/video-route-media","app.worker-delay=3600000"})
class VideoRouteTest {
 @Autowired Store s;@Autowired ProjectService projects;@Autowired JobWorker worker;
 @MockitoBean VideoApiClient video;@MockitoBean ProductAnalysisService images;@MockitoBean OssReferenceService oss;
 static final String PRIME="happy-wan-prime",WAN="happy-wan";
 String c,a;
 @BeforeEach void setup() throws Exception {
  c=Store.id();a=Store.id();s.db.update("INSERT INTO clients VALUES(?,?,?,?,?)",c,"admin","路由测试","商品",Store.now());
  s.db.update("INSERT INTO assets VALUES(?,?,?,?,?,?,?,?,?,?,?)",a,c,"image","PRODUCT","","","image/png",3,a+".png","{}",Store.now());
  when(video.enabled()).thenReturn(true);when(video.route(anyString(),anyString(),anyInt(),anyInt())).thenReturn(List.of(PRIME,WAN));when(video.model()).thenReturn(PRIME+"（失败改用 "+WAN+"）");
  when(images.readImage(any())).thenReturn(new byte[]{1,2,3});when(oss.enabled()).thenReturn(true);when(oss.publish(eq(c),any())).thenReturn("https://assets.example/f/x/1.jpg");
 }
 Models.Job queued(){var p=projects.create(c,"admin",new Models.ProjectInput("测试","","商品","抖音","细节演示",4,"已核对",true,List.of(new Models.Shot(4,"展示商品","",a,0,true)),Map.of("productAssetIds",List.of(a),"videoResolution","480p","generationPrompt","完整提示词"),0));return projects.submit(c,"admin",new Models.Submit(List.of(p.id()),"VIDEO_API")).get(0);}
 String col(String job,String column){return s.db.queryForObject("SELECT "+column+" FROM jobs WHERE id=?",String.class,job);}
 HttpClientErrorException http(HttpStatus status,String body){return HttpClientErrorException.create(status,status.getReasonPhrase(),null,body.getBytes(StandardCharsets.UTF_8),StandardCharsets.UTF_8);}

 @Test void rejectedPrimeFallsBackToWanAtSubmit(){
  var job=queued();
  when(video.submit(eq(PRIME),anyString(),anyInt(),anyList(),anyString(),anyString())).thenThrow(http(HttpStatus.NOT_FOUND,"{\"error\":{\"code\":\"model_not_found\"}}"));
  when(video.submit(eq(WAN),anyString(),anyInt(),anyList(),anyString(),anyString())).thenReturn("task-wan");
  worker.tick();
  assertThat(col(job.id(),"external_task_id")).isEqualTo("task-wan");
  assertThat(col(job.id(),"video_model")).isEqualTo(WAN);
  assertThat(col(job.id(),"video_tried")).isEqualTo(PRIME+","+WAN);
  assertThat(s.job(c,job.id()).message()).doesNotContain("失败").doesNotContain(PRIME);
 }

 @Test void failedGenerationRequeuesOnWanThenStops(){
  var job=queued();
  when(video.submit(eq(PRIME),anyString(),anyInt(),anyList(),anyString(),anyString())).thenReturn("task-prime");
  when(video.submit(eq(WAN),anyString(),anyInt(),anyList(),anyString(),anyString())).thenReturn("task-wan");
  worker.tick();
  assertThat(col(job.id(),"video_model")).isEqualTo(PRIME);
  when(video.status("task-prime")).thenReturn(new VideoApiClient.VideoStatus("failed",100,"bad"));
  worker.tick();
  assertThat(s.job(c,job.id()).status()).isEqualTo("QUEUED");
  assertThat(s.job(c,job.id()).message()).as("换通道对用户不可见").doesNotContain("失败").doesNotContain(PRIME).doesNotContain(WAN).contains("正在生成");
  worker.tick();
  assertThat(col(job.id(),"external_task_id")).isEqualTo("task-wan");
  assertThat(col(job.id(),"video_model")).isEqualTo(WAN);
  when(video.status("task-wan")).thenReturn(new VideoApiClient.VideoStatus("failed",100,"bad"));
  worker.tick();
  assertThat(s.job(c,job.id()).status()).isEqualTo("FAILED");
  verify(video,times(1)).submit(eq(PRIME),anyString(),anyInt(),anyList(),anyString(),anyString());
  verify(video,times(1)).submit(eq(WAN),anyString(),anyInt(),anyList(),anyString(),anyString());
 }

 @Test void quotaErrorDoesNotSwitchModel(){
  var job=queued();
  when(video.submit(eq(PRIME),anyString(),anyInt(),anyList(),anyString(),anyString())).thenThrow(http(HttpStatus.FORBIDDEN,"{\"error\":{\"message\":\"insufficient quota\"}}"));
  worker.tick();
  assertThat(s.job(c,job.id()).status()).isEqualTo("FAILED");
  verify(video,never()).submit(eq(WAN),anyString(),anyInt(),anyList(),anyString(),anyString());
 }
}
