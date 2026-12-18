package com.scanny.service;

import java.io.InputStream;
import org.springframework.core.io.Resource;

/**
 * Abstraction for binary document storage (local disk in dev, S3/R2 in prod).
 */
public interface DocumentStorageService {

    /**
     * Persists the bytes from {@code inputStream} under {@code storageKey}.
     */
    void save(String storageKey, InputStream inputStream);

    /**
     * Loads a previously stored object as a Spring {@link Resource}.
     */
    Resource load(String storageKey);

    /**
     * Deletes the stored object if it exists (idempotent).
     */
    void delete(String storageKey);
}
