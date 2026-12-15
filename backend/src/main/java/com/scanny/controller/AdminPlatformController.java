package com.scanny.controller;

import com.scanny.dto.admin.AdminPlatformDtos;
import com.scanny.service.AdminPlatformService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin")
public class AdminPlatformController {

    private final AdminPlatformService adminPlatformService;

    public AdminPlatformController(AdminPlatformService adminPlatformService) {
        this.adminPlatformService = adminPlatformService;
    }

    @GetMapping("/catalog")
    public AdminPlatformDtos.CatalogListResponse listCatalog() {
        return adminPlatformService.listCatalog();
    }

    @GetMapping("/users")
    public AdminPlatformDtos.UsersListResponse listUsers() {
        return adminPlatformService.listUsers();
    }

    @GetMapping("/qr-activity")
    public AdminPlatformDtos.QrActivityResponse getQrActivity() {
        return adminPlatformService.getQrActivity();
    }

    @GetMapping("/audit")
    public AdminPlatformDtos.AuditListResponse getAuditLog(
        @RequestParam(defaultValue = "1") int page,
        @RequestParam(defaultValue = "10") int limit
    ) {
        return adminPlatformService.getAuditLog(page, limit);
    }

    @GetMapping("/revenue/transactions")
    public AdminPlatformDtos.RevenueTransactionsResponse listRevenueTransactions() {
        return adminPlatformService.listRevenueTransactions();
    }

    @GetMapping("/revenue/cash-collections")
    public AdminPlatformDtos.CashCollectionsResponse getCashCollections() {
        return adminPlatformService.getCashCollections();
    }

    @GetMapping("/reports/overview")
    public AdminPlatformDtos.ReportsOverview getReportsOverview() {
        return adminPlatformService.getReportsOverview();
    }

    @GetMapping("/notifications")
    public AdminPlatformDtos.NotificationsResponse getNotifications() {
        return adminPlatformService.getNotifications();
    }
}
