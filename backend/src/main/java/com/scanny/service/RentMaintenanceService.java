package com.scanny.service;

import com.scanny.dto.RentDtos;
import com.scanny.entity.RentMaintenanceRequest;
import com.scanny.entity.RentProperty;
import com.scanny.entity.RentTenant;
import com.scanny.entity.RentUnit;
import com.scanny.exception.ApiException;
import com.scanny.repository.RentMaintenanceRepository;
import com.scanny.repository.RentPropertyRepository;
import com.scanny.repository.RentTenantRepository;
import com.scanny.repository.RentUnitRepository;
import com.scanny.util.PhoneCanonical;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Tenant maintenance requests submitted via QR pay tokens.
 * Kept separate from {@link RentPaymentService} payment flow.
 */
@Service
public class RentMaintenanceService {

    private final RentMaintenanceRepository maintenanceRepository;
    private final RentPropertyRepository propertyRepository;
    private final RentUnitRepository unitRepository;
    private final RentTenantRepository tenantRepository;

    public RentMaintenanceService(
            RentMaintenanceRepository maintenanceRepository,
            RentPropertyRepository propertyRepository,
            RentUnitRepository unitRepository,
            RentTenantRepository tenantRepository) {
        this.maintenanceRepository = maintenanceRepository;
        this.propertyRepository = propertyRepository;
        this.unitRepository = unitRepository;
        this.tenantRepository = tenantRepository;
    }

    @Transactional
    public RentDtos.MaintenanceRequest submitMaintenanceRequest(
            String token, RentDtos.SubmitMaintenanceRequest req) {
        ResolvedToken resolved = resolveToken(token, true);

        RentMaintenanceRequest r = new RentMaintenanceRequest();
        r.setId(UUID.randomUUID().toString());
        r.setProperty(resolved.property());
        r.setUnit(resolved.unit());
        r.setTenant(resolved.tenant());
        String name = req.tenantName();
        String phone = req.tenantPhone();
        if (resolved.tenant() != null) {
            if (name == null || name.isBlank()) name = resolved.tenant().getName();
            if (phone == null || phone.isBlank()) phone = resolved.tenant().getPhone();
        }
        r.setTenantName(name);
        r.setTenantPhone(phone);
        r.setTitle(req.title());
        r.setDescription(req.description());
        r.setPriority(req.priority() != null && !req.priority().isBlank()
                ? req.priority().toUpperCase() : "NORMAL");
        r.setStatus("OPEN");
        r.setSubmittedAt(Instant.now());
        r.setCreatedBy("tenant");
        maintenanceRepository.save(r);
        return RentDtos.MaintenanceRequest.from(
                maintenanceRepository.findByIdWithDetails(r.getId()).orElse(r));
    }

    @Transactional(readOnly = true)
    public List<RentDtos.MaintenanceRequest> listMaintenanceByToken(String token) {
        ResolvedToken resolved = resolveToken(token, false);
        if (resolved == null) {
            return List.of();
        }
        // Property QR has no tenancy — never dump every unit's tickets to a public scanner.
        if (resolved.unit() == null) {
            return List.of();
        }
        RentTenant scope = resolved.tenant();
        if (scope == null) {
            // Vacant unit QR: previous tenants' tickets stay on the manager board only.
            return List.of();
        }
        return maintenanceRepository.findByUnitIdOrderBySubmittedAtDesc(resolved.unit().getId())
                .stream()
                .filter(r -> !"CLOSED".equalsIgnoreCase(r.getStatus()))
                .filter(r -> belongsToTenancy(r, scope))
                .map(RentDtos.MaintenanceRequest::from)
                .toList();
    }

    /**
     * Tenant-facing visibility: prefer FK match. Legacy rows without
     * {@code tenant_id} only surface when the phone matches the current tenant
     * (same person continuing). Otherwise they stay on the manager board only.
     */
    private static boolean belongsToTenancy(RentMaintenanceRequest r, RentTenant scope) {
        if (r.getTenant() != null) {
            return Objects.equals(r.getTenant().getId(), scope.getId());
        }
        return PhoneCanonical.sameNumber(scope.getPhone(), r.getTenantPhone());
    }

    /** Manager dashboard: list open / in-progress / resolved requests (closed ones are deleted). */
    @Transactional(readOnly = true)
    public List<RentDtos.MaintenanceRequest> listForProperty(String propertyId) {
        return maintenanceRepository.findByPropertyIdOrderBySubmittedAtDesc(propertyId)
                .stream()
                .filter(r -> !"CLOSED".equalsIgnoreCase(r.getStatus()))
                .map(RentDtos.MaintenanceRequest::from)
                .toList();
    }

    /** Manager dashboard: update request status (OPEN → IN_PROGRESS → RESOLVED). CLOSED deletes the row. */
    @Transactional
    public RentDtos.MaintenanceRequest updateStatus(String propertyId, String requestId, String status) {
        return update(propertyId, requestId, status, null, null, null, null);
    }

