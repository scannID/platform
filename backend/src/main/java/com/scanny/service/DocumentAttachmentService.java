package com.scanny.service;

import com.scanny.dto.AttachmentDtos;
import com.scanny.entity.DocumentAttachment;
import com.scanny.entity.Order;
import com.scanny.entity.PurchaseOrder;
import com.scanny.entity.RentAccount;
import com.scanny.entity.RentExpense;
import com.scanny.entity.RentLease;
import com.scanny.entity.RentProperty;
import com.scanny.entity.Supplier;
import com.scanny.exception.ApiException;
import com.scanny.model.enums.AttachmentDocType;
import com.scanny.model.enums.AttachmentEntityType;
import com.scanny.repository.DocumentAttachmentRepository;
import com.scanny.repository.OrderRepository;
import com.scanny.repository.PurchaseOrderRepository;
import com.scanny.repository.RentExpenseRepository;
import com.scanny.repository.RentLeaseRepository;
import com.scanny.repository.SupplierRepository;
import com.scanny.security.MerchantAccessService;
import java.io.IOException;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

@Service
public class DocumentAttachmentService {

    private static final Set<String> ALLOWED_MIME_TYPES = Set.of(
            "application/pdf",
            "image/png",
            "image/jpeg",
            "image/webp",
            "text/csv",
            "text/plain",
            "application/vnd.ms-excel",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "application/msword",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    );

    private final DocumentAttachmentRepository attachmentRepository;
    private final DocumentStorageService storageService;
    private final MerchantAccessService merchantAccessService;
    private final PurchaseOrderRepository purchaseOrderRepository;
    private final SupplierRepository supplierRepository;
    private final OrderRepository orderRepository;
    private final RentLeaseRepository rentLeaseRepository;
    private final RentExpenseRepository rentExpenseRepository;
    private final RentAccountService rentAccountService;
    private final RentPropertyService rentPropertyService;
    private final long maxBytes;

    public DocumentAttachmentService(
            DocumentAttachmentRepository attachmentRepository,
            DocumentStorageService storageService,
            MerchantAccessService merchantAccessService,
            PurchaseOrderRepository purchaseOrderRepository,
            SupplierRepository supplierRepository,
            OrderRepository orderRepository,
            RentLeaseRepository rentLeaseRepository,
            RentExpenseRepository rentExpenseRepository,
            RentAccountService rentAccountService,
            RentPropertyService rentPropertyService,
            @Value("${scanny.attachments.max-bytes:10485760}") long maxBytes) {
        this.attachmentRepository = attachmentRepository;
        this.storageService = storageService;
        this.merchantAccessService = merchantAccessService;
        this.purchaseOrderRepository = purchaseOrderRepository;
        this.supplierRepository = supplierRepository;
        this.orderRepository = orderRepository;
        this.rentLeaseRepository = rentLeaseRepository;
        this.rentExpenseRepository = rentExpenseRepository;
        this.rentAccountService = rentAccountService;
        this.rentPropertyService = rentPropertyService;
        this.maxBytes = maxBytes;
    }

    public record DownloadedAttachment(DocumentAttachment metadata, Resource resource) {}

    @Transactional(readOnly = true)
    public List<AttachmentDtos.AttachmentResponse> list(
            AttachmentEntityType entityType,
            String entityId,
            Jwt jwt,
            String rentAccessKey) {
        authorizeEntity(entityType, entityId, false, jwt, rentAccessKey);
        return attachmentRepository
                .findByEntityTypeAndEntityIdOrderByCreatedAtDesc(entityType, entityId)
                .stream()
                .map(AttachmentDtos.AttachmentResponse::from)
                .toList();
    }

