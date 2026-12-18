package com.scanny.service;

import com.scanny.exception.ApiException;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Service;

@Service
public class LocalDocumentStorageService implements DocumentStorageService {

    private static final Logger log = LoggerFactory.getLogger(LocalDocumentStorageService.class);

    private final Path rootDir;

    public LocalDocumentStorageService(
            @Value("${scanny.attachments.storage-dir:./data/attachments}") String storageDir) {
        this.rootDir = Paths.get(storageDir).toAbsolutePath().normalize();
    }

    @Override
    public void save(String storageKey, InputStream inputStream) {
        Path target = resolveSafe(storageKey);
        try {
            Files.createDirectories(target.getParent());
            Files.copy(inputStream, target, StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException ex) {
            log.error("Failed to store attachment at {}", storageKey, ex);
            throw new ApiException(500, "Failed to store uploaded file.");
        }
    }

    @Override
    public Resource load(String storageKey) {
        Path target = resolveSafe(storageKey);
        if (!Files.exists(target) || !Files.isRegularFile(target)) {
            throw new ApiException(404, "Attachment file is missing from storage.");
        }
        return new FileSystemResource(target);
    }

    @Override
    public void delete(String storageKey) {
        try {
            Path target = resolveSafe(storageKey);
            Files.deleteIfExists(target);
        } catch (IOException ex) {
            log.warn("Could not delete attachment file {}: {}", storageKey, ex.getMessage());
        }
    }

    private Path resolveSafe(String storageKey) {
        if (storageKey == null || storageKey.isBlank()) {
            throw new ApiException(400, "Invalid storage key.");
        }
        Path resolved = rootDir.resolve(storageKey).normalize();
        if (!resolved.startsWith(rootDir)) {
            throw new ApiException(400, "Invalid storage path.");
        }
        return resolved;
    }
}
