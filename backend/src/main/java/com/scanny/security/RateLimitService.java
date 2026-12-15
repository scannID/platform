package com.scanny.security;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

@Service
public class RateLimitService {

    private final StringRedisTemplate redisTemplate;
    private final boolean enabled;
    /** When true and Redis is configured, Redis errors deny the request instead of falling back locally. */
    private final boolean failClosed;
    private final int registerPerMin;
    private final int ordersPerMin;
    private final int menuPerMin;
    private final int menuScanPerMin;
    private final int devicesPerMin;
    private final int ticketScanPerMin;
    private final int ticketPurchasePerMin;
    private final int websocketPerMin;
    private final int quickPayCreatePerMin;
    private final int paymentsInitiatePerMin;
    private final int paymentsStatusPerMin;
    private final int rentPayPerMin;
    private final int rentDashboardPerMin;
    private final int historyOtpPerMin;
    private final int rentBindOtpPerMin;
    private final Map<String, WindowCounter> localCounters = new ConcurrentHashMap<>();

    public RateLimitService(
            ObjectProvider<StringRedisTemplate> redisTemplateProvider,
            @Value("${scanny.rate-limit.enabled:true}") boolean enabled,
            @Value("${scanny.rate-limit.fail-closed:false}") boolean failClosed,
            @Value("${scanny.rate-limit.register-per-min:5}") int registerPerMin,
            @Value("${scanny.rate-limit.orders-per-min:30}") int ordersPerMin,
            @Value("${scanny.rate-limit.menu-per-min:120}") int menuPerMin,
            @Value("${scanny.rate-limit.menu-scan-per-min:120}") int menuScanPerMin,
            @Value("${scanny.rate-limit.devices-per-min:20}") int devicesPerMin,
            @Value("${scanny.rate-limit.ticket-scan-per-min:60}") int ticketScanPerMin,
            @Value("${scanny.rate-limit.ticket-purchase-per-min:20}") int ticketPurchasePerMin,
            @Value("${scanny.rate-limit.websocket-per-min:30}") int websocketPerMin,
            @Value("${scanny.rate-limit.quick-pay-create-per-min:10}") int quickPayCreatePerMin,
            @Value("${scanny.rate-limit.payments-initiate-per-min:20}") int paymentsInitiatePerMin,
            @Value("${scanny.rate-limit.payments-status-per-min:60}") int paymentsStatusPerMin,
            @Value("${scanny.rate-limit.rent-pay-per-min:30}") int rentPayPerMin,
            @Value("${scanny.rate-limit.rent-dashboard-per-min:60}") int rentDashboardPerMin,
            @Value("${scanny.rate-limit.history-otp-per-min:5}") int historyOtpPerMin,
            @Value("${scanny.rate-limit.rent-bind-otp-per-min:5}") int rentBindOtpPerMin
    ) {
        this.redisTemplate = redisTemplateProvider.getIfAvailable();
        this.enabled = enabled;
        this.failClosed = failClosed;
        this.registerPerMin = registerPerMin;
        this.ordersPerMin = ordersPerMin;
        this.menuPerMin = menuPerMin;
        this.menuScanPerMin = menuScanPerMin;
        this.devicesPerMin = devicesPerMin;
        this.ticketScanPerMin = ticketScanPerMin;
        this.ticketPurchasePerMin = ticketPurchasePerMin;
        this.websocketPerMin = websocketPerMin;
        this.quickPayCreatePerMin = quickPayCreatePerMin;
        this.paymentsInitiatePerMin = paymentsInitiatePerMin;
        this.paymentsStatusPerMin = paymentsStatusPerMin;
        this.rentPayPerMin = rentPayPerMin;
        this.rentDashboardPerMin = rentDashboardPerMin;
        this.historyOtpPerMin = historyOtpPerMin;
        this.rentBindOtpPerMin = rentBindOtpPerMin;
    }