    @Transactional
    public AttachmentDtos.AttachmentResponse upload(
            AttachmentEntityType entityType,
            String entityId,
            AttachmentDocType docType,
            String note,
            MultipartFile file,
            Jwt jwt,
            String rentAccessKey) {
        String actor = authorizeEntity(entityType, entityId, true, jwt, rentAccessKey);

        if (file == null || file.isEmpty()) {
            throw new ApiException(400, "Please choose a file to upload.");
        }
        if (file.getSize() > maxBytes) {
            throw new ApiException(400, "File exceeds the maximum allowed size of " + (maxBytes / (1024 * 1024)) + " MB.");
        }

        String originalName = sanitizeFileName(file.getOriginalFilename());
        String mimeType = resolveMimeType(file.getContentType(), originalName);
        if (!ALLOWED_MIME_TYPES.contains(mimeType)) {
            throw new ApiException(400, "Unsupported file type: " + mimeType + ". Upload PDF, image, CSV, Excel, or Word files.");
        }

        String id = UUID.randomUUID().toString();
        String ext = extractExtension(originalName);
        String storageKey = entityType.name().toLowerCase(Locale.ROOT)
                + "/" + sanitizePathSegment(entityId)
                + "/" + id + ext;

        try (var in = file.getInputStream()) {
            storageService.save(storageKey, in);
        } catch (IOException ex) {
            throw new ApiException(500, "Failed to read uploaded file.");
        }

        DocumentAttachment entity = new DocumentAttachment();
        entity.setId(id);
        entity.setEntityType(entityType);
        entity.setEntityId(entityId);
        entity.setDocType(docType != null ? docType : AttachmentDocType.OTHER);
        entity.setFileName(originalName);
        entity.setMimeType(mimeType);
        entity.setFileSize(file.getSize());
        entity.setStorageKey(storageKey);
        entity.setNote(note != null && !note.isBlank() ? note.trim().substring(0, Math.min(note.trim().length(), 500)) : null);
        entity.setUploadedBy(actor);
        entity.setCreatedAt(Instant.now());

        return AttachmentDtos.AttachmentResponse.from(attachmentRepository.save(entity));
    }

    @Transactional(readOnly = true)
    public DownloadedAttachment download(String attachmentId, Jwt jwt, String rentAccessKey) {
        DocumentAttachment attachment = attachmentRepository.findById(attachmentId)
                .orElseThrow(() -> new ApiException(404, "Attachment not found."));
        authorizeEntity(attachment.getEntityType(), attachment.getEntityId(), false, jwt, rentAccessKey);
        Resource resource = storageService.load(attachment.getStorageKey());
        return new DownloadedAttachment(attachment, resource);
    }

    @Transactional
    public void delete(String attachmentId, Jwt jwt, String rentAccessKey) {
        DocumentAttachment attachment = attachmentRepository.findById(attachmentId)
                .orElseThrow(() -> new ApiException(404, "Attachment not found."));
        authorizeEntity(attachment.getEntityType(), attachment.getEntityId(), true, jwt, rentAccessKey);
        String key = attachment.getStorageKey();
        attachmentRepository.delete(attachment);
        storageService.delete(key);
    }

    // ── Access Control (reuses existing entity ownership rules) ───────────────

    private String authorizeEntity(
            AttachmentEntityType entityType,
            String entityId,
            boolean requireWrite,
            Jwt jwt,
            String rentAccessKey) {
        if (entityId == null || entityId.isBlank()) {
            throw new ApiException(400, "entityId is required.");
        }

        return switch (entityType) {
            case PURCHASE_ORDER -> {
                PurchaseOrder po = purchaseOrderRepository.findById(entityId)
                        .orElseThrow(() -> new ApiException(404, "Purchase order not found."));
                merchantAccessService.requireOwnedBusiness(po.getBusiness().getId());
                yield resolveActorName(jwt, null);
            }
            case SUPPLIER -> {
                Supplier supplier = supplierRepository.findById(entityId)
                        .orElseThrow(() -> new ApiException(404, "Supplier not found."));
                merchantAccessService.requireOwnedBusiness(supplier.getBusiness().getId());
                yield resolveActorName(jwt, null);
            }
            case ORDER -> {
                Order order = orderRepository.findById(entityId)
                        .orElseThrow(() -> new ApiException(404, "Order not found."));
                merchantAccessService.requireOwnedBusiness(order.getBusiness().getId());
                yield resolveActorName(jwt, null);
            }
            case RENT_LEASE -> {
                RentLease lease = rentLeaseRepository.findById(entityId)
                        .orElseThrow(() -> new ApiException(404, "Lease not found."));
                RentProperty property = lease.getUnit().getProperty();
                yield authorizeRentProperty(property, requireWrite, jwt, rentAccessKey);
            }
            case RENT_EXPENSE -> {
                RentExpense expense = rentExpenseRepository.findById(entityId)
                        .orElseThrow(() -> new ApiException(404, "Expense not found."));
                RentProperty property = rentPropertyService.requireProperty(expense.getPropertyId());
                yield authorizeRentProperty(property, requireWrite, jwt, rentAccessKey);
            }
        };
    }

