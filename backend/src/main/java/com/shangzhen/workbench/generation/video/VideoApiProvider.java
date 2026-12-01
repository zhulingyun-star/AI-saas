package com.shangzhen.workbench.generation.video;

import com.shangzhen.workbench.VideoApiClient;
import org.springframework.stereotype.Component;

/** 默认供应商：薄适配现有 VideoApiClient（提交/轮询/下载逻辑不变）。 */
@Component
public class VideoApiProvider implements VideoProvider {
    private final VideoApiClient client;
    public VideoApiProvider(VideoApiClient client){this.client=client;}
    public String model(){return client.model();}
    public boolean acceptsInlineImages(){return client.acceptsInlineImages();}
    public String defaultResolution(){return client.defaultResolution();}
    public String submit(Request r){return client.submit(r.prompt(),r.seconds(),r.references(),r.resolution(),r.ratio());}
    public Status status(String id){var s=client.status(id);return new Status(s.status(),s.progress(),s.error());}
    public byte[] download(String id){return client.download(id);}
}
