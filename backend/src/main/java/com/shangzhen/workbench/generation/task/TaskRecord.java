package com.shangzhen.workbench.generation.task;

import java.time.LocalDateTime;

/** async_tasks 行。 */
public record TaskRecord(String id,String clientId,String type,String status,int progress,String message,String creationId,
    int attempts,int maxAttempts,LocalDateTime nextRunAt,String errorCode,String errorMessage,String payloadJson,String resultJson,
    LocalDateTime createdAt,LocalDateTime updatedAt) {}
