import { type FormEvent, useEffect, useRef, useState } from "react";
import {
  Home,
  CreditCard,
  Receipt,
  MessageCircleQuestion,
  Inbox,
  ChevronRight,
  ArrowLeft,
  Building2,
  Phone,
  Smartphone,
  UserRound,
  Megaphone,
  Check as CheckIcon,
  Clock as ClockIcon,
  X as XIcon,
  Printer,
  Trash2,
} from "lucide-react";
import { rentPublicApi } from "./api";
import type {
  TenantPayContext,
  UnitPickOption,
  InitiateRentPaymentResponse,
  PaymentSummary,
  MaintenanceRequest,
  TenantBroadcastMessage,
  PayablePeriod,
} from "./types";
import { MonthsPicker, periodAvailable, monthName, type MonthsLeaseInfo } from "./RentMonthsPicker";
import TenantHome, { NoticeInbox } from "./TenantHome";
import VacantUnitsShowcase from "./VacantUnitsShowcase";
import PropertyViewPayment from "./PropertyViewPayment";
import { DanceLoader } from "../components/DanceLoader";
import { MoMoPhoneInput } from "../components/MoMoPhoneInput";
import { ConfirmDialog } from "../components/ConfirmDialog";
import "./RentPayPage.css";

// ── Helpers ───────────────────────────────────────────────────────────────

