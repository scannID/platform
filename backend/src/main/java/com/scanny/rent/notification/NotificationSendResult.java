package com.scanny.rent.notification;

/**
 * Outcome of a {@link NotificationSender#send} attempt.
 */
public record NotificationSendResult(Status status, String errorMessage) {

    public enum Status { SENT, FAILED, SKIPPED }

    public static NotificationSendResult sent() {
        return new NotificationSendResult(Status.SENT, null);
    }

    public static NotificationSendResult failed(String errorMessage) {
        return new NotificationSendResult(Status.FAILED, errorMessage);
    }

    public static NotificationSendResult skipped(String reason) {
        return new NotificationSendResult(Status.SKIPPED, reason);
    }

    public boolean isSent() {
        return status == Status.SENT;
    }
}