    /**
     * Manager dashboard / kanban: partial update of a maintenance request.
     * Every argument is optional (null = no change); at least one must be provided.
     * A blank {@code assigneeName} / {@code assigneePhone} clears that field.
     * An assigned person requires both name and phone (tenant contact).
     * Setting status to {@code CLOSED} permanently deletes the request.
     */
    @Transactional
    public RentDtos.MaintenanceRequest update(
            String propertyId, String requestId,
            String status, String priority, String assigneeName, String assigneePhone, Integer boardOrder) {

        RentMaintenanceRequest r = maintenanceRepository.findByIdWithDetails(requestId)
                .orElseThrow(() -> new ApiException(404, "Request not found"));
        if (!r.getProperty().getId().equals(propertyId)) {
            throw new ApiException(403, "Forbidden");
        }

        boolean hasStatus = status != null && !status.isBlank();
        boolean hasPriority = priority != null && !priority.isBlank();
        if (!hasStatus && !hasPriority && assigneeName == null && assigneePhone == null && boardOrder == null) {
            throw new ApiException(400, "Nothing to update");
        }

        // A query can only be worked on (IN_PROGRESS / RESOLVED) once a team member with a
        // contact phone is assigned — otherwise the tenant has nobody to reach.
        String effectiveStatus = hasStatus ? status.trim().toUpperCase() : r.getStatus();
        if ("IN_PROGRESS".equals(effectiveStatus) || "RESOLVED".equals(effectiveStatus)) {
            String effName = assigneeName != null ? assigneeName.trim() : r.getAssigneeName();
            String effPhone = assigneePhone != null ? assigneePhone.trim() : r.getAssigneePhone();
            if (effName == null || effName.isBlank() || effPhone == null || effPhone.isBlank()) {
                throw new ApiException(400,
                        "Assign a team member with a phone number before moving this query to "
                                + ("IN_PROGRESS".equals(effectiveStatus) ? "In progress" : "Resolved"));
            }
        }

        if (hasStatus) {
            String normalized = status.trim().toUpperCase();
            if ("CLOSED".equals(normalized)) {
                RentDtos.MaintenanceRequest snapshot = RentDtos.MaintenanceRequest.from(r);
                maintenanceRepository.delete(r);
                return new RentDtos.MaintenanceRequest(
                        snapshot.id(),
                        snapshot.propertyId(),
                        snapshot.propertyName(),
                        snapshot.unitId(),
                        snapshot.unitNumber(),
                        snapshot.tenantId(),
                        snapshot.tenantName(),
                        snapshot.tenantPhone(),
                        snapshot.title(),
                        snapshot.description(),
                        snapshot.priority(),
                        "CLOSED",
                        snapshot.submittedAt(),
                        snapshot.resolvedAt() != null ? snapshot.resolvedAt() : Instant.now(),
                        snapshot.assigneeName(),
                        snapshot.assigneePhone(),
                        snapshot.boardOrder());
            }
            r.setStatus(normalized);
            if ("RESOLVED".equals(normalized) && r.getResolvedAt() == null) {
                r.setResolvedAt(Instant.now());
            }
        }
        if (hasPriority) {
            String p = priority.trim().toUpperCase();
            if (!List.of("LOW", "NORMAL", "HIGH", "URGENT").contains(p)) {
                throw new ApiException(400, "Invalid priority: " + priority
                        + ". Must be LOW, NORMAL, HIGH or URGENT");
            }
            r.setPriority(p);
        }
        if (assigneeName != null) {
            r.setAssigneeName(assigneeName.isBlank() ? null : assigneeName.trim());
        }
        if (assigneePhone != null) {
            r.setAssigneePhone(assigneePhone.isBlank() ? null : assigneePhone.trim());
        }
        // Assigned person must include a phone so the tenant can contact them.
        String nextName = r.getAssigneeName();
        String nextPhone = r.getAssigneePhone();
        boolean named = nextName != null && !nextName.isBlank();
        boolean phoned = nextPhone != null && !nextPhone.isBlank();
        if (named && !phoned) {
            throw new ApiException(400, "Assignee phone is required when assigning a person");
        }
        if (phoned && !named) {
            throw new ApiException(400, "Assignee name is required when setting a contact phone");
        }
        if (boardOrder != null) {
            r.setBoardOrder(Math.max(0, boardOrder));
        }
        r.setUpdatedAt(Instant.now());
        maintenanceRepository.save(r);
        return RentDtos.MaintenanceRequest.from(r);
    }

    private ResolvedToken resolveToken(String token, boolean required) {
        var propOpt = propertyRepository.findByQrToken(token);
        if (propOpt.isPresent()) {
            return new ResolvedToken(propOpt.get(), null, null);
        }
        var unitOpt = unitRepository.findByQrToken(token);
        if (unitOpt.isPresent()) {
            RentUnit unit = unitOpt.get();
            return new ResolvedToken(unit.getProperty(), unit, unit.getActiveTenant());
        }
        var tenantOpt = tenantRepository.findByPayToken(token);
        if (tenantOpt.isPresent()) {
            RentTenant tenant = tenantOpt.get();
            RentUnit unit = tenant.getUnit();
            return new ResolvedToken(unit.getProperty(), unit, tenant);
        }
        if (required) {
            throw new ApiException(404, "Token not found");
        }
        return null;
    }

    private record ResolvedToken(RentProperty property, RentUnit unit, RentTenant tenant) {}
}
