package com.scanny.service;

import com.scanny.dto.OrderResponse;
import com.scanny.dto.OrdersPageResponse;
import com.scanny.dto.PageDtos;
import com.scanny.dto.ReceiptDtos.GenerateReceiptRequest;
import com.scanny.dto.ReceiptDtos.ReceiptItem;
import com.scanny.dto.RequestDtos.CreateOrderRequest;
import com.scanny.dto.RequestDtos.OrderItemRequest;
import com.scanny.dto.RequestDtos.UpdateOrderRequest;
import com.scanny.entity.Business;
import com.scanny.entity.CatalogItem;
import com.scanny.entity.Order;
import com.scanny.entity.OrderLineItem;
import com.scanny.exception.ApiException;
import com.scanny.model.enums.OrderStatus;
import com.scanny.model.enums.PaymentStatus;
import com.scanny.model.enums.RoomStatus;
import com.scanny.entity.Merchant;
import com.scanny.accounting.AccountingEvent;
import com.scanny.accounting.AccountingEventPublisher;
import com.scanny.payment.model.FeeSplit;
import com.scanny.repository.CatalogItemRepository;
import com.scanny.repository.MerchantRepository;
import com.scanny.repository.OrderRepository;
import com.scanny.security.MerchantAccessService;
import com.scanny.util.CatalogPricing;
import com.scanny.util.JsonLists;
import com.scanny.util.PhoneUtils;
import com.scanny.util.WaitEstimate;
import com.scanny.dto.CustomerOrderDtos;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

@Service
public class OrderService {

    private static final Logger logger = LoggerFactory.getLogger(OrderService.class);

    private final BusinessService businessService;
    private final OrderRepository orderRepository;
    private final CatalogItemRepository catalogItemRepository;
    private final ReceiptService receiptService;
    private final MerchantAccessService merchantAccessService;
    private final OutboxService outboxService;
    private final FeeService feeService;
    private final MerchantRepository merchantRepository;
    private final TableService tableService;
    private final InventoryService inventoryService;
    private final SystemBusyModeService systemBusyModeService;
    private final LedgerWriterService ledgerWriterService;
    private final AccountingEventPublisher accountingEventPublisher;
    private final CrmEngagementService crmEngagementService;

    public OrderService(
            BusinessService businessService,
            OrderRepository orderRepository,
            CatalogItemRepository catalogItemRepository,
            ReceiptService receiptService,
            MerchantAccessService merchantAccessService,
            OutboxService outboxService,
            FeeService feeService,
            MerchantRepository merchantRepository,
            TableService tableService,
            InventoryService inventoryService,
            SystemBusyModeService systemBusyModeService,
            LedgerWriterService ledgerWriterService,
            AccountingEventPublisher accountingEventPublisher,
            CrmEngagementService crmEngagementService
    ) {
        this.businessService = businessService;
        this.orderRepository = orderRepository;
        this.catalogItemRepository = catalogItemRepository;
        this.receiptService = receiptService;
        this.merchantAccessService = merchantAccessService;
        this.outboxService = outboxService;
        this.feeService = feeService;
        this.merchantRepository = merchantRepository;
        this.tableService = tableService;
        this.inventoryService = inventoryService;
        this.systemBusyModeService = systemBusyModeService;
        this.ledgerWriterService = ledgerWriterService;
        this.accountingEventPublisher = accountingEventPublisher;
        this.crmEngagementService = crmEngagementService;
    }

    @Transactional(readOnly = true)
    public CustomerOrderDtos.TrackingResponse getCustomerOrderTracking(UUID publicId, String phone) {
        Order order = orderRepository.findWithItemsByPublicId(publicId)
                .orElseThrow(() -> new ApiException(404, "Order was not found."));
        if (!phonesMatch(order.getCustomerPhone(), phone)) {
            throw new ApiException(404, "Order was not found.");
        }
        Integer waitMinutes = null;
        if (order.getStatus() == OrderStatus.Pending || order.getStatus() == OrderStatus.Preparing) {
            long open = orderRepository.countByBusinessIdAndStatusIn(
                    order.getBusiness().getId(),
                    List.of(OrderStatus.Pending, OrderStatus.Preparing)
            );
            waitMinutes = WaitEstimate.estimateMinutes(open);
        }
        return CustomerOrderDtos.TrackingResponse.from(order, waitMinutes);
    }

