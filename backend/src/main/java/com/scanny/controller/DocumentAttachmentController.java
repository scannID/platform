package com.scanny.controller;

import com.scanny.dto.AttachmentDtos;
import com.scanny.model.enums.AttachmentDocType;
import com.scanny.model.enums.AttachmentEntityType;
import com.scanny.service.DocumentAttachmentService;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import org.springframework.core.io.Resource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/attachments")
public class DocumentAttachmentController {

    private static final String ACCESS_KEY_HEADER = "X-Rent-Access-Key";

    private final DocumentAttachmentService attachmentService;

    public DocumentAttachmentController(DocumentAttachmentService attachmentService) {
        this.attachmentService = attachmentService;
    }

    @GetMapping
    public Map<String, List<AttachmentDtos.AttachmentResponse>> list(
            @RequestParam AttachmentEntityType entityType,
            @RequestParam String entityId,
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey) {
        return Map.of("items", attachmentService.list(entityType, entityId, jwt, accessKey));
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public AttachmentDtos.AttachmentResponse upload(
            @RequestParam AttachmentEntityType entityType,
            @RequestParam String entityId,
            @RequestParam(defaultValue = "OTHER") AttachmentDocType docType,
            @RequestParam(required = false) String note,
            @RequestParam("file") MultipartFile file,
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey) {
        return attachmentService.upload(entityType, entityId, docType, note, file, jwt, accessKey);
    }

    @GetMapping("/{id}/download")
    public ResponseEntity<Resource> download(
            @PathVariable String id,
            @RequestParam(defaultValue = "false") boolean download,
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey) {
        var result = attachmentService.download(id, jwt, accessKey);
        var meta = result.metadata();
        ContentDisposition disposition = (download ? ContentDisposition.attachment() : ContentDisposition.inline())
                .filename(meta.getFileName(), StandardCharsets.UTF_8)
                .build();

        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .header("X-Content-Type-Options", "nosniff")
                .contentType(MediaType.parseMediaType(meta.getMimeType()))
                .contentLength(meta.getFileSize())
                .body(result.resource());
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(
            @PathVariable String id,
            @AuthenticationPrincipal Jwt jwt,
            @RequestHeader(value = ACCESS_KEY_HEADER, required = false) String accessKey) {
        attachmentService.delete(id, jwt, accessKey);
    }
}