function money(n: number, currency: string) {
  return `${n.toLocaleString()} ${currency}`;
}

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString([], {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

function periodLabel(label: string | null) {
  if (!label) return "";
  try {
    const [y, m] = label.split("-");
    return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString([], {
      month: "long",
      year: "numeric",
    });
  } catch {
    return label;
  }
}

function statusText(s: string | null) {
  switch (s) {
    case "PAID":
      return "✓ Paid";
    case "OVERDUE":
      return "! Late";
    case "PARTIAL":
      return "~ Partial";
    case "WAIVED":
      return "Waived";
    case "UNPAID":
      return "Unpaid";
    default:
      return "No charge";
  }
}

/** Leading run of months that can be paid now (a month in progress blocks later ones). */
function payablePrefix(periods: PayablePeriod[]): PayablePeriod[] {
  const out: PayablePeriod[] = [];
  for (const p of periods) {
    if (!p.payable) break;
    out.push(p);
  }
  return out;
}

/** Everything due now — arrears and the current month; advance months are opt-in. */
function defaultSelection(periods: PayablePeriod[]): string[] {
  return payablePrefix(periods)
    .filter((p) => p.kind !== "ADVANCE")
    .map((p) => p.periodLabel);
}

// ── Tab type ──────────────────────────────────────────────────────────────

type Tab = "home" | "pay" | "receipts" | "maintenance" | "inbox";
type PayPhase = "form" | "pending" | "confirmed";
type PayMode = "current" | "ahead";
type AmountMode = "full" | "partial";

// ── Main component ─────────────────────────────────────────────────────────

export default function RentPayPage({ token }: { token: string }) {
  // ── Boot ────────────────────────────────────────────────────────────────
  const [ctx, setCtx] = useState<TenantPayContext | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [booting, setBooting] = useState(true);

  // ── Navigation ──────────────────────────────────────────────────────────
  const [tab, setTab] = useState<Tab>("home");
  const [selectedUnit] = useState<UnitPickOption | null>(null);
  const [pickingUnit, setPickingUnit] = useState(false);
  const [showPaymentGate, setShowPaymentGate] = useState(false);
  const [hasPayedViewingFee, setHasPayedViewingFee] = useState(false);
  const [selectedReceiptRef, setSelectedReceiptRef] = useState<string | null>(
    null,
  )
  /** Receipt refs deleted by the user on this device (payment records stay on server). */
  const [hiddenReceiptRefs, setHiddenReceiptRefs] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem(`rp-hidden-receipts:${token}`)
      return raw ? new Set<string>(JSON.parse(raw)) : new Set<string>()
    } catch {
      return new Set<string>()
    }
  })
  const [deleteReceiptTarget, setDeleteReceiptTarget] = useState<PaymentSummary | null>(null)
  /** Receipt refs already opened — badge only counts unseen ones. */
  const [seenReceiptRefs, setSeenReceiptRefs] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem(`rp-seen-receipts:${token}`)
      if (!raw) return new Set()
      const parsed = JSON.parse(raw) as string[]
      return new Set(Array.isArray(parsed) ? parsed : [])
    } catch {
      return new Set()
    }
  })
  /** Unread manager broadcasts — vanish from inbox after tap/read. */
  const [inboxBroadcasts, setInboxBroadcasts] = useState<TenantBroadcastMessage[]>([])
  /** Notice badge clears after opening inbox (same as receipts). */
  const [noticeSeen, setNoticeSeen] = useState(() => {
    try {
      return localStorage.getItem(`rp-seen-notice:${token}`) === '1'
    } catch {
      return false
    }
  })

  // ── Pay ─────────────────────────────────────────────────────────────────
  const [payPhase, setPayPhase] = useState<PayPhase>("form");
  const [payMode, setPayMode] = useState<PayMode>("current");
  const [amountMode, setAmountMode] = useState<AmountMode>("full");
  /** Months the tenant can pay now (arrears, current, up to two ahead) and which are ticked. */
  const [periods, setPeriods] = useState<PayablePeriod[]>([]);
  const [leaseInfo, setLeaseInfo] = useState<MonthsLeaseInfo | null>(null);
  const [selectedLabels, setSelectedLabels] = useState<string[]>([]);
  /** True = pay by choosing months; false = legacy single-month / partial-amount form. */
  const [useMonths, setUseMonths] = useState(true);
  const selectionTouchedRef = useRef(false);
  const [phone, setPhone] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [payResult, setPayResult] =
    useState<InitiateRentPaymentResponse | null>(null);
  /** Receipt of the payment just made, so it can be opened from the Receipts tab right away. */
  const [lastReceipt, setLastReceipt] = useState<{
    p: PaymentSummary;
    period: string | null;
    periodRange: string | null;
    totalRent: number | null;
    balance: number | null;
  } | null>(null);
  // Manager-uploaded property logo (falls back to the Koddly mark when none is set).
  const [hasPropertyLogo, setHasPropertyLogo] = useState(false);
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    const img = new Image();
    img.onload = () => { if (!cancelled) setHasPropertyLogo(true); };
    img.onerror = () => { if (!cancelled) setHasPropertyLogo(false); };
    img.src = rentPublicApi.logoUrl(token);
    return () => { cancelled = true; };
  }, [token]);
  const logoSrc = hasPropertyLogo ? rentPublicApi.logoUrl(token) : "/koddlylogo3.png";
  const [pollStatus, setPollStatus] = useState<
    "Pending" | "Completed" | "Failed"
  >("Pending");

  // ── Maintenance ──────────────────────────────────────────────────────────
  const [maintRequests, setMaintRequests] = useState<MaintenanceRequest[]>([]);
  const [maintTitle, setMaintTitle] = useState("");
  const [maintDesc, setMaintDesc] = useState("");
  const [maintSubmitting, setMaintSubmitting] = useState(false);
  const [maintSuccess, setMaintSuccess] = useState(false);
  const [maintError, setMaintError] = useState<string | null>(null);

  // Load context + maintenance requests
  useEffect(() => {
    let cancelled = false;
    rentPublicApi
      .resolvePayContext(token)
      .then((data) => {
        if (cancelled) return;
        console.log('[RentPayPage] Context resolved:', data);
        setCtx(data);
        if (data.tokenType === "property") {
          console.log('[RentPayPage] Property QR detected, showing payment gate');
          setPickingUnit(true);
          setShowPaymentGate(true);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('[RentPayPage] Failed to resolve context:', err);
        setLoadError(err instanceof Error ? err.message : "QR link not found");
      })
      .finally(() => {
        if (!cancelled) setBooting(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  // Property QR gate: keep the viewing fee / pause state in sync with the manager's Config
  // (re-check on tab focus and every few seconds while the gate is showing).
  const onViewingGate = ctx?.tokenType === "property" && showPaymentGate && !hasPayedViewingFee;
  useEffect(() => {
    if (!onViewingGate) return;
    let cancelled = false;
    const sync = () => {
      if (cancelled || document.hidden) return;
      rentPublicApi
        .resolvePayContext(token)
        .then((fresh) => {
          if (cancelled) return;
          setCtx((prev) =>
            prev &&
            prev.viewingFeeUgx === fresh.viewingFeeUgx &&
            prev.viewingsPaused === fresh.viewingsPaused
              ? prev
              : prev
                ? { ...prev, viewingFeeUgx: fresh.viewingFeeUgx, viewingsPaused: fresh.viewingsPaused }
                : fresh,
          );
        })
        .catch(() => {});
    };
    const timer = window.setInterval(sync, 8000);
    document.addEventListener("visibilitychange", sync);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [onViewingGate, token]);

  // Queries (maintenance) — poll so progress / assignee update in near real time
  useEffect(() => {
    let cancelled = false;
    const refresh = () => {
      if (cancelled || document.hidden) return;
      rentPublicApi
        .listMyMaintenance(token)
        .then((items) => {
          if (!cancelled) setMaintRequests(items);
        })
        .catch(() => {});
    };
    refresh();
    // Faster while the Queries tab is open; still refresh in background for badge/progress.
    const ms = tab === "maintenance" ? 3000 : 8000;
    const id = window.setInterval(refresh, ms);
    const onVisible = () => {
      if (!document.hidden) refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [token, tab]);

  // Unread broadcasts for inbox badge / list (tenant pay tokens only)
  useEffect(() => {
    if (!ctx?.tenantId) {
      setInboxBroadcasts([]);
      return;
    }
    let cancelled = false;
    const refresh = () => {
      if (cancelled || document.hidden) return;
      rentPublicApi
        .listMyBroadcasts(token)
        .then((res) => {
          if (!cancelled) setInboxBroadcasts(res.broadcasts ?? []);
        })
        .catch(() => {
          if (!cancelled) setInboxBroadcasts([]);
        });
    };
    refresh();
    const ms = tab === "inbox" ? 3000 : 10000;
    const id = window.setInterval(refresh, ms);
    const onVisible = () => {
      if (!document.hidden) refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [token, tab, ctx?.tenantId]);

  // Opening the inbox counts as seeing every announcement in it, even if the
  // tenant never dismisses them. Tracked in a ref so each one is reported once.
  const reportedSeenRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (tab !== "inbox") return;
    const unseen = inboxBroadcasts.filter(
      (b) => !b.readAt && !reportedSeenRef.current.has(b.id),
    );
    if (unseen.length === 0) return;
    const seenAt = new Date().toISOString();
    for (const b of unseen) {
      reportedSeenRef.current.add(b.id);
      rentPublicApi.markBroadcastRead(token, b.id).catch(() => {
        reportedSeenRef.current.delete(b.id); // retry on the next poll
      });
    }
    setInboxBroadcasts((prev) =>
      prev.map((b) =>
        !b.readAt && unseen.some((u) => u.id === b.id) ? { ...b, readAt: seenAt } : b,
      ),
    );
  }, [tab, inboxBroadcasts, token]);

  // Keep balances, statuses and the payable months live: a payment recorded by the
  // manager, a status flipping to overdue, or a stub/MoMo payment completing all show
  // up here without the tenant refreshing the page.
  useEffect(() => {
    if (!ctx?.tenantId) {
      setPeriods([]);
      return;
    }
    let cancelled = false;
    const load = () => {
      if (cancelled || document.hidden) return;
      rentPublicApi
        .listPayablePeriods(token, null)
        .then((r) => {
          if (cancelled) return;
          setPeriods(r.periods ?? []);
          setLeaseInfo({
            leaseEnd: r.leaseEnd ?? null,
            leaseStatus: r.leaseStatus ?? null,
            renewalBlocked: r.renewalBlocked ?? null,
            noticeEffectiveDate: r.noticeEffectiveDate ?? null,
          });
        })
        .catch(() => {});
      rentPublicApi
        .resolvePayContext(token)
        .then((data) => {
          if (!cancelled) setCtx(data);
        })
        .catch(() => {});
    };
    load();
    const id = window.setInterval(load, 8000);
    const onVisible = () => {
      if (!document.hidden) load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [token, ctx?.tenantId]);

  // Keep the ticked months valid as the list changes. Until the tenant chooses, default
  // to everything due now (arrears + current month); advance months are opt-in.
  const periodsRef = useRef<PayablePeriod[]>([]);
  // Synced in an effect (not during render) so the payPhase effect below can read the latest list.
  useEffect(() => {
    periodsRef.current = periods;
  }, [periods]);
  useEffect(() => {
    setSelectedLabels((prev) => {
      const prefix = payablePrefix(periods);
      if (!selectionTouchedRef.current) return defaultSelection(periods);
      const count = prefix.filter((p) => prev.includes(p.periodLabel)).length;
      return prefix.slice(0, count).map((p) => p.periodLabel);
    });
  }, [periods]);

  // After a payment finishes, go back to the default selection for the next one.
  useEffect(() => {
    if (payPhase !== "form") return;
    selectionTouchedRef.current = false;
    setUseMonths(true);
    setSelectedLabels(defaultSelection(periodsRef.current));
  }, [payPhase]);

  // ── Poll payment ─────────────────────────────────────────────────────────
  useEffect(() => {
    if (payPhase !== "pending" || !payResult?.transactionRef) return;
    let cancelled = false;
    let attempts = 0;
    function poll() {
      if (cancelled || attempts >= 24) return;
      attempts++;
      rentPublicApi
        .pollPaymentStatus(payResult!.transactionRef)
        .then((s) => {
          if (cancelled) return;
          if (s.status === "Completed") {
            setPollStatus("Completed");
            setPayPhase("confirmed");
          } else if (s.status === "Failed") {
            setPollStatus("Failed");
            setPayPhase("confirmed");
          } else setTimeout(poll, 5000);
        })
        .catch(() => {
          if (!cancelled) setTimeout(poll, 5000);
        });
    }
    setTimeout(poll, 5000);
    return () => {
      cancelled = true;
    };
  }, [payPhase, payResult, token]);

  // Refresh pay context once a payment confirms so coveredPeriods, donut
  // ("days to next due"), balance, and receipts update immediately.
  useEffect(() => {
    if (payPhase !== "confirmed" || pollStatus !== "Completed") return;
    let cancelled = false;
    rentPublicApi
      .resolvePayContext(token)
      .then((data) => {
        if (!cancelled) setCtx(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [payPhase, pollStatus, token]);

  // ── Pay submit ────────────────────────────────────────────────────────────
  async function handlePay(e: FormEvent) {
    e.preventDefault();
    if (!ctx) return;
    setFormError(null);
    setSubmitting(true);

    // Month-picker flow: pay the ticked months in full with one prompt.
    if (useMonths && periods.length > 0) {
      if (selectedLabels.length === 0) {
        setFormError("Select at least one month to pay");
        setSubmitting(false);
        return;
      }
      // Optional: pay only part of the ticked months (applied to the oldest month first).
      let partial: number | undefined;
      if (ctx.partialPaymentAllowed && amountMode === "partial") {
        const parsed = parseInt(payAmount.replace(/,/g, ""), 10);
        if (!payAmount.trim() || isNaN(parsed) || parsed <= 0) {
          setFormError("Enter the amount you want to pay now");
          setSubmitting(false);
          return;
        }
        if (parsed > selectedTotal) {
          setFormError(`Cannot exceed ${money(selectedTotal, ctx.currency)}`);
          setSubmitting(false);
          return;
        }
        if (parsed < selectedTotal) {
          if (ctx.minPaymentAmount && parsed < ctx.minPaymentAmount) {
            setFormError(`Minimum is ${money(ctx.minPaymentAmount, ctx.currency)}`);
            setSubmitting(false);
            return;
          }
          partial = parsed;
        }
      }
      try {
        const res = await rentPublicApi.initiatePayment(
          token,
          { customerPhone: phone.trim(), periodLabels: selectedLabels, amount: partial },
          selectedUnit?.unitId ?? ctx.unitId ?? undefined,
          null,
        );
        if (!res.success) {
          setFormError(res.message);
          return;
        }
        setPayResult(res);
        setPollStatus("Pending");
        setPayPhase("pending");
      } catch (err) {
        setFormError(err instanceof Error ? err.message : "Could not start payment");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const owed = ctx.balance ?? 0;
    const pending = ctx.pendingAmount ?? 0;
    const available = Math.max(0, owed - pending);
    let amount: number | undefined;

    if (payMode === "ahead") {
      // Pay-ahead: always the full monthly rent for the next period
      amount = ctx.totalRent ?? undefined;
    } else {
      if (available <= 0) {
        setFormError(
          pending > 0
            ? "A payment for this month is already in progress. Wait for it to finish."
            : "This month is already fully paid",
        );
        setSubmitting(false);
        return;
      }
      if (ctx.partialPaymentAllowed && amountMode === "partial") {
        const parsed = parseInt(payAmount.replace(/,/g, ""), 10);
        if (!payAmount.trim() || isNaN(parsed) || parsed <= 0) {
          setFormError("Enter a valid partial amount");
          setSubmitting(false);
          return;
        }
        if (parsed > available) {
          setFormError(`Cannot exceed ${money(available, ctx.currency)}`);
          setSubmitting(false);
          return;
        }
        if (parsed >= available) {
          amount = available;
        } else {
          if (ctx.minPaymentAmount && parsed < ctx.minPaymentAmount) {
            setFormError(
              `Minimum is ${money(ctx.minPaymentAmount, ctx.currency)}`,
            );
            setSubmitting(false);
            return;
          }
          amount = parsed;
        }
      } else {
        // Full remaining available for current period
        amount = available;
      }
    }
    try {
      const res = await rentPublicApi.initiatePayment(
        token,
        {
          customerPhone: phone.trim(),
          amount,
          payAhead: payMode === "ahead" || undefined,
        },
        selectedUnit?.unitId ?? ctx.unitId ?? undefined,
        null,
      );
      if (!res.success) {
        setFormError(res.message);
        return;
      }
      setPayResult(res);
      setPollStatus("Pending");
      setPayPhase("pending");
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Could not start payment",
      );
    } finally {
      setSubmitting(false);
    }
  }

  // ── Maintenance submit ────────────────────────────────────────────────────
  async function handleMaintSubmit(e: FormEvent) {
    e.preventDefault();
    if (!maintTitle.trim()) return;
    setMaintSubmitting(true);
    setMaintError(null);
    try {
      const req = await rentPublicApi.submitMaintenance(token, {
        title: maintTitle.trim(),
        description: maintDesc.trim() || undefined,
        tenantName: ctx?.tenantFirstName ?? undefined,
      });
      setMaintRequests((prev) => [req, ...prev]);
      setMaintTitle("");
      setMaintDesc("");
      setMaintSuccess(true);
      setTimeout(() => setMaintSuccess(false), 3000);
    } catch (err) {
      setMaintError(
        err instanceof Error ? err.message : "Could not submit request",
      );
    } finally {
      setMaintSubmitting(false);
    }
  }

  // ── Screens ───────────────────────────────────────────────────────────────

  if (booting) {
    return (
      <div
        className="rp-page"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "column",
          minHeight: "100dvh",
        }}
      >
        <DanceLoader label="Loading your account…" size={100} />
      </div>
    );
  }

  if (loadError || !ctx) {
    return (
      <div
        className="rp-page"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
        }}
      >
        <div style={{ maxWidth: 380, textAlign: "center" }}>
          <div style={{ fontSize: 42, marginBottom: 16 }}>🏚️</div>
          <h1 style={{ margin: "0 0 8px", fontSize: 20, fontWeight: 800 }}>
            Link unavailable
          </h1>
          <p
            style={{
              margin: 0,
              fontSize: 14,
              color: "var(--rp-muted)",
              lineHeight: 1.6,
            }}
          >
            {loadError ??
              "This QR code could not be found. Please scan again or contact your landlord."}
          </p>
        </div>
      </div>
    );
  }

  // ── Unit picker (property QR) ─────────────────────────────────────────────
  if (pickingUnit) {
    console.log('[RentPayPage] pickingUnit=true, showPaymentGate=', showPaymentGate, 'hasPayedViewingFee=', hasPayedViewingFee);
    
    // Show payment gate first for property QR scans
    if (showPaymentGate && !hasPayedViewingFee) {
      console.log('[RentPayPage] Rendering PropertyViewPayment');
      return (
        <PropertyViewPayment
          propertyToken={token}
          viewingFee={ctx.viewingFeeUgx ?? 5000}
          paused={ctx.viewingsPaused === true}          onPaymentSuccess={() => {
            setHasPayedViewingFee(true);
            setShowPaymentGate(false);
          }}
        />
      );
    }

    console.log('[RentPayPage] Rendering VacantUnitsShowcase with', ctx.units.length, 'units');
    // Show vacant units after payment
    return (
      <VacantUnitsShowcase
        propertyName={ctx.propertyName}
        propertyAddress={ctx.propertyName}
        city={ctx.propertyName}
        units={ctx.units}
        currency={ctx.currency}
        ownerName={ctx.ownerName}
        ownerPhone={ctx.ownerPhone ?? undefined}
      />
    );
  }
  // ── Main app ──────────────────────────────────────────────────────────────

  const balance = ctx.balance ?? 0;
  const pendingAmount = ctx.pendingAmount ?? 0;
  /** Still allowed to start a new pay (excludes in-flight MoMo prompts). */
  const availableToPay = Math.max(0, balance - pendingAmount);
  const paidAmount = ctx.paidAmount ?? 0;
  const totalRent = ctx.totalRent ?? 0;
  /** Paying by ticking months (default) rather than the legacy single-month form. */
  const monthsMode = useMonths && periods.length > 0;
  const selectedTotal = periods
    .filter((p) => selectedLabels.includes(p.periodLabel))
    .reduce((sum, p) => sum + periodAvailable(p), 0);
  const sc = ctx.chargeStatus;
  const isPaid = sc === "PAID" || sc === "WAIVED";
  const isOverdue = sc === "OVERDUE";
  const unitLabel = selectedUnit?.unitNumber ?? ctx.unitNumber;
  const receipts = (ctx.recentPayments ?? []).filter(
    (p) => !hiddenReceiptRefs.has(p.transactionRef),
  );

  function deleteReceipt(ref: string) {
    setHiddenReceiptRefs((prev) => {
      const next = new Set(prev);
      next.add(ref);
      try {
        localStorage.setItem(`rp-hidden-receipts:${token}`, JSON.stringify([...next]));
      } catch {
        /* ignore quota */
      }
      return next;
    });
    setSelectedReceiptRef((curr) => (curr === ref ? null : curr));
    setDeleteReceiptTarget(null);
  }
  // Everything paid across every rent cycle, and the date span of the current cycle (for receipts).
  // Last day already covered by a paid cycle - paying forward starts after this.
  const paidThrough = (ctx.coveredPeriods ?? [])
    .filter((c) => !c.status || c.status === "PAID" || c.status === "WAIVED")
    .map((c) => c.end)
    .sort()
    .pop() ?? null;
  const totalPaidToDate = (ctx.coveredPeriods ?? []).reduce((a, c) => a + (c.amountPaid ?? 0), 0);
  const cycleRange =
    ctx.periodStart && ctx.dueDate ? ` – ` : null;
  const unseenReceiptCount = receipts.filter(
    (p) => p.transactionRef && !seenReceiptRefs.has(p.transactionRef),
  ).length

  function openReceiptsTab() {
    setTab("receipts")
    const refs = receipts
      .map((p) => p.transactionRef)
      .filter((r): r is string => Boolean(r))
    if (refs.length === 0) return
    setSeenReceiptRefs((prev) => {
      const next = new Set(prev)
      refs.forEach((r) => next.add(r))
      try {
        localStorage.setItem(
          `rp-seen-receipts:${token}`,
          JSON.stringify([...next]),
        )
      } catch {
        /* ignore quota */
      }
      return next
    })
  }

  function openInboxTab() {
    setTab("inbox")
    if (ctx?.noticeEffectiveDate) {
      setNoticeSeen(true)
      try {
        localStorage.setItem(`rp-seen-notice:${token}`, "1")
      } catch {
        /* ignore */
      }
    }
  }

  async function dismissBroadcast(receiptId: string) {
    setInboxBroadcasts((prev) => prev.filter((b) => b.id !== receiptId))
    try {
      await rentPublicApi.dismissBroadcast(token, receiptId)
    } catch {
      rentPublicApi
        .listMyBroadcasts(token)
        .then((res) => setInboxBroadcasts(res.broadcasts ?? []))
        .catch(() => {})
    }
  }

  const inboxBadgeCount =
    inboxBroadcasts.filter((b) => !b.readAt).length +
    (ctx?.noticeEffectiveDate && !noticeSeen ? 1 : 0)
  const showInbox =
    Boolean(ctx?.noticeEffectiveDate) || inboxBroadcasts.length > 0 || noticeSeen

  const periodReceipts = receipts.filter(
    (p) =>
      !ctx.periodLabel ||
      !p.periodLabel ||
      p.periodLabel === ctx.periodLabel ||
      p.periodLabel.split(",").map((s) => s.trim()).includes(ctx.periodLabel),
  );

  // Derive status props for TenantHome
  const statusKey: "paid" | "overdue" | "partial" | "unpaid" = isPaid
    ? "paid"
    : isOverdue
      ? "overdue"
      : sc === "PARTIAL"
        ? "partial"
        : "unpaid";
  const statusLabel = isPaid
    ? "✓ Paid"
    : isOverdue
      ? "! Late"
      : sc === "PARTIAL"
        ? "~ Partial"
        : statusText(sc);

  return (
    <div className="rp-page">
      {/* ── Topbar (matches restaurant customer app) ── */}
      <header className="rp-topbar">
        <div className="rp-brand">
          <img src={logoSrc} alt="" className="rp-brand-logo" style={hasPropertyLogo ? { objectFit: "contain", borderRadius: 8 } : undefined} />
          <h1 className="rp-brand-text">
            <span className="rp-brand-name">{hasPropertyLogo ? ctx.propertyName : "Koddly"}</span>
            <span className="rp-brand-biz">
              {ctx.tenantFirstName
                ? `Hi, ${ctx.tenantFirstName}`
                : ctx.propertyName}
              {unitLabel ? ` · Unit ${unitLabel}` : ""}
            </span>
          </h1>
        </div>
        <div className="rp-topbar-actions">
          {ctx.tokenType === "property" && (
            <button
              type="button"
              className="rp-icon-btn"
              title="Change unit"
              aria-label="Change unit"
              onClick={() => setPickingUnit(true)}
            >
              <ArrowLeft size={15} />
            </button>
          )}
          <button
            type="button"
            className={`rp-icon-btn${tab === "home" ? " active" : ""}`}
            onClick={() => setTab("home")}
            title="Home"
            aria-label="Home"
          >
            <Home size={15} />
          </button>
          <button
            type="button"
            className={`rp-icon-btn${tab === "pay" ? " active" : ""}`}
            onClick={() => setTab("pay")}
            title="Pay"
            aria-label="Pay"
          >
            <CreditCard size={15} />
          </button>
          <button
            type="button"
            className={`rp-icon-btn${tab === "receipts" ? " active" : ""}`}
            onClick={openReceiptsTab}
            title={
              unseenReceiptCount > 0
                ? `${unseenReceiptCount} new receipt${unseenReceiptCount !== 1 ? "s" : ""}`
                : `${receipts.length} receipt${receipts.length !== 1 ? "s" : ""}`
            }
            aria-label={
              unseenReceiptCount > 0
                ? `${unseenReceiptCount} new receipts`
                : `${receipts.length} receipts`
            }
          >
            <Receipt size={15} />
            {unseenReceiptCount > 0 && (
              <span className="rp-badge">
                {unseenReceiptCount > 9 ? "9+" : unseenReceiptCount}
              </span>
            )}
          </button>
          <button
            type="button"
            className={`rp-icon-btn${tab === "maintenance" ? " active" : ""}`}
            onClick={() => setTab("maintenance")}
            title="Queries"
            aria-label="Queries"
          >
            <MessageCircleQuestion size={15} />
            {maintRequests.filter((r) => r.status !== "CLOSED").length > 0 && (
              <span className="rp-badge">
                {(() => {
                  const n = maintRequests.filter((r) => r.status !== "CLOSED").length;
                  return n > 9 ? "9+" : n;
                })()}
              </span>
            )}
          </button>
          {showInbox && (
            <button
              type="button"
              className={`rp-icon-btn${tab === "inbox" ? " active" : ""}`}
              onClick={openInboxTab}
              title="Inbox"
              aria-label={
                inboxBadgeCount > 0
                  ? `Inbox — ${inboxBadgeCount} new`
                  : "Inbox"
              }
            >
              <Inbox size={15} />
              {inboxBadgeCount > 0 && (
                <span className="rp-badge">
                  {inboxBadgeCount > 9 ? "9+" : inboxBadgeCount}
                </span>
              )}
            </button>
          )}
        </div>
      </header>

      {/* ── Content ── */}
      {tab === "home" && (
        <div className="rp-section">
          <TenantHome
            ctx={ctx}
            statusKey={statusKey}
            statusLabel={statusLabel}
            onPay={() => setTab("pay")}
          />
        </div>
      )}

      {tab === "pay" && (
        <div className="rp-section">
          {payPhase === "form" && (
            <>
              {/* ── Header ── */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  marginBottom: 16,
                }}
              >
                <button
                  type="button"
                  onClick={() => setTab("home")}
                  style={{
                    background: "none",
                    border: "none",
                    color: "var(--rp-muted)",
                    cursor: "pointer",
                    padding: 0,
                    display: "flex",
                    alignItems: "center",
                  }}
                >
                  <ArrowLeft size={18} />
                </button>
                <div>
                  <p style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>
                    {payMode === "ahead"
                      ? `Pay ahead · ${money(ctx.totalRent ?? 0, ctx.currency)}`
                      : money(availableToPay > 0 ? availableToPay : balance, ctx.currency)}
                  </p>
                  <p
                    style={{
                      margin: 0,
                      fontSize: 12,
                      color: "var(--rp-muted)",
                    }}
                  >
                    {ctx.propertyName}
                    {unitLabel ? ` · Unit ${unitLabel}` : ""}
                    {ctx.periodLabel
                      ? ` · ${periodLabel(ctx.periodLabel)}`
                      : ""}
                  </p>
                </div>
              </div>

              {/* ── Due date info banner (the month picker already shows due dates) ── */}
              {!monthsMode && ctx.dueDate && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "10px 14px",
                    borderRadius: 12,
                    marginBottom: 14,
                    background: isOverdue
                      ? "color-mix(in srgb, var(--rp-red) 10%, transparent)"
                      : isPaid
                        ? "color-mix(in srgb, var(--rp-green) 8%, transparent)"
                        : "color-mix(in srgb, var(--rp-blue) 8%, transparent)",
                    border: `1px solid ${isOverdue ? "color-mix(in srgb, var(--rp-red) 25%, transparent)" : isPaid ? "color-mix(in srgb, var(--rp-green) 25%, transparent)" : "color-mix(in srgb, var(--rp-blue) 25%, transparent)"}`,
                  }}
                >
                  <div>
                    <p
                      style={{
                        margin: 0,
                        fontSize: 11,
                        fontWeight: 600,
                        color: "var(--rp-muted)",
                        textTransform: "uppercase",
                        letterSpacing: "0.05em",
                      }}
                    >
                      {isPaid
                        ? "Paid through"
                        : isOverdue
                          ? "Was due"
                          : "Rent due"}
                    </p>
                    <p
                      style={{
                        margin: "2px 0 0",
                        fontSize: 14,
                        fontWeight: 800,
                        color: isOverdue ? "var(--rp-red)" : "var(--rp-text)",
                      }}
                    >
                      {new Date(ctx.dueDate).toLocaleDateString([], {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      })}
                    </p>
                  </div>
                  {ctx.daysRemaining != null && !isPaid && (
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        padding: "4px 10px",
                        borderRadius: 999,
                        background: isOverdue
                          ? "var(--rp-red)"
                          : ctx.daysRemaining <= 3
                            ? "#f59e0b"
                            : "var(--rp-blue)",
                        color: "#fff",
                      }}
                    >
                      {ctx.daysRemaining < 0
                        ? `${Math.abs(ctx.daysRemaining)}d late`
                        : ctx.daysRemaining === 0
                          ? "due today"
                          : `${ctx.daysRemaining}d left`}
                    </span>
                  )}
                  {isPaid && (
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        padding: "4px 10px",
                        borderRadius: 999,
                        background: "var(--rp-green)",
                        color: "#fff",
                      }}
                    >
                      ✓ Paid
                    </span>
                  )}
                </div>
              )}

              {/* ── This month's payment tracker ── */}
              {!monthsMode && payMode === "current" && totalRent > 0 && (
                <div className="rp-card" style={{ marginBottom: 14 }}>
                  <p className="rp-section-heading" style={{ marginBottom: 8 }}>
                    {ctx.periodLabel
                      ? periodLabel(ctx.periodLabel)
                      : "This period"}
                  </p>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 8,
                      fontSize: 13,
                      marginBottom: 8,
                    }}
                  >
                    <span style={{ color: "var(--rp-muted)" }}>Monthly rent</span>
                    <strong>{money(totalRent, ctx.currency)}</strong>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 8,
                      fontSize: 13,
                      marginBottom: 8,
                    }}
                  >
                    <span style={{ color: "var(--rp-muted)" }}>Paid so far</span>
                    <strong style={{ color: "var(--rp-green)" }}>
                      {money(paidAmount, ctx.currency)}
                    </strong>
                  </div>
                  {pendingAmount > 0 && (
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 8,
                        fontSize: 13,
                        marginBottom: 8,
                      }}
                    >
                      <span style={{ color: "var(--rp-muted)" }}>
                        Pending (in progress)
                      </span>
                      <strong style={{ color: "var(--rp-amber)" }}>
                        {money(pendingAmount, ctx.currency)}
                      </strong>
                    </div>
                  )}
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 8,
                      fontSize: 13,
                      marginBottom: 10,
                      paddingTop: 8,
                      borderTop: "1px dashed var(--rp-border)",
                    }}
                  >
                    <span style={{ color: "var(--rp-muted)" }}>Still due</span>
                    <strong>
                      {money(balance, ctx.currency)}
                    </strong>
                  </div>
                  <div className="th-progress-track" style={{ height: 6, borderRadius: 99, background: "var(--rp-border)", overflow: "hidden" }}>
                    <div
                      style={{
                        height: "100%",
                        width: `${Math.min(100, Math.round((paidAmount / totalRent) * 100))}%`,
                        background: "var(--rp-green)",
                        borderRadius: 99,
                      }}
                    />
                  </div>
                  {periodReceipts.length > 0 && (
                    <div style={{ marginTop: 12 }}>
                      <p
                        style={{
                          margin: "0 0 8px",
                          fontSize: 11,
                          fontWeight: 700,
                          color: "var(--rp-muted)",
                          textTransform: "uppercase",
                          letterSpacing: "0.06em",
                        }}
                      >
                        Payments this period
                      </p>
                      {periodReceipts.map((p) => (
                        <div
                          key={p.transactionRef}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            gap: 8,
                            fontSize: 12,
                            padding: "6px 0",
                            borderBottom: "1px solid var(--rp-border)",
                          }}
                        >
                          <span style={{ color: "var(--rp-muted)" }}>
                            {fmtDate(p.paidAt ?? p.createdAt)}
                            {p.status === "Pending" ? " · pending" : ""}
                            {p.status === "Failed" ? " · failed" : ""}
                          </span>
                          <strong>{money(p.amount, p.currency || ctx.currency)}</strong>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* ── Pay-ahead toggle (only when current is paid or no balance) ── */}
              {!monthsMode &&
                (isPaid || balance <= 0) &&
                ctx.totalRent != null &&
                ctx.totalRent > 0 && (
                  <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
                    <button
                      type="button"
                      onClick={() => setPayMode("current")}
                      style={{
                        flex: 1,
                        padding: "8px 0",
                        borderRadius: 10,
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: "pointer",
                        fontFamily: "inherit",
                        border: "1px solid var(--rp-border)",
                        background:
                          payMode === "current"
                            ? "var(--rp-blue)"
                            : "transparent",
                        color:
                          payMode === "current" ? "#fff" : "var(--rp-muted)",
                      }}
                    >
                      Current period
                    </button>
                    <button
                      type="button"
                      onClick={() => setPayMode("ahead")}
                      style={{
                        flex: 1,
                        padding: "8px 0",
                        borderRadius: 10,
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: "pointer",
                        fontFamily: "inherit",
                        border: "1px solid var(--rp-border)",
                        background:
                          payMode === "ahead"
                            ? "var(--rp-blue)"
                            : "transparent",
                        color: payMode === "ahead" ? "#fff" : "var(--rp-muted)",
                      }}
                    >
                      Pay ahead (next period)
                    </button>
                  </div>
                )}

              {/* ── Already paid + no pay-ahead selected → show a confirmation ── */}
              {!monthsMode && !isPaid && payMode === "current" && availableToPay <= 0 && pendingAmount > 0 ? (
                <div
                  className="rp-card"
                  style={{ textAlign: "center", padding: "28px 20px" }}
                >
                  <div style={{ fontSize: 44, marginBottom: 10 }}>⏳</div>
                  <h2
                    style={{
                      margin: "0 0 6px",
                      fontSize: 18,
                      fontWeight: 800,
                    }}
                  >
                    Payment in progress
                  </h2>
                  <p
                    style={{
                      margin: "0 0 8px",
                      fontSize: 24,
                      fontWeight: 800,
                      color: "var(--rp-amber)",
                    }}
                  >
                    {money(pendingAmount, ctx.currency)}
                  </p>
                  <p
                    style={{
                      margin: "0 0 18px",
                      fontSize: 13,
                      color: "var(--rp-muted)",
                      lineHeight: 1.5,
                    }}
                  >
                    Approve the MoMo prompt on your phone. You can’t start another
                    payment for this month until this one finishes.
                  </p>
                  <button
                    type="button"
                    className="rp-pay-btn"
                    onClick={() => {
                      rentPublicApi
                        .resolvePayContext(token)
                        .then(setCtx)
                        .catch(() => {});
                    }}
                  >
                    Refresh status
                  </button>
                </div>
              ) : !monthsMode && isPaid && payMode === "current" ? (
                <div
                  className="rp-card"
                  style={{ textAlign: "center", padding: "28px 20px" }}
                >
                  <div style={{ fontSize: 44, marginBottom: 10 }}>✓</div>
                  <h2
                    style={{
                      margin: "0 0 6px",
                      fontSize: 18,
                      fontWeight: 800,
                      color: "var(--rp-green)",
                    }}
                  >
                    You're all caught up!
                  </h2>
                  <p
                    style={{ margin: "0 0 4px", fontSize: 24, fontWeight: 800 }}
                  >
                    {money(ctx.totalRent ?? 0, ctx.currency)}
                  </p>
                  <p
                    style={{
                      margin: "0 0 18px",
                      fontSize: 13,
                      color: "var(--rp-muted)",
                    }}
                  >
                    {ctx.periodLabel
                      ? `${periodLabel(ctx.periodLabel)} is fully paid.`
                      : "Rent is fully paid for this period."}
                  </p>
                  {ctx.dueDate && (
                    <p
                      style={{
                        margin: "0 0 18px",
                        fontSize: 13,
                        color: "var(--rp-muted)",
                      }}
                    >
                      Next payment due:{" "}
                      <strong style={{ color: "var(--rp-text)" }}>
                        {new Date(ctx.dueDate).toLocaleDateString([], {
                          day: "numeric",
                          month: "long",
                          year: "numeric",
                        })}
                      </strong>
                    </p>
                  )}
                  <button
                    type="button"
                    className="rp-pay-btn"
                    onClick={() => setTab("home")}
                  >
                    Back to home
                  </button>
                </div>
              ) : (
                /* ── Payment form ── */
                <>
                {monthsMode && (
                  <MonthsPicker
                    periods={periods}
                    lease={leaseInfo}
                    paidThrough={paidThrough}
                    selected={selectedLabels}
                    currency={ctx.currency}
                    disabled={submitting}
                    onChange={(labels) => {
                      selectionTouchedRef.current = true;
                      setSelectedLabels(labels);
                      setFormError(null);
                    }}
                  />
                )}
                <div className="rp-card">
                  {!monthsMode && payMode === "ahead" && (
                    <div
                      style={{
                        padding: "10px 12px",
                        borderRadius: 10,
                        background:
                          "color-mix(in srgb, var(--rp-blue) 8%, transparent)",
                        border:
                          "1px solid color-mix(in srgb, var(--rp-blue) 20%, transparent)",
                        marginBottom: 14,
                        fontSize: 12,
                        color: "var(--rp-muted)",
                      }}
                    >
                      <strong style={{ color: "var(--rp-text)" }}>
                        Paying ahead
                      </strong>{" "}
                      — this covers your next rent period.
                      {ctx.totalRent != null && (
                        <span
                          style={{
                            display: "block",
                            marginTop: 2,
                            fontSize: 13,
                            fontWeight: 700,
                            color: "var(--rp-text)",
                          }}
                        >
                          Amount: {money(ctx.totalRent, ctx.currency)}
                        </span>
                      )}
                    </div>
                  )}

                  <form onSubmit={handlePay} noValidate>
                    {monthsMode && ctx.partialPaymentAllowed && selectedLabels.length > 0 && selectedTotal > 0 && (
                      <div className="rp-field" style={{ marginBottom: 14 }}>
                        <span className="rp-label">How much to pay now</span>
                        <div className="rp-amount-mode orange" style={{ marginBottom: 0 }}>
                          <button
                            type="button"
                            className={amountMode === "full" ? "active" : ""}
                            onClick={() => {
                              setAmountMode("full");
                              setPayAmount("");
                              setFormError(null);
                            }}
                            disabled={submitting}
                          >
                            Full {money(selectedTotal, ctx.currency)}
                          </button>
                          <button
                            type="button"
                            className={amountMode === "partial" ? "active" : ""}
                            onClick={() => {
                              setAmountMode("partial");
                              setFormError(null);
                            }}
                            disabled={submitting}
                          >
                            Pay part
                          </button>
                        </div>
                        {amountMode === "partial" && (
                          <>
                            <input
                              id="rp-amount"
                              className="rp-input"
                              type="number"
                              inputMode="numeric"
                              min={ctx.minPaymentAmount || 1}
                              max={selectedTotal}
                              value={payAmount}
                              onChange={(e) => setPayAmount(e.target.value)}
                              placeholder="Amount to pay now"
                              disabled={submitting}
                              style={{ marginTop: 10 }}
                              autoFocus
                            />
                            <div className="rp-amount-chips orange">
                              {[25, 50, 75].map((pct) => {
                                const chip = Math.max(1, Math.floor((selectedTotal * pct) / 100));
                                return (
                                  <button
                                    key={pct}
                                    type="button"
                                    className={payAmount === String(chip) ? "active" : ""}
                                    onClick={() => setPayAmount(String(chip))}
                                    disabled={submitting}
                                  >
                                    {pct}%
                                  </button>
                                );
                              })}
                            </div>
                            {ctx.minPaymentAmount > 0 && (
                              <span className="rp-hint">
                                Minimum: {money(ctx.minPaymentAmount, ctx.currency)}
                              </span>
                            )}
                            {(() => {
                              const parsed = parseInt(payAmount.replace(/,/g, ""), 10);
                              if (!payAmount.trim() || isNaN(parsed) || parsed <= 0) return null;
                              const remain = Math.max(0, selectedTotal - parsed);
                              return (
                                <p className="rp-amount-remain">
                                  {remain > 0 ? (
                                    <>Still due after this: <strong>{money(remain, ctx.currency)}</strong></>
                                  ) : (
                                    <>This pays the selected months in full</>
                                  )}
                                </p>
                              );
                            })()}
                          </>
                        )}
                      </div>
                    )}
                    <div className="rp-field">
                      <label className="rp-label" htmlFor="rp-phone">
                        Mobile money number{" "}
                        <span style={{ color: "var(--rp-red)" }}>*</span>
                      </label>
                      <MoMoPhoneInput
                        id="rp-phone"
                        inputClassName="rp-input"
                        placeholder="07XX XXX XXX"
                        value={phone}
                        onChange={setPhone}
                        required
                        disabled={submitting}
                        autoComplete="tel"
                        aria-label="Mobile money number"
                      />
                      <span className="rp-hint">
                        You'll receive a MoMo prompt on this number
                      </span>
                    </div>

                    {!monthsMode &&
                      ctx.partialPaymentAllowed &&
                      availableToPay > 0 &&
                      payMode === "current" && (
                        <>
                          <div className="rp-amount-mode">
                            <button
                              type="button"
                              className={amountMode === "full" ? "active" : ""}
                              onClick={() => {
                                setAmountMode("full");
                                setPayAmount("");
                                setFormError(null);
                              }}
                              disabled={submitting}
                            >
                              Pay remaining
                            </button>
                            <button
                              type="button"
                              className={
                                amountMode === "partial" ? "active" : ""
                              }
                              onClick={() => {
                                setAmountMode("partial");
                                setFormError(null);
                              }}
                              disabled={submitting}
                            >
                              Partial payment
                            </button>
                          </div>

                          {amountMode === "partial" && (
                            <div className="rp-field">
                              <label className="rp-label" htmlFor="rp-amount">
                                Amount to pay now
                              </label>
                              <input
                                id="rp-amount"
                                className="rp-input"
                                type="number"
                                inputMode="numeric"
                                min={ctx.minPaymentAmount || 1}
                                max={availableToPay}
                                value={payAmount}
                                onChange={(e) => setPayAmount(e.target.value)}
                                placeholder={availableToPay.toLocaleString()}
                                disabled={submitting}
                                required
                              />
                              <div className="rp-amount-chips">
                                {[25, 50, 75].map((pct) => {
                                  const chip = Math.max(
                                    1,
                                    Math.floor((availableToPay * pct) / 100),
                                  );
                                  const active =
                                    payAmount === String(chip);
                                  return (
                                    <button
                                      key={pct}
                                      type="button"
                                      className={active ? "active" : ""}
                                      onClick={() =>
                                        setPayAmount(String(chip))
                                      }
                                      disabled={submitting}
                                    >
                                      {pct}%
                                    </button>
                                  );
                                })}
                                <button
                                  type="button"
                                  className={
                                    payAmount === String(availableToPay)
                                      ? "active"
                                      : ""
                                  }
                                  onClick={() =>
                                    setPayAmount(String(availableToPay))
                                  }
                                  disabled={submitting}
                                >
                                  Full
                                </button>
                              </div>
                              {ctx.minPaymentAmount > 0 && (
                                <span className="rp-hint">
                                  Minimum:{" "}
                                  {money(ctx.minPaymentAmount, ctx.currency)}
                                </span>
                              )}
                              {(() => {
                                const parsed = parseInt(
                                  payAmount.replace(/,/g, ""),
                                  10,
                                );
                                if (
                                  !payAmount.trim() ||
                                  isNaN(parsed) ||
                                  parsed <= 0
                                )
                                  return null;
                                const remain = Math.max(
                                  0,
                                  availableToPay - parsed,
                                );
                                return (
                                  <p className="rp-amount-remain">
                                    {remain > 0 ? (
                                      <>
                                        Remaining after this payment:{" "}
                                        <strong>
                                          {money(remain, ctx.currency)}
                                        </strong>
                                      </>
                                    ) : (
                                      <>
                                        This settles the available balance of{" "}
                                        <strong>
                                          {money(availableToPay, ctx.currency)}
                                        </strong>
                                      </>
                                    )}
                                  </p>
                                );
                              })()}
                            </div>
                          )}
                        </>
                      )}

                    <div
                      style={{
                        padding: "10px 12px",
                        borderRadius: 10,
                        background: "var(--rp-bg)",
                        marginBottom: 14,
                        fontSize: 12,
                        color: "var(--rp-muted)",
                      }}
                    >
                      Paying to{" "}
                      <strong style={{ color: "var(--rp-text)" }}>
                        {ctx.ownerName}
                      </strong>
                      {!monthsMode &&
                        amountMode === "full" &&
                        payMode === "current" &&
                        availableToPay > 0 && (
                          <>
                            {" "}
                            · Available{" "}
                            <strong style={{ color: "var(--rp-text)" }}>
                              {money(availableToPay, ctx.currency)}
                            </strong>
                          </>
                        )}
                    </div>

                    {formError && <p className="rp-error">{formError}</p>}

                    <button
                      type="submit"
                      disabled={
                        monthsMode
                          ? submitting || !phone.trim() || selectedLabels.length === 0 ||
                            (amountMode === "partial" && ctx.partialPaymentAllowed && !payAmount.trim())
                          : submitting ||
                            !phone.trim() ||
                            (payMode === "current" && availableToPay <= 0) ||
                            (amountMode === "partial" &&
                              payMode === "current" &&
                              !payAmount.trim())
                      }
                      className={`rp-pay-btn${isOverdue ? " danger" : monthsMode ? " orange" : ""}`}
                      style={{ marginTop: 0 }}
                    >
                      <CreditCard size={17} />
                      {submitting
                        ? "Starting…"
                        : monthsMode
                          ? `Pay ${money(
                              amountMode === "partial" && ctx.partialPaymentAllowed && parseInt(payAmount.replace(/,/g, ""), 10) > 0
                                ? Math.min(selectedTotal, parseInt(payAmount.replace(/,/g, ""), 10))
                                : selectedTotal,
                              ctx.currency,
                            )}`
                        : payMode === "ahead"
                          ? `Pay ahead ${money(ctx.totalRent ?? 0, ctx.currency)}`
                          : `Pay ${
                              amountMode === "partial" &&
                              payAmount.trim() &&
                              ctx.partialPaymentAllowed
                                ? money(
                                    parseInt(
                                      payAmount.replace(/,/g, ""),
                                      10,
                                    ) || 0,
                                    ctx.currency,
                                  )
                                : money(availableToPay, ctx.currency)
                            }`}
                    </button>
                  </form>
                  {periods.length > 0 && !monthsMode && (
                    <button
                      type="button"
                      onClick={() => {
                        setFormError(null);
                        setPayMode("current");
                        setAmountMode(monthsMode ? "partial" : "full");
                        setUseMonths(!monthsMode);
                      }}
                      disabled={submitting}
                      style={{
                        display: "block",
                        margin: "12px auto 0",
                        background: "none",
                        border: "none",
                        padding: 0,
                        cursor: "pointer",
                        fontFamily: "inherit",
                        fontSize: 12,
                        fontWeight: 700,
                        color: "var(--rp-blue)",
                      }}
                    >
                      {monthsMode
                        ? "Pay a different amount instead"
                        : "Choose months to pay instead"}
                    </button>
                  )}
                </div>
                </>
              )}
            </>
          )}

          {payPhase === "pending" && payResult && (
            <div
              className="rp-card"
              style={{ textAlign: "center", padding: "28px 20px" }}
            >
              <div style={{ display: "flex", justifyContent: "center", marginBottom: 14, color: "var(--rp-muted)" }}>
                <Smartphone size={40} strokeWidth={1.75} />
              </div>
              <h2 style={{ margin: "0 0 6px", fontSize: 20, fontWeight: 800 }}>
                Check your phone
              </h2>
              <p
                style={{
                  margin: "0 0 18px",
                  fontSize: 13,
                  color: "var(--rp-muted)",
                  lineHeight: 1.6,
                }}
              >
                Approve the MoMo prompt to send{" "}
                <strong style={{ color: "var(--rp-text)" }}>
                  {money(payResult.amount, payResult.currency)}
                </strong>{" "}
                to{" "}
                <strong style={{ color: "var(--rp-text)" }}>
                  {payResult.paymentDestination}
                </strong>
              </p>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  marginBottom: 14,
                }}
              >
                <span className="rp-pulse-dot" />
                <span style={{ fontSize: 13, color: "var(--rp-muted)" }}>
                  Waiting for confirmation…
                </span>
              </div>
              {payResult.periodLabels && payResult.periodLabels.length > 0 && (
                <p
                  style={{
                    margin: "0 0 14px",
                    fontSize: 12,
                    color: "var(--rp-muted)",
                  }}
                >
                  Paying for{" "}
                  <strong style={{ color: "var(--rp-text)" }}>
                    {payResult.periodLabels.map(monthName).join(", ")}
                  </strong>
                </p>
              )}
              <p
                style={{
                  margin: 0,
                  fontSize: 10,
                  color: "#d1d5db",
                  fontFamily: "monospace",
                }}
              >
                Ref: {payResult.transactionRef}
              </p>
              <p
                style={{
                  margin: "12px 0 0",
                  fontSize: 11,
                  color: "var(--rp-muted)",
                }}
              >
                Keep this page open. It updates automatically.
              </p>
            </div>
          )}

          {payPhase === "confirmed" && payResult && (
            <div>
              {pollStatus === "Completed" ? (
                <>
                  <div className="rp-card rp-paid-ok">
                    <div className="rp-paid-ok-icon"><CheckIcon size={28} strokeWidth={3} /></div>
                    <h2>Payment successful</h2>
                    <p className="rp-paid-ok-amount">{money(payResult.amount, payResult.currency)}</p>
                    <p className="rp-paid-ok-for">
                      {payResult.periodLabels && payResult.periodLabels.length > 1
                        ? `${payResult.periodLabels.length} months: ${payResult.periodLabels.map(monthName).join(", ")}`
                        : periodLabel(payResult.periodLabel || ctx.periodLabel || "")}
                    </p>
                  </div>                  <p
                    style={{
                      margin: "0 0 12px",
                      fontSize: 13,
                      color: "var(--rp-muted)",
                      textAlign: "center",
                    }}
                  >
                    {(ctx.balance ?? 0) > 0
                      ? `Partial payment received. ${money(ctx.balance ?? 0, ctx.currency)} still due.`
                      : "Your landlord has been notified."}
                  </p>
                  <button
                    type="button"
                    className="rp-pay-btn"
                    style={{ marginTop: 0 }}
                    onClick={() => {
                      const multi = !!payResult.periodLabels && payResult.periodLabels.length > 1;
                      const now = new Date().toISOString();
                      setLastReceipt({
                        p: {
                          id: 0,
                          transactionRef: payResult.transactionRef,
                          amount: payResult.amount,
                          currency: payResult.currency,
                          paymentMethod: "MOMO",
                          status: "Completed",
                          paidAt: now,
                          failedAt: null,
                          failureReason: null,
                          createdAt: now,
                        },
                        period: multi
                          ? payResult.periodLabels!.map(monthName).join(", ")
                          : payResult.periodLabel || ctx.periodLabel,
                        periodRange: multi ? null : cycleRange,
                        totalRent: multi ? null : ctx.totalRent,
                        balance: multi ? null : ctx.balance,
                      });
                      setSelectedReceiptRef(payResult.transactionRef);
                      setPayPhase("form");
                      setPayResult(null);
                      setPayMode("current");
                      setAmountMode("full");
                      setPayAmount("");
                      setTab("receipts");
                    }}
                  >
                    View receipt
                  </button>
                  <button
                    type="button"
                    className="rp-pay-btn"
                    style={{ marginTop: 10, background: "transparent", color: "var(--rp-blue)", border: "1.5px solid var(--rp-blue)" }}
                    onClick={() => {
                      setTab("home");
                      setPayPhase("form");
                      setPayResult(null);
                      setPayMode("current");
                      setAmountMode("full");
                      setPayAmount("");
                    }}
                  >
                    Back to home
                  </button>
                  {(ctx.balance ?? 0) > 0 && (
                    <button
                      type="button"
                      className="rp-pay-btn"
                      style={{
                        marginTop: 10,
                        background: "transparent",
                        color: "var(--rp-blue)",
                        border: "1.5px solid var(--rp-blue)",
                      }}
                      onClick={() => {
                        setPayPhase("form");
                        setPayResult(null);
                        setPayMode("current");
                        setAmountMode("partial");
                        setPayAmount("");
                      }}
                    >
                      Pay remaining {money(ctx.balance ?? 0, ctx.currency)}
                    </button>
                  )}
                </>
              ) : (
                <div
                  className="rp-card"
                  style={{ textAlign: "center", padding: "28px 20px" }}
                >
                  <div className="rp-confirm-icon fail">✗</div>
                  <h2
                    style={{
                      margin: "0 0 6px",
                      fontSize: 20,
                      fontWeight: 800,
                      color: "var(--rp-red)",
                    }}
                  >
                    Payment failed
                  </h2>
                  <p
                    style={{
                      margin: "0 0 16px",
                      fontSize: 13,
                      color: "var(--rp-muted)",
                      lineHeight: 1.6,
                    }}
                  >
                    The payment did not go through. Please try again.
                  </p>
                  <button
                    type="button"
                    className="rp-pay-btn danger"
                    onClick={() => {
                      setPayPhase("form");
                      setPayResult(null);
                      setFormError(null);
                      setPayMode("current");
                    }}
                  >
                    Try again
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {tab === "inbox" && (
        <div className="rp-section">
          <h2 style={{ margin: "0 0 14px", fontSize: 20, fontWeight: 800 }}>
            Inbox
          </h2>

          {inboxBroadcasts.length > 0 && (
            <div className="rp-card" style={{ marginBottom: 14 }}>
              <p className="rp-section-heading">Announcements</p>
              <p style={{ margin: "0 0 12px", fontSize: 12, color: "var(--rp-muted)" }}>
                Messages are marked seen when you open the inbox. Tap one to dismiss it.
              </p>
              <div style={{ display: "grid", gap: 10 }}>
                {inboxBroadcasts.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => void dismissBroadcast(b.id)}
                    style={{
                      textAlign: "left",
                      padding: 14,
                      borderRadius: 12,
                      border: "1.5px solid #e86a17",
                      background: "color-mix(in srgb, #e86a17 8%, var(--rp-card))",
                      cursor: "pointer",
                      fontFamily: "inherit",
                      color: "inherit",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                      <Megaphone size={14} color="#e86a17" />
                      <strong style={{ fontSize: 13 }}>{b.title || "Announcement"}</strong>
                      <span style={{ marginLeft: "auto", fontSize: 11, fontWeight: 700, color: "#e86a17" }}>
                        Tap to dismiss
                      </span>
                    </div>
                    <p style={{ margin: 0, fontSize: 13, lineHeight: 1.45, whiteSpace: "pre-wrap" }}>
                      {b.body}
                    </p>
                    <p style={{ margin: "8px 0 0", fontSize: 11, color: "var(--rp-muted)" }}>
                      {b.propertyName} · {fmtDate(b.sentAt)}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {ctx.noticeEffectiveDate ? (
            <NoticeInbox ctx={ctx} />
          ) : inboxBroadcasts.length === 0 ? (
            <div className="rp-card" style={{ textAlign: "center", padding: "36px 16px" }}>
              <Inbox size={32} style={{ opacity: 0.25, marginBottom: 10 }} />
              <p style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>All caught up</p>
              <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--rp-muted)" }}>
                Dismissed announcements vanish from your inbox
              </p>
            </div>
          ) : null}
        </div>
      )}

      {tab === "receipts" && (
        <div className="rp-section">
          {(() => {
            const fromList = receipts.find((p) => p.transactionRef === selectedReceiptRef) ?? null;
            const extra = lastReceipt && lastReceipt.p.transactionRef === selectedReceiptRef ? lastReceipt : null;
            const selected = fromList ?? extra?.p ?? null;
            if (selected) {
              return (
                <>
                  <button
                    type="button"
                    className="rp-receipt-back"
                    onClick={() => setSelectedReceiptRef(null)}
                  >
                    <ArrowLeft size={16} /> All receipts
                  </button>
                  <RentReceiptPaper
                    p={selected}
                    logoSrc={logoSrc}
                    propertyName={ctx.propertyName}
                    unitNumber={unitLabel}
                    tenantName={ctx.tenantFirstName}
                    ownerName={ctx.ownerName}
                    period={extra ? extra.period : (selected.periodLabel ?? ctx.periodLabel)}
                    periodRange={extra ? extra.periodRange : cycleRange}
                    totalRent={extra ? extra.totalRent : ctx.totalRent}
                    balance={extra ? extra.balance : ctx.balance}
                    totalPaidToDate={Math.max(totalPaidToDate, selected.amount)}
                  />
                </>
              );
            }
            return (
              <>
                <h2
                  style={{ margin: "0 0 14px", fontSize: 20, fontWeight: 800 }}
                >
                  Receipts
                </h2>
                {receipts.length === 0 ? (
                  <div className="rp-empty">
                    <Receipt
                      size={36}
                      style={{
                        opacity: 0.2,
                        display: "block",
                        margin: "0 auto 12px",
                      }}
                    />
                    <p>No payment history yet.</p>
                  </div>
                ) : (
                  <div className="rp-receipts-list">
                    {receipts.map((p) => (
                      <ReceiptCard
                        key={p.transactionRef}
                        p={p}
                        logoSrc={logoSrc}
                        propertyName={ctx.propertyName}
                        onOpen={() => setSelectedReceiptRef(p.transactionRef)}
                        onDelete={() => setDeleteReceiptTarget(p)}
                      />
                    ))}
                  </div>
                )}
              </>
            );
          })()}
          <ConfirmDialog
            open={deleteReceiptTarget !== null}
            onOpenChange={(open) => {
              if (!open) setDeleteReceiptTarget(null);
            }}
            title="Delete receipt?"
            description="Remove this receipt from this device? Your payment record with the property remains intact."
            confirmLabel="Delete"
            destructive
            onConfirm={() => {
              if (deleteReceiptTarget) deleteReceipt(deleteReceiptTarget.transactionRef);
            }}
          />
        </div>
      )}

      {tab === "maintenance" && (
        <div className="rp-section">
          <h2 style={{ margin: "0 0 14px", fontSize: 20, fontWeight: 800 }}>
            Queries
          </h2>

          {/* Request form */}
          <div className="rp-card">
            <p className="rp-section-heading">New query</p>
            {maintSuccess && (
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: 10,
                  background:
                    "color-mix(in srgb, var(--rp-green) 12%, transparent)",
                  border:
                    "1px solid color-mix(in srgb, var(--rp-green) 30%, transparent)",
                  color: "var(--rp-green)",
                  fontSize: 13,
                  fontWeight: 600,
                  marginBottom: 14,
                }}
              >
                Query submitted — your landlord has been notified. Progress updates live here.
              </div>
            )}
            {maintError && <p className="rp-error">{maintError}</p>}
            <form onSubmit={handleMaintSubmit}>
              <div className="rp-field">
                <label className="rp-label" htmlFor="maint-title">
                  Issue <span style={{ color: "var(--rp-red)" }}>*</span>
                </label>
                <input
                  id="maint-title"
                  className="rp-input"
                  type="text"
                  placeholder="e.g. Leaking tap, Broken window…"
                  value={maintTitle}
                  onChange={(e) => setMaintTitle(e.target.value)}
                  disabled={maintSubmitting}
                  required
                />
              </div>
              <div className="rp-field">
                <label className="rp-label" htmlFor="maint-desc">
                  Details
                </label>
                <textarea
                  id="maint-desc"
                  className="rp-textarea"
                  placeholder="Describe the problem…"
                  value={maintDesc}
                  onChange={(e) => setMaintDesc(e.target.value)}
                  disabled={maintSubmitting}
                />
              </div>
              <button
                type="submit"
                disabled={maintSubmitting || !maintTitle.trim()}
                className="rp-pay-btn orange"
                style={{ marginTop: 0 }}
              >
                <MessageCircleQuestion size={16} />
                {maintSubmitting ? "Submitting…" : "Submit query"}
              </button>
            </form>
          </div>

          {/* Active queries — closed ones are deleted server-side */}
          {(() => {
            const active = maintRequests.filter((r) => r.status !== "CLOSED");
            if (active.length === 0) return null;
            return (
              <div className="rp-card">
                <p className="rp-section-heading">Your queries · live progress</p>
                {active.map((r) => (
                  <MaintRequestCard key={r.id} r={r} />
                ))}
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
}

const MAINT_STEPS = [
  { key: "OPEN", label: "Submitted" },
  { key: "IN_PROGRESS", label: "Working" },
  { key: "RESOLVED", label: "Done" },
] as const;

function maintStepIndex(status: string) {
  if (status === "RESOLVED" || status === "CLOSED") return 2;
  if (status === "IN_PROGRESS") return 1;
  return 0;
}

function MaintRequestCard({ r }: { r: MaintenanceRequest }) {
  const step = maintStepIndex(r.status);
  const statusLabel = MAINT_STEPS[step]?.label ?? r.status;
  const pct = Math.round((step / (MAINT_STEPS.length - 1)) * 100);
  const assigneeName = r.assigneeName?.trim() || "";
  const assigneePhone = r.assigneePhone?.trim() || "";
  const assigned = Boolean(assigneeName || assigneePhone);

  return (
    <article className="rp-maint-card">
      <header className="rp-maint-card-head">
        <div className="rp-maint-body">
          <p className="rp-maint-title">{r.title}</p>
          {r.description && <p className="rp-maint-desc">{r.description}</p>}
        </div>
        <div className="rp-maint-card-meta">
          <span className={`rp-maint-status-pill step-${step}`}>{statusLabel}</span>
          <span className="rp-maint-date">{fmtDate(r.submittedAt)}</span>
        </div>
      </header>

      <div
        className="rp-maint-track"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-label={`Progress: ${statusLabel}`}
      >
        <div className="rp-maint-track-bar" style={{ width: `${pct}%` }} />
        <ol className="rp-maint-progress">
          {MAINT_STEPS.map((s, i) => {
            const state = i < step ? "done" : i === step ? "current" : "todo";
            return (
              <li key={s.key} className={`rp-maint-step ${state} step-${i}`}>
                <span className="rp-maint-step-node" aria-hidden>
                  {i < step ? "✓" : i + 1}
                </span>
                <span className="rp-maint-step-label">{s.label}</span>
              </li>
            );
          })}
        </ol>
      </div>

      <div className={`rp-maint-assignee${assigned ? " assigned" : " pending"}`}>
        <span className="rp-maint-assignee-k">
          {assigned ? "Assigned to" : "Assignment"}
        </span>
        {assigned ? (
          <div className="rp-maint-assignee-row">
            <UserRound size={14} aria-hidden />
            <strong>{assigneeName || "Team member"}</strong>
          </div>
        ) : (
          <p className="rp-maint-assignee-wait">Waiting for a team member to be assigned…</p>
        )}
        {assigneePhone && (
          <a className="rp-maint-assignee-phone" href={`tel:${assigneePhone}`}>
            <Phone size={14} aria-hidden />
            {assigneePhone}
          </a>
        )}
      </div>
    </article>
  );
}

// ── Receipt helpers ───────────────────────────────────────────────────────────

function receiptStamp(
  p: PaymentSummary,
  totalRent: number | null | undefined,
  balance: number | null | undefined,
): { label: string; cls: string } {
  if (p.status === "Failed") return { label: "FAILED", cls: "failed" };
  if (p.status !== "Completed") return { label: "PENDING", cls: "pending" };
  if (balance != null && balance <= 0) return { label: "SETTLED", cls: "settled" };
  if (totalRent != null && totalRent > 0 && p.amount < totalRent) {
    return { label: "PARTIAL", cls: "partial" };
  }
  return { label: "PAID", cls: "paid" };
}

function ReceiptCard({
  p,
  propertyName,
  logoSrc,
  onOpen,
  onDelete,
}: {
  p: PaymentSummary;
  propertyName: string;
  logoSrc: string;
  onOpen: () => void;
  onDelete?: () => void;
}) {
  const ok = p.status === "Completed";
  const fail = p.status === "Failed";
  const cls = ok ? "ok" : fail ? "fail" : "pending";
  const date = p.paidAt ?? p.createdAt;
  return (
    <div className="rp-receipt-card-wrap">
      <button type="button" className="rp-receipt-card" onClick={onOpen}>
        <div className="rp-receipt-card-top">
          <div className="rp-receipt-card-brand">
            <img src={logoSrc} alt="" />
            <div>
              <strong>{propertyName}</strong>
              <span>{fmtDate(date)}</span>
            </div>
          </div>
          <strong className={`rp-receipt-card-total ${cls}${onDelete ? " has-delete" : ""}`}>
            {money(p.amount, p.currency)}
          </strong>
        </div>
        <div className="rp-receipt-card-meta">
          <span>
            {p.paymentMethod || "MoMo"}
            {ok ? " · Paid" : fail ? " · Failed" : " · Pending"}
          </span>
          <span>···{p.transactionRef.slice(-6)}</span>
        </div>
      </button>
      {onDelete && (
        <button
          type="button"
          className="rp-receipt-card-delete"
          aria-label="Delete receipt"
          title="Delete receipt"
          onClick={onDelete}
        >
          <Trash2 size={14} />
        </button>
      )}
    </div>
  );
}

function RentReceiptPaper({
  p,
  logoSrc,
  propertyName,
  unitNumber,
  tenantName,
  ownerName,
  period,
  periodRange,
  totalRent,
  balance,
  totalPaidToDate,
}: {
  p: PaymentSummary;
  logoSrc: string;
  propertyName: string;
  unitNumber?: string | null;
  tenantName?: string | null;
  ownerName?: string | null;
  period?: string | null;
  /** e.g. "5 Dec 2026 – 5 Jan 2027" */
  periodRange?: string | null;
  totalRent?: number | null;
  paidAmount?: number | null;
  balance?: number | null;
  /** Everything this tenant has paid so far across all rent cycles. */
  totalPaidToDate?: number | null;
}) {
  const stamp = receiptStamp(p, totalRent, balance);
  const when = p.paidAt ?? p.createdAt;
  const periodText = (() => {
    if (!period) return "—";
    if (/^\d{4}-\d{2}$/.test(period)) return periodLabel(period);
    if (period.includes(",")) {
      return period
        .split(",")
        .map((s) => s.trim())
        .map((s) => (/^\d{4}-\d{2}$/.test(s) ? periodLabel(s) : s))
        .join(", ");
    }
    return period;
  })();
  const receiptNo = p.transactionRef;
  const dateTime = (() => {
    try {
      return new Date(when).toLocaleString([], {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return fmtDate(when);
    }
  })();
  const method = (() => {
    const m = (p.paymentMethod || "").toUpperCase();
    if (!m || m === "MOMO") return "Mobile Money";
    if (m === "CASH") return "Cash";
    if (m === "BANK") return "Bank transfer";
    return p.paymentMethod;
  })();
  const isOk = p.status === "Completed";
  const showTotals = totalRent != null && totalRent > 0;
  const StatusIcon = isOk ? CheckIcon : p.status === "Failed" ? XIcon : ClockIcon;
  const heading = isOk ? "Payment received" : p.status === "Failed" ? "Payment failed" : "Payment pending";
  return (
    <div className={`rp-rc ${stamp.cls}`}>
      <div className="rp-rc-top">
        <img src={logoSrc} alt="" />
        <span>Rent receipt</span>
      </div>

      <div className={`rp-rc-stamp ${stamp.cls}`} aria-hidden="true">{stamp.label}</div>

      <div className="rp-rc-hero">
        <div className="rp-rc-icon"><StatusIcon size={26} strokeWidth={3} /></div>
        <h3>{heading}</h3>
        <p className="rp-rc-amount">
          {p.amount.toLocaleString()} <span>{p.currency}</span>
        </p>
        <p className="rp-rc-when">{dateTime}</p>
      </div>

      <dl className="rp-rc-rows">
        <div>
          <dt>Paid by</dt>
          <dd>{tenantName || "Tenant"}</dd>
        </div>
        <div>
          <dt>Property</dt>
          <dd>
            {propertyName}
            {unitNumber ? <small>Unit {unitNumber}</small> : null}
          </dd>
        </div>
        <div>
          <dt>Rent for</dt>
          <dd>
            {periodText}
            {periodRange ? <small>{periodRange}</small> : null}
          </dd>
        </div>
        <div>
          <dt>Method</dt>
          <dd>{method}</dd>
        </div>
        <div>
          <dt>Paid to</dt>
          <dd>{ownerName || propertyName}</dd>
        </div>
      </dl>

      <div className="rp-rc-total">
        <span>Total paid</span>
        <strong>{money(p.amount, p.currency)}</strong>
      </div>

      {(showTotals && balance != null) || (totalPaidToDate != null && totalPaidToDate > 0) ? (
        <div className="rp-rc-notes">
          {showTotals && balance != null ? (
            <p className={balance > 0 ? "due" : "clear"}>
              {balance > 0 ? `Balance remaining: ${money(balance, p.currency)}` : "Rent for this period is fully paid"}
            </p>
          ) : null}
          {totalPaidToDate != null && totalPaidToDate > 0 ? (
            <p>Total paid to date: {money(totalPaidToDate, p.currency)}</p>
          ) : null}
        </div>
      ) : null}

      <div className="rp-rc-foot">
        <span className="rp-rc-ref">Ref {receiptNo}</span>
        <button type="button" className="rp-rc-print" onClick={() => window.print()}>
          <Printer size={14} /> Print / Save PDF
        </button>
      </div>
    </div>
  );
}