    @Transactional(readOnly = true)
    public List<OrderResponse> listOrders(String businessId) {
        merchantAccessService.assertOwnsBusinessId(businessId);
        return orderRepository.findByBusinessIdOrderByCreatedAtDesc(businessId).stream()
                .map(OrderResponse::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public OrdersPageResponse listOrdersPaged(
            String businessId,
            int page,
            int size,
            String search,
            String status,
            String paymentStatus
    ) {
        merchantAccessService.assertOwnsBusinessId(businessId);
        int safePage = Math.max(page, 1);
        int safeSize = Math.min(Math.max(size, 1), 100);
        String normalizedSearch = blankToNull(search);
        OrderStatus statusFilter = parseOrderStatus(status);
        PaymentStatus paymentFilter = parsePaymentStatus(paymentStatus);

        Pageable pageable = PageRequest.of(safePage - 1, safeSize, Sort.by(Sort.Direction.DESC, "createdAt"));
        Page<Order> result = orderRepository.searchByBusiness(
                businessId,
                normalizedSearch,
                statusFilter,
                paymentFilter,
                pageable
        );

        return new OrdersPageResponse(
                result.getContent().stream().map(OrderResponse::from).toList(),
                PageDtos.PaginationMeta.from(result)
        );
    }

    private static String blankToNull(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private static OrderStatus parseOrderStatus(String status) {
        String normalized = blankToNull(status);
        if (normalized == null) return null;
        try {
            return OrderStatus.valueOf(normalized);
        } catch (IllegalArgumentException ex) {
            throw new ApiException(400, "Invalid order status: " + status);
        }
    }

    private static PaymentStatus parsePaymentStatus(String paymentStatus) {
        String normalized = blankToNull(paymentStatus);
        if (normalized == null) return null;
        try {
            return PaymentStatus.valueOf(normalized);
        } catch (IllegalArgumentException ex) {
            throw new ApiException(400, "Invalid payment status: " + paymentStatus);
        }
    }

    @Transactional
    public OrderResponse createOrder(String businessId, CreateOrderRequest request) {
        // System-wide busy mode blocks all orders across all businesses.
        if (systemBusyModeService.isSystemBusy()) {
            throw new ApiException(503, systemBusyModeService.getPauseMessage());
        }

        Business business = businessService.requireBusinessLight(businessId);

        // Block orders for suspended or closed merchant accounts.
        if (!business.isAcceptingOrders()) {
            String msg = business.getPauseMessage() != null && !business.getPauseMessage().isBlank()
                    ? business.getPauseMessage()
                    : "This location is not accepting orders right now.";
            throw new ApiException(503, msg);
        }

        boolean intakePaused = business.isBusyMode();
        if (intakePaused) {
            String message = business.getPauseMessage().isBlank()
                    ? "Kitchen is busy right now. Please try again shortly."
                    : business.getPauseMessage();
            throw new ApiException(503, message);
        }

        String customerName = request.customer().name() != null ? request.customer().name().trim() : "";
        if (customerName.isBlank()) {
            throw new ApiException(400, "Customer name is required.");
        }
        if (request.items() == null || request.items().isEmpty()) {
            throw new ApiException(400, "At least one order item is required.");
        }

        Set<String> requestedIds = request.items().stream()
                .map(OrderItemRequest::resolvedItemId)
                .filter(id -> id != null && !id.isBlank())
                .collect(Collectors.toSet());
        if (requestedIds.isEmpty()) {
            throw new ApiException(400, "No available items were found for this order.");
        }

        Map<String, CatalogItem> itemsById = catalogItemRepository
                .findByBusinessIdAndIdIn(businessId, requestedIds)
                .stream()
                .collect(Collectors.toMap(CatalogItem::getId, item -> item, (a, b) -> a));

        List<OrderLineItem> lines = new ArrayList<>();
        for (OrderItemRequest lineRequest : request.items()) {
            String itemId = lineRequest.resolvedItemId();
            if (itemId == null || itemId.isBlank()) {
                continue;
            }

            CatalogItem item = itemsById.get(itemId);
            int quantity = lineRequest.quantity() != null ? lineRequest.quantity() : 1;
            if (item == null || !item.isAvailable() || quantity <= 0) {
                continue;
            }

            OrderLineItem line = new OrderLineItem();
            line.setItemId(item.getId());
            line.setName(item.getName());
            line.setItemKind(item.getItemKind()); // snapshot kind at order time
            int unitPrice = CatalogPricing.effectivePrice(item.getPrice(), item.getDiscountPercent());
            line.setPrice(unitPrice);
            line.setQuantity(quantity);

            if (item.isLodging()) {
                java.time.LocalDate checkIn = parseRequiredDate(lineRequest.checkInDate(), "Check-in date");
                java.time.LocalDate checkOut = parseRequiredDate(lineRequest.checkOutDate(), "Check-out date");
                if (!checkOut.isAfter(checkIn)) {
                    throw new ApiException(400, "Check-out must be after check-in for " + item.getName() + ".");
                }
                int nights = (int) java.time.temporal.ChronoUnit.DAYS.between(checkIn, checkOut);
                if (nights < 1) {
                    throw new ApiException(400, "Stay must be at least 1 night for " + item.getName() + ".");
                }

                // Rooms with a single unit must be VACANT to accept a new booking.
                int units = Math.max(item.getUnitsAvailable(), 1);
                if (units == 1 && item.getRoomStatus() != RoomStatus.VACANT) {
                    throw new ApiException(409, item.getName() + " is not available right now.");
                }

                long booked = orderRepository.sumOverlappingLodgingUnits(
                        item.getId(),
                        checkIn,
                        checkOut,
                        OrderStatus.Cancelled,
                        PaymentStatus.Refunded
                );
                if (booked + quantity > units) {
                    throw new ApiException(
                            409,
                            item.getName() + " is not available for those dates ("
                                    + (units - booked) + " of " + units + " left)."
                    );
                }

                line.setCheckInDate(checkIn);
                line.setCheckOutDate(checkOut);
                line.setNights(nights);
                line.setLineTotal(unitPrice * nights * quantity);
                line.setRemovedIngredientsJson("[]");
            } else {
                List<String> allowedNames = JsonLists.readIngredients(item.getIngredientsJson()).stream()
                        .map(ingredient -> ingredient.name())
                        .toList();
                List<String> removed = JsonLists.normalizeStringList(lineRequest.removedIngredients()).stream()
                        .filter(allowedNames::contains)
                        .toList();
                line.setLineTotal(unitPrice * quantity);
                line.setRemovedIngredientsJson(JsonLists.writeStringList(removed));
            }
            lines.add(line);
        }

        if (lines.isEmpty()) {
            throw new ApiException(400, "No available items were found for this order.");
        }

        int subtotal = lines.stream().mapToInt(OrderLineItem::getLineTotal).sum();
        FeeSplit fees = feeService.split(subtotal, business.getMerchantId());
        String merchantMomo = resolveMerchantMomo(business.getMerchantId());

        Order order = new Order();
        order.setId("ORD-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase());
        order.setPublicId(UUID.randomUUID());
        order.setBusiness(business);
        order.setMerchantId(business.getMerchantId());
        order.setQrToken(business.getQrToken());
        order.setPaymentReference(business.getPaymentReference());
        order.setBusinessName(business.getName());
        order.setCustomerName(customerName);
        String rawPhone = trimToEmpty(request.customer().phone());
        String normalizedPhone = PhoneUtils.normalize(rawPhone);
        order.setCustomerPhone(!normalizedPhone.isBlank() ? normalizedPhone : rawPhone);
        order.setCustomerLocation(trimToEmpty(request.customer().location()));
        order.setCustomerNote(trimToEmpty(request.customer().note()));
        order.setSubtotal(fees.subtotal());
        order.setServiceFee(fees.serviceFee());
        order.setPsoFee(fees.psoFee());
        order.setPlatformFee(fees.platformFee());
        order.setMerchantPayout(fees.merchantPayout());
        order.setMerchantMomoDestination(merchantMomo);
        order.setTotal(fees.grossCharged());
        order.setStatus(OrderStatus.Pending);
        order.setPaymentStatus(PaymentStatus.Unpaid);
        order.setCreatedAt(Instant.now());
        // Normalise payment method — default to MOMO when absent
        String pm = request.paymentMethod() != null
                ? request.paymentMethod().trim().toUpperCase()
                : "MOMO";
        if (!pm.equals("CASH") && !pm.equals("MOMO")) pm = "MOMO";
        order.setPaymentMethod(pm);
        lines.forEach(order::addItem);

        if (request.tableId() != null || request.tableQrToken() != null) {
            try {
                var table = tableService.resolveTableForScan(businessId, request.tableId(), request.tableQrToken());
                var session = tableService.openSession(table);
                order.setTableId(table.getId());
                order.setTableSessionId(session.getId());
                if (order.getCustomerLocation().isBlank()) {
                    order.setCustomerLocation(table.getLabel());
                }
            } catch (ApiException ex) {
                // Don't block checkout — table linking is optional.
                logger.warn(
                        "Skipping table link for order on business {}: {}",
                        businessId,
                        ex.getMessage()
                );
            }
        }

        Order saved = orderRepository.save(order);
        decrementStock(itemsById, lines);
        boolean hasLodging = syncLodgingRoomStatus(lines, itemsById, false);
        if (saved.getTableSessionId() != null) {
            tableService.linkOrderToSession(saved.getTableSessionId(), saved.getId());
        }

        // Cash orders are paid on the spot — mark Paid immediately so they count
        // in revenue tracking and trigger inventory consumption + receipt generation.
        if ("CASH".equals(saved.getPaymentMethod())) {
            saved.setPaymentStatus(PaymentStatus.Paid);
            saved = orderRepository.save(saved);
            // Paid stay → OCCUPIED for the paid check-in…check-out window.
            if (hasLodging) {
                syncLodgingRoomStatus(lines, itemsById, true);
            }
            inventoryService.consumeForPaidOrder(saved);
            saved = orderRepository.save(saved);
            outboxService.enqueueReceipt(saved.getId());
            // Freeze ledger row for the cash payment
            try {
                ledgerWriterService.recordPayment(saved);
            } catch (Exception ex) {
                logger.error("LedgerWriterService failed for cash order {} — accounting row was NOT written: {}",
                        saved.getId(), ex.getMessage(), ex);
            }
            if (business.isWhatsappNotificationsEnabled()
                    && saved.getCustomerPhone() != null
                    && !saved.getCustomerPhone().isBlank()) {
                outboxService.enqueueWhatsapp(
                        saved.getCustomerPhone(),
                        business.getName() + ": payment received (cash) for order " + saved.getId() + "."
                );
            }
            crmEngagementService.onOrderPaid(saved);
        }

        if (hasLodging) {
            // Evict AFTER commit so the menu cache sees the final room_status.
            final String bId = businessId;
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    businessService.evictMenuCache(bId);
                }
            });
        }

        OrderResponse response = OrderResponse.from(saved);
        if (business.isWhatsappNotificationsEnabled()
                && saved.getCustomerPhone() != null
                && !saved.getCustomerPhone().isBlank()) {
            outboxService.enqueueWhatsapp(
                    saved.getCustomerPhone(),
                    business.getName() + ": we received your order " + saved.getId() + "."
            );
        }
        crmEngagementService.onOrderCreated(
                saved,
                request.marketingOptInOrFalse(),
                request.referralCode()
        );
        outboxService.enqueueRealtime("orders:" + businessId, "ORDER_CREATED", businessId, response);
        outboxService.enqueueRealtime(
                "admin:metrics",
                "ORDER_CREATED",
                businessId,
                Map.of("businessId", businessId, "orderId", response.id())
        );
        return response;
    }

    @Transactional
    public OrderResponse updateOrder(String orderId, UpdateOrderRequest request) {
        Order order = requireOwnedOrder(orderId);
        OrderStatus previousStatus = order.getStatus();

        if (request.status() != null) {
            order.setStatus(request.status());
        }
        if (request.paymentStatus() != null) {
            order.setPaymentStatus(request.paymentStatus());
        }
        order.setUpdatedAt(Instant.now());

        OrderResponse response = OrderResponse.from(orderRepository.save(order));
        if (request.status() != null && request.status() != previousStatus) {
            notifyOrderStatusChange(order, request.status());
        }
        outboxService.enqueueRealtime("orders:" + order.getBusiness().getId(), "ORDER_UPDATED", order.getBusiness().getId(), response);
        outboxService.enqueueRealtime(
                "admin:metrics",
                "ORDER_UPDATED",
                order.getBusiness().getId(),
                Map.of("businessId", order.getBusiness().getId(), "orderId", response.id())
        );
        outboxService.enqueueAudit("ORDER_UPDATE", "order", order.getId(), Map.of(
                "status", String.valueOf(order.getStatus()),
                "paymentStatus", String.valueOf(order.getPaymentStatus())
        ));
        return response;
    }

    @Transactional
    public OrderResponse updateOrderStatus(String orderId, OrderStatus status) {
        Order order = requireOwnedOrder(orderId);
        return applyOrderStatus(order, status);
    }

    /** Status update after merchant-or-staff access has already been verified for this business. */
    @Transactional
    public OrderResponse updateOrderStatusForBusiness(String businessId, String orderId, OrderStatus status) {
        Order order = orderRepository.findWithItemsById(orderId)
                .orElseThrow(() -> new ApiException(404, "Order was not found."));
        if (!order.getBusiness().getId().equals(businessId)) {
            throw new ApiException(404, "Order was not found.");
        }
        return applyOrderStatus(order, status);
    }

    private OrderResponse applyOrderStatus(Order order, OrderStatus status) {
        OrderStatus previousStatus = order.getStatus();
        order.setStatus(status);
        order.setUpdatedAt(Instant.now());

        // If cancelling a paid order, reverse inventory consumption
        if (status == OrderStatus.Cancelled
                && order.getPaymentStatus() == PaymentStatus.Paid
                && order.isInventoryConsumed()) {
            inventoryService.reverseConsumeForOrder(order);
        }

        OrderResponse response = OrderResponse.from(orderRepository.save(order));
        notifyOrderStatusChange(order, status);
        if (status == OrderStatus.Ready || status == OrderStatus.Completed) {
            crmEngagementService.onOrderReadyOrCompleted(order);
        }
        outboxService.enqueueRealtime(
                "orders:" + order.getBusiness().getId(),
                "ORDER_STATUS_UPDATED",
                order.getBusiness().getId(),
                response
        );
        outboxService.enqueueAudit("ORDER_STATUS_UPDATE", "order", order.getId(), Map.of("status", status.name()));
        return response;
    }

    @Transactional
    public OrderResponse updatePaymentStatus(String orderId, PaymentStatus paymentStatus) {
        Order order = requireOwnedOrder(orderId);
        return applyPaymentStatus(order, paymentStatus);
    }

    /** Called by the payment gateway when a provider confirms payment — no merchant auth required. */
    @Transactional
    public void confirmPaymentFromGateway(String orderId, PaymentStatus paymentStatus) {
        Order order = orderRepository.findWithItemsById(orderId)
            .orElseThrow(() -> new ApiException(404, "Order was not found."));
        applyPaymentStatus(order, paymentStatus);
    }

    private OrderResponse applyPaymentStatus(Order order, PaymentStatus paymentStatus) {
        PaymentStatus oldStatus = order.getPaymentStatus();
        order.setPaymentStatus(paymentStatus);
        order.setUpdatedAt(Instant.now());

        Order savedOrder = orderRepository.save(order);

        // ── Compute COGS & consume inventory BEFORE freezing the ledger row ───
        // FinancialLedgerEntry is write-once (REQUIRES_NEW), so savedOrder.cogsTotal
        // must be calculated and saved first for COGS & gross profit to match sales.
        if (paymentStatus == PaymentStatus.Paid && oldStatus != PaymentStatus.Paid) {
            inventoryService.consumeForPaidOrder(savedOrder);
            savedOrder = orderRepository.save(savedOrder);
        }

        // ── Immutable ledger writes (REQUIRES_NEW — own transaction) ──────────
        // Wrapped in try/catch so a ledger failure never rolls back the payment.
        try {
            if (paymentStatus == PaymentStatus.Paid && oldStatus != PaymentStatus.Paid) {
                ledgerWriterService.recordPayment(savedOrder);
            } else if (paymentStatus == PaymentStatus.Refunded && oldStatus == PaymentStatus.Paid) {
                ledgerWriterService.recordRefund(savedOrder);
            }
        } catch (Exception ex) {
            logger.error("LedgerWriterService failed for order {} — accounting row was NOT written: {}",
                    savedOrder.getId(), ex.getMessage(), ex);
        }

        // ── Double-entry accounting events ────────────────────────────────────
        // Published in this same transaction so the outbox row is atomically
        // consistent with the order status change.
        try {
            if (paymentStatus == PaymentStatus.Paid && oldStatus != PaymentStatus.Paid) {
                String method = savedOrder.getPaymentMethod() != null
                        ? savedOrder.getPaymentMethod() : "MOMO";
                // Retrieve fee split from the saved order fields
                long gross      = savedOrder.getTotal();
                long commission = savedOrder.getPlatformFee();
                long payee      = gross - commission;
                accountingEventPublisher.publish(new AccountingEvent(
                        "ORDER_PAID:" + savedOrder.getId(),
                        "CASH".equalsIgnoreCase(method) ? "ORDER_PAID_CASH" : "ORDER_PAID",
                        "RESTAURANTS",
                        savedOrder.getId(),
                        gross, commission, payee, 0L, 0L, 0L,
                        savedOrder.getBusiness().getId(),
                        null, null, null,
                        method,
                        "Order paid — " + savedOrder.getId(),
                        null
                ));
            } else if (paymentStatus == PaymentStatus.Refunded && oldStatus == PaymentStatus.Paid) {
                long gross      = savedOrder.getTotal();
                long commission = savedOrder.getPlatformFee();
                accountingEventPublisher.publish(new AccountingEvent(
                        "ORDER_REFUNDED:" + savedOrder.getId(),
                        "ORDER_REFUNDED",
                        "RESTAURANTS",
                        savedOrder.getId(),
                        gross, commission, gross - commission, 0L, 0L, 0L,
                        savedOrder.getBusiness().getId(),
                        null, null, null,
                        null,
                        "Order refunded — " + savedOrder.getId(),
                        null
                ));
            }
        } catch (Exception ex) {
            logger.error("[Accounting] Failed to publish accounting event for order {}: {}",
                    savedOrder.getId(), ex.getMessage(), ex);
        }

        if (paymentStatus == PaymentStatus.Paid && oldStatus != PaymentStatus.Paid) {
            tableService.markAllSplitsPaidForOrder(savedOrder.getId());
            outboxService.enqueueReceipt(savedOrder.getId());
            // Paid lodging → OCCUPIED for the paid stay window (check-in…check-out).
            Map<String, CatalogItem> lodgingItems = new HashMap<>();
            for (OrderLineItem line : savedOrder.getItems()) {
                if (!line.isLodging()) {
                    continue;
                }
                catalogItemRepository.findById(line.getItemId()).ifPresent(item -> lodgingItems.put(item.getId(), item));
            }
            if (!lodgingItems.isEmpty()) {
                syncLodgingRoomStatus(savedOrder.getItems(), lodgingItems, true);
                final String bId = savedOrder.getBusiness().getId();
                TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                    @Override
                    public void afterCommit() {
                        businessService.evictMenuCache(bId);
                    }
                });
            }
            if (savedOrder.getBusiness().isWhatsappNotificationsEnabled()
                    && savedOrder.getCustomerPhone() != null
                    && !savedOrder.getCustomerPhone().isBlank()) {
                outboxService.enqueueWhatsapp(
                        savedOrder.getCustomerPhone(),
                        savedOrder.getBusinessName() + ": payment received for order " + savedOrder.getId() + "."
                );
            }
            crmEngagementService.onOrderPaid(savedOrder);
        }