    public String resolveBucket(HttpServletRequest request) {
        if (!enabled) {
            return null;
        }
        String method = request.getMethod();
        String path = request.getRequestURI();
        if (path == null) {
            return null;
        }
        if ("POST".equalsIgnoreCase(method) && path.equals("/api/auth/merchant/register")) {
            return "register:" + registerPerMin;
        }
        if ("POST".equalsIgnoreCase(method) && path.equals("/api/quick-payments/public/codes")) {
            return "quick-pay-create:" + quickPayCreatePerMin;
        }
        if ("POST".equalsIgnoreCase(method) && path.equals("/api/payments/initiate")) {
            return "payments-initiate:" + paymentsInitiatePerMin;
        }
        if ("GET".equalsIgnoreCase(method) && path.matches("/api/payments/[^/]+/status")) {
            return "payments-status:" + paymentsStatusPerMin;
        }
        if ("POST".equalsIgnoreCase(method) && path.matches("/api/payments/webhooks/[^/]+")) {
            return "payments-webhook:" + paymentsInitiatePerMin;
        }
        if ("POST".equalsIgnoreCase(method) && path.matches("/api/businesses/[^/]+/orders")) {
            return "orders:" + ordersPerMin;
        }
        if ("POST".equalsIgnoreCase(method) && (
                path.matches("/api/businesses/[^/]+/scans") || path.matches("/api/qr/[^/]+/scans"))) {
            return "menu-scan:" + menuScanPerMin;
        }
        if ("GET".equalsIgnoreCase(method) && (path.matches("/api/businesses/[^/]+/menu")
                || path.startsWith("/api/menu/")
                || path.startsWith("/api/qr/"))) {
            return "menu:" + menuPerMin;
        }
        if (path.startsWith("/api/devices")) {
            return "devices:" + devicesPerMin;
        }
        if (path.contains("/tickets") && path.endsWith("/scan") && "POST".equalsIgnoreCase(method)) {
            return "ticket-scan:" + ticketScanPerMin;
        }
        if ("POST".equalsIgnoreCase(method) && (path.equals("/api/tickets/public/purchase") || path.equals("/api/tickets/public/queue"))) {
            return "ticket-purchase:" + ticketPurchasePerMin;
        }
        if (path.startsWith("/ws/")) {
            return "websocket:" + websocketPerMin;
        }
        // ── Rent pay page (public, no auth) ───────────────────────────────────
        if (path.startsWith("/api/public/rent/pay/")) {
            if ("POST".equalsIgnoreCase(method) && path.endsWith("/bind/request-code")) {
                return "rent-bind-otp:" + rentBindOtpPerMin;
            }
            if ("POST".equalsIgnoreCase(method) && path.endsWith("/bind")) {
                return "rent-bind-otp:" + rentBindOtpPerMin;
            }
            return "rent-pay:" + rentPayPerMin;
        }
        // Only throttle legacy X-Rent-Access-Key / unauthenticated probes.
        // JWT rent managers fire many parallel dashboard calls (me, portfolio, per-property).
        if (path.startsWith("/api/rent/dashboard") || path.startsWith("/api/public/rent/dashboard")) {
            String auth = request.getHeader("Authorization");
            boolean bearer = auth != null && auth.regionMatches(true, 0, "Bearer ", 0, 7);
            if (bearer) {
                return null;
            }
            return "rent-dashboard:" + rentDashboardPerMin;
        }
        if ("POST".equalsIgnoreCase(method) && (
                path.equals("/api/public/customer/history/request-code")
                        || path.equals("/api/public/customer/history/verify"))) {
            return "history-otp:" + historyOtpPerMin;
        }
        return null;
    }

    public boolean tryConsume(String bucketSpec, String clientKey) {
        String[] parts = bucketSpec.split(":");
        String name = parts[0];
        int limit = Integer.parseInt(parts[1]);
        String key = "rl:" + name + ":" + clientKey;
        if (redisTemplate != null) {
            try {
                Long count = redisTemplate.opsForValue().increment(key);
                if (count != null && count == 1L) {
                    redisTemplate.expire(key, Duration.ofMinutes(1));
                }
                return count == null || count <= limit;
            } catch (Exception ex) {
                if (failClosed) {
                    return false;
                }
                // fall through to local counter
            }
        }
        return tryConsumeLocal(key, limit);
    }

    private boolean tryConsumeLocal(String key, int limit) {
        long window = System.currentTimeMillis() / 60_000L;
        WindowCounter counter = localCounters.compute(key, (k, existing) -> {
            if (existing == null || existing.window != window) {
                return new WindowCounter(window);
            }
            return existing;
        });
        return counter.count.incrementAndGet() <= limit;
    }

    private static final class WindowCounter {
        private final long window;
        private final AtomicInteger count = new AtomicInteger();

        private WindowCounter(long window) {
            this.window = window;
        }
    }
}
