# Kode integrations — stub now, live later

All external rails run in **stub mode by default**. Checkout, offers, receipts, CRM, and accounting keep working locally. When you receive API credentials, flip the matching `*_MODE` / `*_ENABLED` flags and fill secrets — no product rewrite.

| Rail | Default | Go-live switch | Code seam |
|------|---------|----------------|-----------|
| MTN MoMo | stub | `MTN_MOMO_MODE=live` + API keys | `MtnMomoPaymentProvider#initiateLive` |
| Airtel Money | stub | `AIRTEL_MONEY_MODE=live` + API keys | `AirtelMoneyPaymentProvider#initiateLive` |
| EFRIS | stub | `EFRIS_ENABLED=true` + merchant TIN/device | `EfrisApiClient` |
| Email | stub | `EMAIL_MODE=live` + `MAIL_*` (SendGrid) | `StubMailDeliveryService` |
| SMS | stub | `CRM_SMS_MODE=live` + `AFRICAS_TALKING_USERNAME` + `CRM_SMS_API_KEY` | `SmsCrmOutboundChannel#sendLive` (Africa's Talking) |
| Bank payouts | stub | `BANK_PAYOUT_MODE=live` | `StubBankPayoutProvider` → live client |
| WhatsApp | off | `WHATSAPP_ENABLED=true` + Meta token | `WhatsAppNotificationService` (rent: `rent_urgent` / `rent_lease_expiry` templates) |

## Check status

Authenticated merchant/admin:

```http
GET /api/integrations/readiness
```

## Env template

See root `.env.example` — every rail has stub defaults. Production should set `PAYMENTS_FALLBACK_TO_STUB=false` only after MTN/Airtel live clients are verified.

## Go-live order (recommended)

1. Email (SendGrid SMTP)  
2. EFRIS sandbox → prod  
3. MTN collection + webhooks  
4. Airtel collection + webhooks  
5. SMS (Africa's Talking: `CRM_SMS_MODE=live` + username + API key)  
6. Bank payout API  
7. Rent WhatsApp templates (`kode_rent_urgent_v1` / `kode_rent_lease_v1` — falls back to sample until APPROVED)
