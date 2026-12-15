package com.scanny.service;

import com.scanny.dto.OperationsDtos;
import com.scanny.entity.CrmOffer;
import com.scanny.entity.CustomerPhoneSession;
import com.scanny.entity.Order;
import com.scanny.entity.OrderFeedback;
import com.scanny.entity.Reservation;
import com.scanny.entity.RestaurantCustomerMembership;
import com.scanny.exception.ApiException;
import com.scanny.model.enums.OrderStatus;
import com.scanny.model.enums.ReservationStatus;
import com.scanny.repository.CrmOfferRepository;
import com.scanny.repository.CustomerPhoneSessionRepository;
import com.scanny.repository.OrderFeedbackRepository;
import com.scanny.repository.OrderRepository;
import com.scanny.repository.ReservationRepository;
import com.scanny.repository.RestaurantCustomerMembershipRepository;
import com.scanny.security.MerchantAccessService;
import com.scanny.util.CodeUtils;
import com.scanny.util.PhoneUtils;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class CustomerEngagementService {

    private static final Logger log = LoggerFactory.getLogger(CustomerEngagementService.class);
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private final OrderRepository orderRepository;
    private final OrderFeedbackRepository feedbackRepository;
    private final CustomerPhoneSessionRepository phoneSessionRepository;
    private final ReservationRepository reservationRepository;
    private final RestaurantCustomerMembershipRepository membershipRepository;
    private final CrmOfferRepository offerRepository;
    private final CrmOfferService crmOfferService;
    private final MerchantAccessService merchantAccessService;
    private final OutboxService outboxService;
    private final CrmMessagingService crmMessagingService;
    private final int loyaltyRewardThreshold;

    public CustomerEngagementService(
            OrderRepository orderRepository,
            OrderFeedbackRepository feedbackRepository,
            CustomerPhoneSessionRepository phoneSessionRepository,
            ReservationRepository reservationRepository,
            RestaurantCustomerMembershipRepository membershipRepository,
            CrmOfferRepository offerRepository,
            CrmOfferService crmOfferService,
            MerchantAccessService merchantAccessService,
            OutboxService outboxService,
            CrmMessagingService crmMessagingService,
            @Value("${scanny.crm.loyalty.reward-threshold:100}") int loyaltyRewardThreshold
    ) {
        this.orderRepository = orderRepository;
        this.feedbackRepository = feedbackRepository;
        this.phoneSessionRepository = phoneSessionRepository;
        this.reservationRepository = reservationRepository;
        this.membershipRepository = membershipRepository;
        this.offerRepository = offerRepository;
        this.crmOfferService = crmOfferService;
        this.merchantAccessService = merchantAccessService;
        this.outboxService = outboxService;
        this.crmMessagingService = crmMessagingService;
        this.loyaltyRewardThreshold = Math.max(1, loyaltyRewardThreshold);
    }

    @Transactional
    public OperationsDtos.FeedbackResponse submitFeedback(UUID publicId, OperationsDtos.SubmitFeedbackRequest request) {
        Order order = orderRepository.findWithItemsByPublicId(publicId)
                .orElseThrow(() -> new ApiException(404, "Order was not found."));
        if (!PhoneUtils.matches(order.getCustomerPhone(), request.phone())) {
            throw new ApiException(404, "Order was not found.");
        }
        if (feedbackRepository.existsByOrderId(order.getId())) {
            throw new ApiException(409, "Feedback already submitted for this order.");
        }
        if (order.getStatus() != OrderStatus.Completed && order.getStatus() != OrderStatus.Ready) {
            throw new ApiException(400, "Feedback is available after your order is ready or completed.");
        }

        OrderFeedback feedback = new OrderFeedback();
        feedback.setOrderId(order.getId());
        feedback.setBusiness(order.getBusiness());
        feedback.setRating((short) request.rating());
        feedback.setComment(request.comment() != null ? request.comment().trim() : "");
        return OperationsDtos.FeedbackResponse.from(feedbackRepository.save(feedback));
    }

    @Transactional
    public void requestHistoryCode(OperationsDtos.CustomerHistoryRequest request) {
        String phone = PhoneUtils.normalize(request.phone());
        if (phone.isBlank()) {
            throw new ApiException(400, "Phone number is required.");
        }
        CustomerPhoneSession session = phoneSessionRepository.findById(phone).orElseGet(() -> {
            CustomerPhoneSession created = new CustomerPhoneSession();
            created.setPhoneNormalized(phone);
            return created;
        });
        session.setVerifyCode(String.format("%06d", SECURE_RANDOM.nextInt(1_000_000)));
        session.setVerifyExpiresAt(Instant.now().plus(10, ChronoUnit.MINUTES));
        phoneSessionRepository.save(session);
        // Prefer CRM WhatsApp channel (templates / dry-run). Keep outbox enqueue for audit trail only.
        boolean delivered = crmMessagingService.sendHistoryOtp(phone, session.getVerifyCode());
        outboxService.enqueueWhatsapp(phone, "Your Kode verification code is " + session.getVerifyCode());
        // Never log the OTP itself — only delivery outcome.
        if (!delivered) {
            log.info("History OTP for {} generated (WhatsApp not delivered)", phone);
        } else {
            log.info("History OTP for {} generated (channel ok/skipped)", phone);
        }
    }

    @Transactional
    public OperationsDtos.CustomerHistoryResponse verifyHistory(OperationsDtos.CustomerHistoryVerifyRequest request) {
        String phone = PhoneUtils.normalize(request.phone());
        CustomerPhoneSession session = phoneSessionRepository.findById(phone)
                .orElseThrow(() -> new ApiException(401, "Verification code expired. Request a new one."));
        if (session.getVerifyExpiresAt() == null || session.getVerifyExpiresAt().isBefore(Instant.now())) {
            throw new ApiException(401, "Verification code expired. Request a new one.");
        }
        if (session.getVerifyCode() == null || !session.getVerifyCode().equals(request.code().trim())) {
            throw new ApiException(401, "Invalid verification code.");
        }
        String token = CodeUtils.randomToken(32);
        Instant expires = Instant.now().plus(30, ChronoUnit.DAYS);
        session.setVerifiedAt(Instant.now());
        session.setSessionToken(token);
        session.setSessionExpiresAt(expires);
        session.setVerifyCode(null);
        session.setVerifyExpiresAt(null);
        phoneSessionRepository.save(session);

        List<OperationsDtos.CustomerHistoryResponse.CustomerOrderSummary> orders = loadHistoryForPhone(phone);
        return new OperationsDtos.CustomerHistoryResponse(token, expires, orders);
    }

    @Transactional(readOnly = true)
    public OperationsDtos.CustomerHistoryResponse listHistory(String sessionToken) {
        CustomerPhoneSession session = requirePhoneSession(sessionToken);
        return new OperationsDtos.CustomerHistoryResponse(
                sessionToken,
                session.getSessionExpiresAt(),
                loadHistoryForPhone(session.getPhoneNormalized())
        );
    }

    @Transactional(readOnly = true)
    public OperationsDtos.CustomerRewardsResponse rewardsForBusiness(String businessId, String sessionToken) {
        if (businessId == null || businessId.isBlank()) {
            throw new ApiException(400, "Business is required.");
        }
        CustomerPhoneSession session = requirePhoneSession(sessionToken);
        RestaurantCustomerMembership membership = membershipRepository
                .findByBusinessIdAndPhone(businessId, session.getPhoneNormalized())
                .orElse(null);
        if (membership == null) {
            return new OperationsDtos.CustomerRewardsResponse(
                    null, 0, loyaltyRewardThreshold, null, false, List.of()
            );
        }
        Map<String, CrmOffer> offersById = offerRepository.findByBusinessIdOrderByCreatedAtDesc(businessId).stream()
                .collect(Collectors.toMap(CrmOffer::getId, Function.identity(), (a, b) -> a));
        List<OperationsDtos.CustomerRewardsResponse.OpenOfferCode> openOffers = crmOfferService
                .unusedIssuedForMembership(membership.getId())
                .stream()
                .map(issuance -> {
                    CrmOffer offer = offersById.get(issuance.getOfferId());
                    String title = offer != null && offer.getTitle() != null && !offer.getTitle().isBlank()
                            ? offer.getTitle()
                            : "Offer";
                    return new OperationsDtos.CustomerRewardsResponse.OpenOfferCode(
                            issuance.getCode(),
                            title,
                            issuance.getExpiresAt()
                    );
                })
                .toList();
        return new OperationsDtos.CustomerRewardsResponse(
                membership.getId(),
                membership.getLoyaltyPointsBalance(),
                loyaltyRewardThreshold,
                membership.getReferralCode(),
                membership.canReceiveMarketing(),
                openOffers
        );
    }

    private CustomerPhoneSession requirePhoneSession(String sessionToken) {
        return phoneSessionRepository.findBySessionTokenAndSessionExpiresAtAfter(sessionToken, Instant.now())
                .orElseThrow(() -> new ApiException(401, "Session expired."));
    }

    @Transactional
    public OperationsDtos.ReservationResponse createReservation(
            String businessId,
            OperationsDtos.CreateReservationRequest request
    ) {
        var business = merchantAccessService.requireOwnedBusiness(businessId);
        Reservation reservation = new Reservation();
        reservation.setBusiness(business);
        reservation.setCustomerName(request.customerName().trim());
        reservation.setCustomerPhone(request.customerPhone().trim());
        reservation.setPartySize(request.partySize());
        reservation.setReservedAt(request.reservedAt());
        reservation.setNote(request.note() != null ? request.note().trim() : "");
        reservation.setStatus(ReservationStatus.Pending);
        return OperationsDtos.ReservationResponse.from(reservationRepository.save(reservation));
    }

    @Transactional(readOnly = true)
    public List<OperationsDtos.ReservationResponse> listReservations(String businessId) {
        // Access already verified by controller (merchant JWT or staff session).
        return reservationRepository.findByBusinessIdAndReservedAtAfterOrderByReservedAtAsc(businessId, Instant.now().minus(1, ChronoUnit.DAYS))
                .stream()
                .map(OperationsDtos.ReservationResponse::from)
                .toList();
    }

    @Transactional
    public OperationsDtos.ReservationResponse updateReservation(
            String businessId,
            UUID reservationId,
            OperationsDtos.UpdateReservationRequest request
    ) {
        Reservation reservation = reservationRepository.findById(reservationId)
                .orElseThrow(() -> new ApiException(404, "Reservation was not found."));
        if (!reservation.getBusiness().getId().equals(businessId)) {
            throw new ApiException(404, "Reservation was not found.");
        }
        if (request.status() != null) {
            reservation.setStatus(request.status());
        }
        if (request.note() != null) {
            reservation.setNote(request.note().trim());
        }
        if (request.reservedAt() != null) {
            reservation.setReservedAt(request.reservedAt());
        }
        if (request.partySize() != null) {
            reservation.setPartySize(request.partySize());
        }
        return OperationsDtos.ReservationResponse.from(reservationRepository.save(reservation));
    }

    private List<OperationsDtos.CustomerHistoryResponse.CustomerOrderSummary> loadHistoryForPhone(String phone) {
        Instant cutoff = Instant.now().minus(90, ChronoUnit.DAYS);
        return orderRepository.findAll().stream()
                .filter(order -> order.getCreatedAt().isAfter(cutoff))
                .filter(order -> PhoneUtils.matches(order.getCustomerPhone(), phone))
                .sorted((a, b) -> b.getCreatedAt().compareTo(a.getCreatedAt()))
                .limit(50)
                .map(order -> new OperationsDtos.CustomerHistoryResponse.CustomerOrderSummary(
                        order.getPublicId(),
                        order.getBusinessName(),
                        order.getTotal(),
                        order.getStatus(),
                        order.getCreatedAt()
                ))
                .toList();
    }
}