        // Reverse inventory consumption when an order is refunded
        if (paymentStatus == PaymentStatus.Refunded && oldStatus == PaymentStatus.Paid) {
            inventoryService.reverseConsumeForOrder(savedOrder);
        }

        OrderResponse response = OrderResponse.from(savedOrder);
        outboxService.enqueueRealtime(
                "orders:" + savedOrder.getBusiness().getId(),
                "ORDER_PAYMENT_UPDATED",
                savedOrder.getBusiness().getId(),
                response
        );
        outboxService.enqueueRealtime(
                "admin:metrics",
                "ORDER_PAYMENT_UPDATED",
                savedOrder.getBusiness().getId(),
                Map.of(
                        "businessId", savedOrder.getBusiness().getId(),
                        "orderId", response.id(),
                        "paymentStatus", paymentStatus.name()
                )
        );
        outboxService.enqueueRealtime(
                "metrics:" + savedOrder.getBusiness().getId(),
                "ORDER_PAYMENT_UPDATED",
                savedOrder.getBusiness().getId(),
                Map.of(
                        "businessId", savedOrder.getBusiness().getId(),
                        "orderId", response.id(),
                        "paymentStatus", paymentStatus.name()
                )
        );
        outboxService.enqueueAudit(
                "ORDER_PAYMENT_UPDATE",
                "order",
                savedOrder.getId(),
                Map.of("paymentStatus", paymentStatus.name())
        );
        return response;
    }

    @Transactional
    public void generateReceiptForOrderId(String orderId) {
        Order order = orderRepository.findWithItemsById(orderId)
                .orElseThrow(() -> new ApiException(404, "Order was not found."));
        autoGenerateReceipt(order);
    }

    @Transactional
    public int clearCompletedOrders(String businessId) {
        merchantAccessService.assertOwnsBusinessId(businessId);
        
        List<Order> orders = orderRepository.findByBusinessIdOrderByCreatedAtDesc(businessId);
        // Retain Completed / Paid orders for CRM purchase history — only clear Cancelled.
        List<Order> toDelete = orders.stream()
            .filter(order -> order.getStatus() == OrderStatus.Cancelled)
            .toList();

        if (!toDelete.isEmpty()) {
            orderRepository.deleteAll(toDelete);
            outboxService.enqueueRealtime(
                    "orders:" + businessId,
                    "ORDERS_CLEARED",
                    businessId,
                    Map.of("deleted", toDelete.size())
            );
            outboxService.enqueueAudit("ORDERS_CLEARED", "business", businessId, Map.of("deleted", toDelete.size()));
        }

        return toDelete.size();
    }

    private Order requireOwnedOrder(String orderId) {
        Order order = orderRepository.findWithItemsById(orderId)
                .or(() -> {
                    try {
                        return orderRepository.findWithItemsByPublicId(UUID.fromString(orderId));
                    } catch (IllegalArgumentException ex) {
                        return java.util.Optional.empty();
                    }
                })
                .orElseThrow(() -> new ApiException(404, "Order was not found."));
        merchantAccessService.assertOwnsBusiness(order.getBusiness());
        return order;
    }

    @Transactional(readOnly = true)
    public Order requireOrderForPayment(String orderId) {
        return orderRepository.findWithItemsById(orderId)
                .or(() -> {
                    try {
                        return orderRepository.findWithItemsByPublicId(UUID.fromString(orderId));
                    } catch (IllegalArgumentException ex) {
                        return java.util.Optional.empty();
                    }
                })
                .orElseThrow(() -> new ApiException(404, "Order was not found."));
    }

    private String resolveMerchantMomo(String merchantId) {
        if (merchantId == null || merchantId.isBlank()) {
            return "";
        }
        try {
            return merchantRepository.findById(UUID.fromString(merchantId))
                    .map(Merchant::getPaymentNumber)
                    .filter(n -> n != null && !n.isBlank())
                    .orElse("");
        } catch (IllegalArgumentException ex) {
            return "";
        }
    }

    private String trimToEmpty(String value) {
        return value != null ? value.trim() : "";
    }

    private String normalizePhone(String value) {
        if (value == null) {
            return "";
        }
        return value.replaceAll("\\D", "");
    }

    private boolean phonesMatch(String stored, String provided) {
        String a = normalizePhone(stored);
        String b = normalizePhone(provided);
        if (a.isEmpty() || b.isEmpty()) {
            return false;
        }
        if (a.equals(b)) {
            return true;
        }
        int suffixLen = Math.min(9, Math.min(a.length(), b.length()));
        return a.regionMatches(a.length() - suffixLen, b, b.length() - suffixLen, suffixLen);
    }

    private void autoGenerateReceipt(Order order) {
        // Convert order line items to receipt items
        List<ReceiptItem> receiptItems = new ArrayList<>();
        if (order.getItems() != null) {
            for (OrderLineItem item : order.getItems()) {
                receiptItems.add(new ReceiptItem(
                    item.getName(),
                    item.getQuantity(),
                    BigDecimal.valueOf(item.getPrice()),
                    BigDecimal.valueOf(item.getLineTotal())
                ));
            }
        }

        // Create receipt request
        GenerateReceiptRequest receiptRequest = new GenerateReceiptRequest(
            order.getId(),                                  // orderId
            null,                                           // ticketId
            null,                                           // quickPaymentId
            null,                                           // devicePaymentId
            order.getBusiness().getId(),                    // businessId
            order.getBusinessName(),                        // businessName
            order.getMerchantId(),                          // merchantId
            order.getCustomerName(),                        // customerName
            null,                                           // customerEmail (order doesn't have email)
            order.getCustomerPhone(),                       // customerPhone
            BigDecimal.valueOf(order.getTotal()),           // amount
            "UGX",                                          // currency
            "Mobile Money",                                 // paymentMethod
            order.getPaymentReference(),                    // paymentReference
            receiptItems,                                   // items
            BigDecimal.valueOf(order.getSubtotal() > 0
                    ? order.getSubtotal()
                    : Math.max(order.getTotal() - order.getServiceFee(), 0)), // subtotal
            BigDecimal.ZERO,                                // taxAmount
            BigDecimal.valueOf(order.getServiceFee() > 0
                    ? order.getServiceFee()
                    : feeService.serviceFeeUgx()),            // serviceFee
            order.getCustomerNote(),                        // notes
            false,                                          // sendEmail (no email available)
            false                                           // generatePdf
        );

        receiptService.generateReceipt(receiptRequest);
        logger.info("Auto-generated receipt for order {}", order.getId());

        // Queue EFRIS fiscal submission asynchronously via the outbox so the
        // payment confirmation response is not held up by a URA API call.
        outboxService.enqueueEfrisSubmit(order.getId());
    }

    private static java.time.LocalDate parseRequiredDate(String raw, String label) {
        if (raw == null || raw.isBlank()) {
            throw new ApiException(400, label + " is required for room and suite bookings.");
        }
        try {
            return java.time.LocalDate.parse(raw.trim());
        } catch (java.time.format.DateTimeParseException ex) {
            throw new ApiException(400, label + " must be YYYY-MM-DD.");
        }
    }

    private void notifyOrderStatusChange(Order order, OrderStatus status) {
        Business business = order.getBusiness();
        if (!business.isWhatsappNotificationsEnabled()) {
            return;
        }
        String phone = order.getCustomerPhone();
        if (phone == null || phone.isBlank()) {
            return;
        }
        outboxService.enqueueOrderStatusWhatsapp(
                order.getId(),
                phone,
                business.getName(),
                status.name()
        );
    }

    private void decrementStock(Map<String, CatalogItem> itemsById, List<OrderLineItem> lines) {
        for (OrderLineItem line : lines) {
            CatalogItem item = itemsById.get(line.getItemId());
            if (item == null || !item.isTrackStock()) {
                continue;
            }
            int next = Math.max(0, item.getUnitsAvailable() - line.getQuantity());
            item.setUnitsAvailable(next);
            if (next == 0) {
                item.setAvailable(false);
            }
            catalogItemRepository.save(item);
            if (item.isLowStock()) {
                outboxService.enqueueRealtime(
                        "orders:" + item.getBusiness().getId(),
                        "LOW_STOCK_ALERT",
                        item.getBusiness().getId(),
                        Map.of(
                                "itemId", item.getId(),
                                "name", item.getName(),
                                "unitsAvailable", item.getUnitsAvailable(),
                                "lowStockThreshold", item.getLowStockThreshold()
                        )
                );
            }
        }
    }

    /**
     * Sync lodging room status for a booking.
     * Unpaid hold → BOOKED (hidden from Stay with us).
     * Paid + today inside [checkIn, checkOut) → OCCUPIED for the paid stay window.
     * Paid + check-in still in the future → BOOKED until the stay starts.
     */
    private boolean syncLodgingRoomStatus(
            List<OrderLineItem> lines,
            Map<String, CatalogItem> itemsById,
            boolean paid
    ) {
        LocalDate today = LocalDate.now();
        boolean any = false;
        for (OrderLineItem line : lines) {
            if (!line.isLodging()) {
                continue;
            }
            CatalogItem item = itemsById.get(line.getItemId());
            if (item == null) {
                continue;
            }
            RoomStatus next = RoomStatus.BOOKED;
            LocalDate checkIn = line.getCheckInDate();
            LocalDate checkOut = line.getCheckOutDate();
            if (paid
                    && checkIn != null
                    && checkOut != null
                    && !checkIn.isAfter(today)
                    && checkOut.isAfter(today)) {
                next = RoomStatus.OCCUPIED;
            }
            item.setRoomStatus(next);
            catalogItemRepository.save(item);
            any = true;
        }
        return any;
    }
}
