package com.scanny.dto;

import com.scanny.entity.DocumentAttachment;
import java.time.Instant;

public final class AttachmentDtos {

    private AttachmentDtos() {}

    public record AttachmentResponse(
            String id,
            String entityType,
            String entityId,
            String docType,
            String fileName,
            String mimeType,
            long fileSize,
            String note,
            String uploadedBy,
            Instant createdAt
    ) {
        public static AttachmentResponse from(DocumentAttachment a) {
            return new AttachmentResponse(
                    a.getId(),
                    a.getEntityType().name(),
                    a.getEntityId(),
                    a.getDocType().name(),
                    a.getFileName(),
                    a.getMimeType(),
                    a.getFileSize(),
                    a.getNote(),
                    a.getUploadedBy(),
                    a.getCreatedAt()
            );
        }
    }
}
