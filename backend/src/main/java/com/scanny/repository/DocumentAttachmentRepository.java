package com.scanny.repository;

import com.scanny.entity.DocumentAttachment;
import com.scanny.model.enums.AttachmentEntityType;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

@Repository
public interface DocumentAttachmentRepository extends JpaRepository<DocumentAttachment, String> {

    List<DocumentAttachment> findByEntityTypeAndEntityIdOrderByCreatedAtDesc(
            AttachmentEntityType entityType, String entityId);

    long countByEntityTypeAndEntityId(AttachmentEntityType entityType, String entityId);
}