    private String authorizeRentProperty(
            RentProperty property,
            boolean requireWrite,
            Jwt jwt,
            String rentAccessKey) {
        if (merchantAccessService.isAdmin()) {
            return resolveActorName(jwt, null);
        }
        RentAccount account = resolveRentAccount(jwt, rentAccessKey);
        if (requireWrite) {
            rentPropertyService.requireManagerAccess(account, property);
        } else {
            rentPropertyService.requireAnyAccess(account, property);
        }
        return resolveActorName(jwt, account);
    }

    private RentAccount resolveRentAccount(Jwt jwt, String accessKey) {
        if (jwt != null) {
            return rentAccountService.handleLogin(jwt);
        }
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof RentAccount account) {
            return account;
        }
        if (accessKey != null && !accessKey.isBlank()) {
            return rentAccountService.requireByAccessKey(accessKey);
        }
        throw new ApiException(401, "Authentication required.");
    }

    private String resolveActorName(Jwt jwt, RentAccount rentAccount) {
        if (jwt != null) {
            String email = jwt.getClaimAsString("email");
            if (email != null && !email.isBlank()) return email;
            String username = jwt.getClaimAsString("preferred_username");
            if (username != null && !username.isBlank()) return username;
            if (jwt.getSubject() != null && !jwt.getSubject().isBlank()) return jwt.getSubject();
        }
        if (rentAccount != null) {
            if (rentAccount.getEmail() != null && !rentAccount.getEmail().isBlank()) return rentAccount.getEmail();
            if (rentAccount.getName() != null && !rentAccount.getName().isBlank()) return rentAccount.getName();
        }
        return "system";
    }

    // ── File Helpers ──────────────────────────────────────────────────────────

    private static String sanitizeFileName(String raw) {
        if (raw == null || raw.isBlank()) return "document";
        String base = raw.replace("\\", "/");
        int slash = base.lastIndexOf('/');
        if (slash >= 0) base = base.substring(slash + 1);
        base = base.replaceAll("[^a-zA-Z0-9._\\- ]", "_").trim();
        if (base.isEmpty()) base = "document";
        return base.length() > 200 ? base.substring(0, 200) : base;
    }

    private static String sanitizePathSegment(String raw) {
        return raw.replaceAll("[^a-zA-Z0-9._\\-]", "_");
    }

    private static String extractExtension(String fileName) {
        int dot = fileName.lastIndexOf('.');
        if (dot <= 0 || dot == fileName.length() - 1) return "";
        String ext = fileName.substring(dot).toLowerCase(Locale.ROOT);
        return ext.length() <= 10 ? ext : "";
    }

    private static String resolveMimeType(String contentType, String fileName) {
        if (contentType != null && !contentType.isBlank() && !contentType.equalsIgnoreCase("application/octet-stream")) {
            int semi = contentType.indexOf(';');
            return (semi >= 0 ? contentType.substring(0, semi) : contentType).trim().toLowerCase(Locale.ROOT);
        }
        String lower = fileName.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".pdf")) return "application/pdf";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".csv")) return "text/csv";
        if (lower.endsWith(".xlsx")) return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
        if (lower.endsWith(".xls")) return "application/vnd.ms-excel";
        if (lower.endsWith(".docx")) return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
        if (lower.endsWith(".doc")) return "application/msword";
        return contentType != null ? contentType.toLowerCase(Locale.ROOT) : "application/octet-stream";
    }
}
