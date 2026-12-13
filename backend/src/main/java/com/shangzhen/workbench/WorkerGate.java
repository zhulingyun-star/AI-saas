package com.shangzhen.workbench;

import java.nio.file.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.SpringApplication;
import org.springframework.context.ApplicationContext;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * 蓝绿热更新用的后台任务闸门。
 * <ul>
 * <li>排空：{@code app.drain-file} 指向的文件一出现，本实例不再领新任务（出片、商品分析、拆参考视频、复刻文案、每日建议），
 * 新任务留在队列里由另一个实例领。文件内容写 {@code exit} 时，手上的任务做完后自己正常退出；
 * 其他内容（如 {@code pause}）只停领不退出——发布脚本先暂停旧实例，新实例确认能用、流量切过去后才让它退出。</li>
 * <li>{@code app.worker.recover-on-start=false}：启动时不把 RUNNING 的任务判为中断——蓝绿交接时那些任务正由旧实例在做。</li>
 * </ul>
 * 两项都不配时行为与以前一样。
 */
@Component
public class WorkerGate {
    /** 手上有没有正在做的后台任务。 */
    public interface Busy { boolean busy(); }

    private static final org.slf4j.Logger log=org.slf4j.LoggerFactory.getLogger(WorkerGate.class);
    private final Path drainFile;
    private final boolean recoverOnStart;
    private final ApplicationContext context;
    private volatile boolean exiting;

    public WorkerGate(@Value("${app.drain-file:}") String drainFile,@Value("${app.worker.recover-on-start:true}") boolean recoverOnStart,ApplicationContext context) {
        this.drainFile=drainFile.isBlank()?null:Path.of(drainFile);this.recoverOnStart=recoverOnStart;this.context=context;
    }

    /** 正在排空：不要再领新任务。 */
    public boolean draining() {return drainFile!=null&&Files.exists(drainFile);}

    /** 启动时是否把 RUNNING 的任务判为中断。 */
    public boolean recoverOnStart() {return recoverOnStart;}

    private boolean exitRequested() {
        try {return Files.readString(drainFile).trim().equals("exit");} catch(java.io.IOException e) {return false;}
    }

    static boolean draining(WorkerGate gate) {return gate!=null&&gate.draining();}
    static boolean recoverOnStart(WorkerGate gate) {return gate==null||gate.recoverOnStart();}

    /** 排空中且手上没活了，就正常退出（exit 0，systemd 不会拉起）；HTTP 请求由 server.shutdown=graceful 等完。 */
    @Scheduled(fixedDelayString="${app.drain-check-delay:2000}")
    public void exitWhenDrained() {
        if(exiting||!draining()||!exitRequested()) return;
        for(Busy b:context.getBeansOfType(Busy.class).values()) if(b.busy()) return;
        exiting=true;
        log.info("排空完成：手上没有后台任务，本实例退出");
        Thread t=new Thread(()->System.exit(SpringApplication.exit(context,()->0)),"drain-exit");
        t.setDaemon(false);t.start();
    }
}
