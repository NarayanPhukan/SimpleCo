import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { api, saveAdminSession, clearAdminSession } from "./services/api";
import { openRazorpayStandardCheckout } from "./services/razorpay";
import { GoogleSignInButton } from "./components/GoogleSignInButton";
import { Reviews } from "./components/Reviews";
import { BOUTIQUE_CATEGORIES } from "./constants/categories";

const AdminPanel = lazy(() =>
  import("./components/AdminPanel").then((m) => ({ default: m.AdminPanel }))
);

type IconName =
  | "search"
  | "user"
  | "heart"
  | "bag"
  | "arrow"
  | "close"
  | "plus"
  | "minus"
  | "menu"
  | "chevron"
  | "check"
  | "instagram"
  | "truck"
  | "gift"
  | "flower"
  | "link";
function Icon({
  name,
  size = 20,
  ...props
}: {
  name: IconName;
  size?: number;
  className?: string;
}) {
  const paths: Record<IconName, ReactNode> = {
    search: (
      <>
        <circle cx="10.8" cy="10.8" r="6.8" />
        <path d="m16 16 4.5 4.5" />
      </>
    ),
    user: (
      <>
        <circle cx="12" cy="7.5" r="3.5" />
        <path d="M4.5 21v-2a7.5 7.5 0 0 1 15 0v2" />
      </>
    ),
    heart: (
      <path d="M20.5 5.5a5.2 5.2 0 0 0-7.3 0L12 6.8l-1.2-1.3a5.2 5.2 0 0 0-7.3 7.4L12 21l8.5-8.1a5.2 5.2 0 0 0 0-7.4Z" />
    ),
    bag: (
      <>
        <path d="M5 7h14l1 14H4L5 7Z" />
        <path d="M8 8V6a4 4 0 0 1 8 0v2" />
      </>
    ),
    arrow: (
      <>
        <path d="M3 12h17M15 7l5 5-5 5" />
      </>
    ),
    close: <path d="m6 6 12 12M6 18 18 6" />,
    plus: <path d="M12 5v14M5 12h14" />,
    minus: <path d="M5 12h14" />,
    menu: <path d="M3 7h18M3 12h18M3 17h18" />,
    chevron: <path d="m6 9 6 6 6-6" />,
    check: <path d="m5 12 4 4L19 6" />,
    instagram: (
      <>
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <path d="M17.5 6.5h.01" />
      </>
    ),
    truck: (
      <>
        <path d="M2 5h12v12H2zM14 9h4l4 5v3h-8" />
        <circle cx="6" cy="18" r="2" />
        <circle cx="18" cy="18" r="2" />
      </>
    ),
    gift: (
      <>
        <path d="M3 8h18v4H3zM5 12v9h14v-9M12 8v13" />
        <path d="M12 8C3 8 6 0 10 4l2 4Zm0 0c9 0 6-8 2-4l-2 4Z" />
      </>
    ),
    flower: (
      <>
        <path d="M12 9c-6-9-12 1-5 4-5 7 5 11 6 3 7 5 12-5 4-6 3-8-8-10-5-1Z" />
        <circle cx="12" cy="12" r="2" />
      </>
    ),
    link: (
      <>
        <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
        <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
      </>
    ),
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {paths[name]}
    </svg>
  );
}

export type ProductColor = {
  name: string;
  hex: string;
};

export type Product = {
  id: number | string;
  name: string;
  category: string;
  categorySlug?: string;
  subcategory?: string;
  subcategoryName?: string;
  price: number;
  basePrice?: number;
  gstRate?: number;
  gstAmount?: number;
  originalPrice?: number;
  image: string;
  images?: string[];
  tag?: string;
  badge?: string;
  description?: string;
  colors?: ProductColor[];
  sizes?: string[];
  inStock?: boolean;
  sku?: string;
  weight?: number;
};

const CATEGORY_METADATA: Record<string, { note: string; defaultImage?: string }> = {
  "Hair Accessories": { note: "Soft stitches for everyday beauty." },
  "Flowers & Bouquets": { note: "A little love, forever." },
  "Clothing & Wearables": { note: "Comfort, thoughtfully crafted." },
  "Jewellery & Keychains": { note: "Little keepsakes to carry close." },
  "Bags & Purses": { note: "For your everyday stories." },
  "Amigurumi & Plushies": { note: "Small companions. Big hearts." },
  "Home & Living": { note: "A softer kind of home." },
};

const CLOUD_API_BASE = "https://simpleco.onrender.com/api";
const isLocalhost =
  typeof window !== "undefined" &&
  (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");
const API_BASE = isLocalhost ? "/api" : ((typeof import.meta !== "undefined" && import.meta.env?.VITE_API_URL) || CLOUD_API_BASE);

const money = (value: number) => `₹${value.toLocaleString("en-IN")}`;

const stripOrderPrefix = (val: string) =>
  String(val || "")
    .trim()
    .replace(/^#/, "")
    .replace(/^(BGC-ORD-)+/i, "")
    .toUpperCase();

const formatTrackingSuffix = (nextRaw: string, prevRaw = "") => {
  const cleaned = stripOrderPrefix(nextRaw).replace(/[^A-Z0-9-]/g, "");
  if (!cleaned) return "";
  if (/^[0-9-]+$/.test(cleaned)) {
    const digits = cleaned.replace(/-/g, "").slice(0, 12);
    if (digits.length > 6) {
      return `${digits.slice(0, 6)}-${digits.slice(6)}`;
    }
    const prevClean = stripOrderPrefix(prevRaw);
    const isDeleting = cleaned.length < prevClean.length;
    if (digits.length === 6 && (!isDeleting || cleaned.endsWith("-"))) {
      return `${digits}-`;
    }
    return digits;
  }
  return cleaned;
};

const formatFullOrderId = (val: string) => {
  const suffix = formatTrackingSuffix(val, val).replace(/-$/, "");
  return suffix ? `BGC-ORD-${suffix}` : "";
};

const isRealAwbNumber = (val?: string | null) => {
  if (!val) return false;
  const s = String(val).trim();
  return Boolean(s && !/^TRK-.*-IN$/i.test(s) && !/^TRK-BGC-/i.test(s) && !/^AWB-BGC-/i.test(s));
};

const getOrderShippingLabels = (order?: any) => {
  if (!order) return { courier: "Not assigned yet", awb: "Not assigned yet", hasRealAwb: false };
  const rawAwb = String(order.trackingNumber || order.shiprocketAwb || "").trim();
  const hasRealAwb = isRealAwbNumber(rawAwb);
  const awb = hasRealAwb ? rawAwb : "Not assigned yet";
  const srCourier = String(order.shiprocketCourier || "").trim();
  const cleanedCarrier = String(order.carrier || "")
    .replace(/\s*\(\d+\s*km\)\s*$/i, "")
    .trim();
  const courier = srCourier || (hasRealAwb && cleanedCarrier ? cleanedCarrier : "Not assigned yet");
  return { courier, awb, hasRealAwb };
};

const formatIstDateTime = (dateInput?: string | Date | null) => {
  if (!dateInput) return "";
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return "";
  const datePart = d.toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const timePart = d.toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
  return `${datePart}, ${timePart.toUpperCase()} IST`;
};

const formatOrderTimelineTime = (step: any, order: any) => {
  const raw = String(step?.time || "").trim();
  if (!raw) return "";
  const legacyMatch = raw.match(/^(Just now|Updated just now)\s*\(([^)]+)\)$/i);
  if (!legacyMatch) return raw;

  if ((step?.stage === "received" || /^Just now/i.test(raw)) && order?.createdAt) {
    const createdIst = formatIstDateTime(order.createdAt);
    if (createdIst) return createdIst;
  }

  const timeMatch = legacyMatch[2].trim().match(/^(\d{1,2}):(\d{2})\s*(am|pm)?$/i);
  if (!timeMatch) return raw.replace(/^(Just now|Updated just now)\s*/i, "");

  let h = parseInt(timeMatch[1], 10);
  const m = parseInt(timeMatch[2], 10);
  const mer = (timeMatch[3] || "").toLowerCase();
  if (mer === "pm" && h < 12) h += 12;
  if (mer === "am" && h === 12) h = 0;

  const totalIstMin = (h * 60 + m + 330) % (24 * 60);
  const istH24 = Math.floor(totalIstMin / 60);
  const istM = totalIstMin % 60;
  const istMer = istH24 >= 12 ? "PM" : "AM";
  const istH12 = istH24 % 12 || 12;
  const istTimeStr = `${String(istH12).padStart(2, "0")}:${String(istM).padStart(2, "0")} ${istMer} IST`;

  if (step?.current && order?.updatedAt) {
    const updDate = new Date(order.updatedAt);
    if (!Number.isNaN(updDate.getTime())) {
      const datePart = updDate.toLocaleDateString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "numeric",
        month: "short",
        year: "numeric",
      });
      return `${datePart}, ${istTimeStr}`;
    }
  }
  return istTimeStr;
};

const getOrderStatusDisplay = (order?: any) => {
  if (!order) {
    return { isCancelled: false, isDelivered: false, canCancel: false, label: "Order Confirmed" };
  }
  const code = String(order.statusCode || "").toLowerCase();
  const srStatus = String(order.shiprocketStatus || "");
  const rawLabel = String(order.statusLabel || "");
  const isCancelled = code === "cancelled" || /cancel/i.test(srStatus) || /cancel/i.test(rawLabel);
  const isDelivered = code === "delivered";
  const label = isCancelled
    ? order.refundStatus === "processed"
      ? "Order Cancelled • Refund Processed"
      : /cancel/i.test(rawLabel)
        ? rawLabel
        : "Order Cancelled"
    : rawLabel || order.statusCode || "Confirmed";
  return {
    isCancelled,
    isDelivered,
    canCancel: !isCancelled && !isDelivered && code !== "returned",
    label,
  };
};

function PasswordInput({
  name,
  minLength = 6,
  autoComplete,
  placeholder,
  required = true,
}: {
  name: string;
  minLength?: number;
  autoComplete?: string;
  placeholder?: string;
  required?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div style={{ position: "relative", display: "flex", alignItems: "center", width: "100%" }}>
      <input
        type={visible ? "text" : "password"}
        name={name}
        minLength={minLength}
        autoComplete={autoComplete}
        placeholder={placeholder}
        required={required}
        style={{ width: "100%", paddingRight: "44px" }}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? "Hide password" : "Show password"}
        title={visible ? "Hide password" : "Show password"}
        style={{
          position: "absolute",
          right: "8px",
          top: "50%",
          transform: "translateY(-50%)",
          border: "none",
          background: "transparent",
          color: "#66615b",
          cursor: "pointer",
          padding: "4px 6px",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: "11.5px",
          fontWeight: 600,
        }}
      >
        {visible ? (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
            <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
            <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
            <line x1="1" y1="1" x2="23" y2="23" />
          </svg>
        ) : (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        )}
      </button>
    </div>
  );
}

function SellerEmailErrorBox({
  message,
  sellerEmail = "babygurlcrochet@gmail.com",
  contextSubject,
  contextBody,
}: {
  message: string;
  sellerEmail?: string;
  contextSubject?: string;
  contextBody?: string;
}) {
  const cleanSeller = sellerEmail || "babygurlcrochet@gmail.com";
  const mailtoHref = `mailto:${cleanSeller}?subject=${encodeURIComponent(
    contextSubject || "Verification Email Assistance — BabyyGurll Crochet",
  )}&body=${encodeURIComponent(
    contextBody || "Hello BabyyGurll Crochet,\n\nI was unable to receive my verification email. Please assist.\n",
  )}`;
  return (
    <div
      role="alert"
      style={{
        marginTop: "12px",
        marginBottom: "12px",
        padding: "12px 14px",
        background: "#fff5f5",
        border: "1px solid #f5c2c0",
        borderRadius: "6px",
        color: "#8a221b",
        fontSize: "12.5px",
        lineHeight: 1.5,
        textAlign: "left",
      }}
    >
      <div style={{ fontWeight: 600, marginBottom: "8px" }}>
        {message || "Unable to send email. Please contact the seller."}
      </div>
      <a
        href={mailtoHref}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: "6px",
          padding: "7px 14px",
          background: "#202020",
          color: "#ffffff",
          borderRadius: "4px",
          fontSize: "12px",
          fontWeight: 500,
          textDecoration: "none",
        }}
      >
        Contact Seller ({cleanSeller}) →
      </a>
    </div>
  );
}

function ShiprocketTransitPanel({
  order,
  showHorizontalSteps = false,
  onRefresh,
  refreshing = false,
}: {
  order: any;
  showHorizontalSteps?: boolean;
  onRefresh?: () => void;
  refreshing?: boolean;
}) {
  const statusMeta = getOrderStatusDisplay(order);
  const shipLabels = getOrderShippingLabels(order);
  const rawTimeline =
    order?.timeline && order.timeline.length > 0
      ? order.timeline
      : [
          { stage: "received", title: "Order Placed", time: order?.dateFormatted || "", completed: true, current: (order?.statusStage || 0) === 0 },
          { stage: "crafted", title: "Handcrafting", time: "", completed: (order?.statusStage || 0) >= 1, current: order?.statusStage === 1 },
          { stage: "packed", title: "Packed", time: "", completed: (order?.statusStage || 0) >= 2, current: order?.statusStage === 2 },
          { stage: "shipped", title: "In Transit", time: "", completed: (order?.statusStage || 0) >= 3, current: order?.statusStage === 3 },
          { stage: "delivered", title: "Delivered", time: "", completed: (order?.statusStage || 0) >= 4, current: order?.statusStage === 4 },
        ];
  const shortStageNames: Record<string, string> = {
    received: "Placed",
    crafted: "Handcrafting",
    packed: "Packed",
    shipped: "In Transit",
    delivered: "Delivered",
    cancelled: "Cancelled",
  };
  const scans = Array.isArray(order?.shiprocketScans) ? order.shiprocketScans : [];
  const combinedStatus = `${order?.shiprocketStatus || ""} ${order?.shiprocketCurrentActivity || ""}`.trim();
  const isPrePickupStatus =
    /pickup\s*(generated|scheduled|queued|pending)|awb\s*assigned|ready\s*to\s*ship|\bnew\b|manifest\s*generated/i.test(
      combinedStatus,
    ) && !/picked\s*up|shipped|in\s*transit|out\s*for\s*delivery|delivered/i.test(combinedStatus);
  const isDelivered =
    statusMeta.isDelivered || Boolean(order?.shiprocketDeliveredAt) || /delivered/i.test(combinedStatus);
  const isPickedUp = Boolean(
    !statusMeta.isCancelled &&
      (order?.shiprocketPickedUp ||
        scans.length > 0 ||
        order?.shiprocketPickedAt ||
        isDelivered ||
        (/picked\s*up|shipped|in\s*transit|dispatched|out\s*for\s*delivery|reached/i.test(combinedStatus) &&
          !isPrePickupStatus)),
  );
  const pickupScheduledDate = String(order?.shiprocketPickupScheduledDate || "").trim();
  const pickedAt = String(order?.shiprocketPickedAt || "").trim();
  const originText = order?.shiprocketOrigin || "North Lakhimpur, Assam";
  const destText =
    order?.shiprocketDestination ||
    [order?.shippingAddress?.city, order?.shippingAddress?.state].filter(Boolean).join(", ") ||
    "Destination";
  const rawCurrentLoc = String(order?.shiprocketCurrentLocation || "").trim();
  const hasGenuineTransitLocation = Boolean(
    isPickedUp &&
      rawCurrentLoc &&
      (scans.length > 0 ||
        isDelivered ||
        rawCurrentLoc.toLowerCase() !== String(order?.shiprocketDestination || "").trim().toLowerCase()),
  );

  let statusBoxLabel = "ATELIER STATUS";
  let statusBoxValue = "Preparing at Studio";
  let statusBoxSub = `Origin: ${originText}`;

  if (statusMeta.isCancelled) {
    statusBoxLabel = "SHIPMENT STATUS";
    statusBoxValue = "Order Cancelled";
    statusBoxSub = order?.cancelledAt ? `Cancelled on ${order.cancelledAt}` : "";
  } else if (isDelivered) {
    statusBoxLabel = "DELIVERY STATUS";
    statusBoxValue = `Delivered · ${destText}`;
    statusBoxSub = order?.shiprocketDeliveredAt
      ? `Delivered on ${order.shiprocketDeliveredAt}`
      : order?.shiprocketLastScanAt || "";
  } else if (hasGenuineTransitLocation) {
    statusBoxLabel = "CURRENT REACHED LOCATION";
    statusBoxValue = rawCurrentLoc;
    statusBoxSub = order?.shiprocketLastScanAt ? `Updated: ${order.shiprocketLastScanAt}` : "";
  } else if (isPickedUp) {
    statusBoxLabel = "PICKUP & TRANSIT STATUS";
    statusBoxValue = "Package Picked Up";
    statusBoxSub = pickedAt
      ? `Picked on ${pickedAt} · ${originText}`
      : `Collected from ${originText} · Awaiting next hub scan`;
  } else if (
    pickupScheduledDate ||
    /pickup\s*(scheduled|generated|queued)/i.test(combinedStatus) ||
    shipLabels.hasRealAwb
  ) {
    statusBoxLabel = "PICKUP STATUS";
    statusBoxValue = "Pickup Scheduled";
    statusBoxSub = pickupScheduledDate
      ? `Scheduled Date: ${pickupScheduledDate} · ${originText}`
      : `Scheduled for pickup at ${originText}`;
  }

  const transitActivityText =
    !isPickedUp && (pickupScheduledDate || /pickup\s*(scheduled|generated|queued)/i.test(combinedStatus))
      ? order?.shiprocketStatus || "Pickup Scheduled"
      : isPickedUp && scans.length === 0 && !isDelivered
        ? "Package Picked Up · In Transit"
        : order?.shiprocketCurrentActivity || order?.shiprocketStatus || statusMeta.label;
  const currentLocation = rawCurrentLoc || originText;

  return (
    <div
      style={{
        marginTop: showHorizontalSteps ? "14px" : "0",
        marginBottom: showHorizontalSteps ? "0" : "24px",
        padding: "16px",
        background: "#faf9f5",
        border: "1px solid #e4ddd3",
        borderRadius: "8px",
      }}
    >
      {showHorizontalSteps && (
        <div style={{ marginBottom: "16px", paddingBottom: "14px", borderBottom: "1px solid #e7e0d6" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "8px",
              marginBottom: "12px",
              flexWrap: "wrap",
            }}
          >
            <span className="eyebrow" style={{ margin: 0 }}>
              LIVE PACKAGE TRACKING
            </span>
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={refreshing}
                style={{
                  padding: "4px 10px",
                  fontSize: "11px",
                  fontWeight: 600,
                  borderRadius: "4px",
                  border: "1px solid #dcd7ce",
                  background: "#ffffff",
                  color: "#202020",
                  cursor: refreshing ? "wait" : "pointer",
                }}
              >
                {refreshing ? "Syncing Shiprocket…" : "Refresh live status"}
              </button>
            )}
          </div>

          {statusMeta.isCancelled ? (
            <div
              style={{
                padding: "10px 12px",
                background: "#fff1f2",
                border: "1px solid #fecdd3",
                borderRadius: "6px",
                color: "#be123c",
                fontSize: "12.5px",
                fontWeight: 600,
              }}
            >
              {statusMeta.label}
              {order?.cancelReason ? ` — ${order.cancelReason}` : ""}
            </div>
          ) : (
            <div style={{ overflowX: "auto", paddingBottom: "4px" }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  justifyContent: "space-between",
                  gap: "6px",
                  minWidth: "500px",
                  position: "relative",
                }}
              >
                {rawTimeline.map((step: any, idx: number) => {
                  const isDone = Boolean(step.completed || idx < (order?.statusStage || 0));
                  const isCurrent = Boolean(step.current || idx === (order?.statusStage || 0));
                  const isNextDone =
                    idx < rawTimeline.length - 1 &&
                    Boolean(rawTimeline[idx + 1]?.completed || idx + 1 <= (order?.statusStage || 0));
                  const stepLabel = shortStageNames[step.stage] || step.title;
                  const stepTime = formatOrderTimelineTime(step, order);
                  return (
                    <div
                      key={step.stage || idx}
                      style={{
                        flex: 1,
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        textAlign: "center",
                        position: "relative",
                        padding: "0 4px",
                      }}
                    >
                      {idx < rawTimeline.length - 1 && (
                        <div
                          style={{
                            position: "absolute",
                            top: "12px",
                            left: "50%",
                            width: "100%",
                            height: "2px",
                            background: isDone && isNextDone ? "#4b6748" : "#dcd7ce",
                            zIndex: 0,
                          }}
                        />
                      )}
                      <span
                        style={{
                          position: "relative",
                          zIndex: 1,
                          width: "26px",
                          height: "26px",
                          borderRadius: "50%",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: "11px",
                          fontWeight: 700,
                          background: isDone ? "#4b6748" : isCurrent ? "#202020" : "#ffffff",
                          color: isDone || isCurrent ? "#ffffff" : "#8c8479",
                          border: isDone || isCurrent ? "none" : "1.5px solid #c9c0b1",
                        }}
                      >
                        {isDone ? "✓" : idx + 1}
                      </span>
                      <span
                        style={{
                          marginTop: "6px",
                          fontSize: "11.5px",
                          fontWeight: isCurrent || isDone ? 600 : 500,
                          color: isCurrent ? "#202020" : isDone ? "#3e4f3c" : "#8c8479",
                          lineHeight: 1.25,
                        }}
                      >
                        {stepLabel}
                      </span>
                      {stepTime && (
                        <span style={{ marginTop: "2px", fontSize: "10px", color: "#77736e", lineHeight: 1.2 }}>
                          {stepTime}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Live Shiprocket Pickup / Picked / Transit Hub Location */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
          gap: "12px",
          background: "#ffffff",
          border: "1px solid #e4ddd3",
          borderRadius: "6px",
          padding: "12px 14px",
        }}
      >
        <div>
          <span style={{ fontSize: "10px", textTransform: "uppercase", letterSpacing: "0.06em", color: "#8c8479", display: "block" }}>
            {statusBoxLabel}
          </span>
          <strong style={{ fontSize: "13px", color: "#202020" }}>{statusBoxValue}</strong>
          {statusBoxSub && (
            <div style={{ fontSize: "11px", color: "#66615b", marginTop: "2px" }}>
              {statusBoxSub}
            </div>
          )}
        </div>
        <div>
          <span style={{ fontSize: "10px", textTransform: "uppercase", letterSpacing: "0.06em", color: "#8c8479", display: "block" }}>
            Shiprocket Status &amp; Route
          </span>
          <strong style={{ fontSize: "12.5px", color: "#263B59" }}>{transitActivityText}</strong>
          <div style={{ fontSize: "11px", color: "#66615b", marginTop: "2px" }}>
            {originText} → {destText}
          </div>
        </div>
        <div>
          {(() => {
            const hasAssignedEta = Boolean(
              shipLabels.hasRealAwb &&
                shipLabels.courier !== "Not assigned yet" &&
                order?.estimatedDelivery,
            );
            return (
              <>
                <span style={{ fontSize: "10px", textTransform: "uppercase", letterSpacing: "0.06em", color: "#8c8479", display: "block" }}>
                  {hasAssignedEta ? "Courier & ETA" : "Courier & AWB"}
                </span>
                <strong style={{ fontSize: "12.5px", color: "#202020" }}>{shipLabels.courier}</strong>
                <div style={{ fontSize: "11px", color: "#66615b", marginTop: "2px" }}>
                  AWB: {shipLabels.awb}
                  {hasAssignedEta ? ` · Est. ${order.estimatedDelivery}` : ""}
                </div>
              </>
            );
          })()}
        </div>
      </div>

      {/* Live Scan Checkpoints from Shiprocket */}
      {scans.length > 0 ? (
        <div style={{ marginTop: "12px" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "8px",
              marginBottom: "8px",
              flexWrap: "wrap",
            }}
          >
            <span style={{ fontSize: "11px", fontWeight: 700, color: "#555047", textTransform: "uppercase", letterSpacing: "0.05em" }}>
              Live Courier Checkpoints ({scans.length})
            </span>
            {order?.shiprocketTrackUrl && (
              <a
                href={order.shiprocketTrackUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{ fontSize: "11.5px", color: "#263B59", fontWeight: 600, textDecoration: "underline" }}
              >
                Open Shiprocket Tracking ↗
              </a>
            )}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "6px", maxHeight: "200px", overflowY: "auto" }}>
            {scans.map((scan: any, sIdx: number) => (
              <div
                key={`${scan.date || ""}-${sIdx}`}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: "12px",
                  padding: "8px 10px",
                  background: sIdx === 0 ? "#ffffff" : "#f7f4ee",
                  border: sIdx === 0 ? "1px solid #cfc7ba" : "1px solid #e7e0d6",
                  borderRadius: "5px",
                  fontSize: "12px",
                }}
              >
                <div>
                  <strong style={{ color: "#202020", display: "block" }}>
                    {scan.location || currentLocation}
                  </strong>
                  <span style={{ color: "#555047" }}>{scan.activity || scan.status}</span>
                </div>
                {scan.date && (
                  <span style={{ fontSize: "11px", color: "#77736e", whiteSpace: "nowrap" }}>
                    {scan.date}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div style={{ marginTop: "10px", fontSize: "11.5px", color: "#77736e" }}>
          {statusMeta.isCancelled
            ? "Shipment updates stopped as this order has been cancelled."
            : isPickedUp
              ? `Package picked up from ${originText}. Live hub-to-hub scan history from ${shipLabels.courier} will appear here as it travels toward ${destText}.`
              : pickupScheduledDate
                ? `Pickup is scheduled with ${shipLabels.courier} for ${pickupScheduledDate} from ${originText}. Live hub tracking starts right after pickup.`
                : shipLabels.hasRealAwb
                  ? `Pickup generated with ${shipLabels.courier}. Live transit checkpoints will appear here once the courier picks up the package.`
                  : "Detailed transit checkpoints will appear here automatically once Shiprocket pickup is scheduled and picked up."}
        </div>
      )}
    </div>
  );
}

const getProductCode = (product?: Product | null): string => {
  if (!product) return "";
  const rawSku = product.sku ? String(product.sku).trim() : "";
  if (rawSku) return rawSku.toUpperCase();
  return String(product.id || "").trim();
};

const getProductUrl = (product?: Product | null): string => {
  const code = getProductCode(product);
  return code ? `/product/${encodeURIComponent(code)}` : "/shop";
};

const slugifyCategory = (value: string): string =>
  String(value || "")
    .toLowerCase()
    .trim()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "");

const POLICY_TO_SLUG: Record<string, string> = {
  "Shipping & delivery": "shipping",
  "Returns & exchanges": "returns",
  "Care guide": "care-guide",
  "Privacy policy": "privacy",
  "Terms & conditions": "terms",
};

const SLUG_TO_POLICY: Record<string, string> = Object.fromEntries(
  Object.entries(POLICY_TO_SLUG).map(([title, slug]) => [slug, title]),
);

const findProductByCode = (list: Product[], rawCode: string): Product | undefined => {
  const code = String(rawCode || "").trim();
  if (!code) return undefined;
  const upper = code.toUpperCase();
  const lower = code.toLowerCase();
  return (
    list.find((p) => p.sku && String(p.sku).trim().toUpperCase() === upper) ||
    list.find((p) => String(p.id).trim().toLowerCase() === lower)
  );
};

const mapApiProduct = (p: any): Product => ({
  id: p.id || String(p._id),
  name: p.name,
  category:
    p.categoryName ||
    (p.category
      ? p.category.replace(/-/g, " ").replace(/\b\w/g, (c: string) => c.toUpperCase())
      : "Handcrafted Pieces"),
  categorySlug: p.category,
  subcategory: p.subcategory || "",
  subcategoryName: p.subcategoryName || "",
  price: Number(p.price) || 0,
  basePrice: p.basePrice ? Number(p.basePrice) : undefined,
  gstRate: p.gstRate ? Number(p.gstRate) : undefined,
  gstAmount: p.gstAmount !== undefined ? Number(p.gstAmount) : undefined,
  originalPrice: p.originalPrice ? Number(p.originalPrice) : undefined,
  image: p.image || "/images/craft-editorial.png",
  images:
    Array.isArray(p.images) && p.images.length > 0
      ? p.images
      : p.image
        ? [p.image]
        : [],
  tag:
    p.badge && p.badge !== "Published"
      ? p.badge
      : p.inStock === false
        ? "SOLD OUT"
        : undefined,
  badge: p.badge,
  description:
    p.description ||
    "Artisanal crochet piece hand-stitched with premium milk cotton yarn.",
  colors: Array.isArray(p.colors) ? p.colors : [],
  sizes: Array.isArray(p.sizes) ? p.sizes : [],
  inStock: p.inStock !== false,
  sku: p.sku || "",
  weight: Number(p.weight) || 250,
});

type ParsedAppRoute = {
  page: string;
  productCode?: string;
  category?: string;
  categorySlug?: string;
  query?: string;
  policy?: string;
  orderId?: string;
  isAdmin?: boolean;
};

const parseAppRoute = (pathname: string, search = "", hash = ""): ParsedAppRoute => {
  const cleanPath = (pathname || "/").replace(/\/+$/, "") || "/";
  const lowerPath = cleanPath.toLowerCase();
  const params = new URLSearchParams(search || "");
  const q = params.get("q") || "";
  const isAdminHash = hash === "#admin" || hash === "#/admin";

  if (lowerPath === "/admin" || isAdminHash) {
    return { page: "home", isAdmin: true };
  }
  if (lowerPath === "/" || lowerPath === "/home") {
    return { page: "home" };
  }
  if (lowerPath.startsWith("/product/")) {
    const rawCode = cleanPath.slice("/product/".length).split("/")[0];
    try {
      return { page: "product", productCode: decodeURIComponent(rawCode) };
    } catch {
      return { page: "product", productCode: rawCode };
    }
  }
  if (lowerPath === "/shop" || lowerPath === "/collections") {
    return { page: "shop", category: "All pieces", query: q };
  }
  if (lowerPath.startsWith("/shop/") || lowerPath.startsWith("/collections/")) {
    const prefixLen = lowerPath.startsWith("/shop/") ? "/shop/".length : "/collections/".length;
    const rawSlug = cleanPath.slice(prefixLen).split("/")[0];
    let decodedSlug = rawSlug;
    try {
      decodedSlug = decodeURIComponent(rawSlug);
    } catch {}
    const normSlug = decodedSlug.toLowerCase();
    if (normSlug === "all" || normSlug === "all-pieces") {
      return { page: "shop", category: "All pieces", query: q };
    }
    if (normSlug === "new-arrivals" || normSlug === "new") {
      return { page: "shop", category: "New arrivals", query: q };
    }
    if (normSlug === "bestsellers" || normSlug === "best-sellers") {
      return { page: "shop", category: "Bestsellers", query: q };
    }
    return { page: "shop", categorySlug: normSlug, query: q };
  }
  if (lowerPath === "/bouquet" || lowerPath === "/bouquet-studio" || lowerPath === "/custom-orders") {
    return { page: "bouquet" };
  }
  if (lowerPath === "/commission" || lowerPath === "/commissions") {
    return { page: "commission" };
  }
  if (lowerPath === "/about" || lowerPath === "/our-story") {
    return { page: "about" };
  }
  if (lowerPath === "/cart" || lowerPath === "/bag") {
    return { page: "cart" };
  }
  if (lowerPath === "/wishlist" || lowerPath === "/favourites") {
    return { page: "wishlist" };
  }
  if (lowerPath === "/checkout") {
    return { page: "checkout" };
  }
  if (lowerPath === "/account") {
    return { page: "account" };
  }
  if (lowerPath === "/contact") {
    return { page: "contact" };
  }
  if (lowerPath === "/track" || lowerPath === "/tracking") {
    return { page: "tracking" };
  }
  if (lowerPath.startsWith("/track/")) {
    const rawOrder = cleanPath.slice("/track/".length).split("/")[0];
    try {
      return { page: "tracking", orderId: decodeURIComponent(rawOrder) };
    } catch {
      return { page: "tracking", orderId: rawOrder };
    }
  }
  if (lowerPath === "/policies" || lowerPath === "/policy") {
    return { page: "policies", policy: "Shipping & delivery" };
  }
  if (lowerPath.startsWith("/policies/")) {
    const slug = lowerPath.slice("/policies/".length).split("/")[0];
    return { page: "policies", policy: SLUG_TO_POLICY[slug] || "Shipping & delivery" };
  }
  return { page: "home" };
};

interface SavedAddress {
  _id?: string;
  label?: string;
  recipientName: string;
  phone: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  country: string;
  isDefault?: boolean;
}

interface UserProfile {
  _id?: string;
  name: string;
  email: string;
  phone?: string;
  memberTier?: string;
  memberSince?: string;
  savedAddresses?: SavedAddress[];
  isAdmin?: boolean;
}

function normalizeSavedAddresses(addresses?: SavedAddress[] | null): SavedAddress[] {
  if (!Array.isArray(addresses) || addresses.length === 0) return [];
  const cleaned = addresses.filter((a) => a && (a.street || a.zip || a.city));
  if (cleaned.length === 0) return [];
  let defaultIdx = -1;
  cleaned.forEach((a, idx) => {
    if (a.isDefault) defaultIdx = idx;
  });
  if (defaultIdx === -1) defaultIdx = 0;
  return cleaned.map((a, idx) => ({
    ...a,
    isDefault: idx === defaultIdx,
  }));
}

type CartItem = { product: Product; quantity: number; color: string };
type Panel = "bag" | "search" | "account" | "menu" | null;

function SkeletonProductCard() {
  return (
    <article className="product-card skeleton-card" aria-hidden="true">
      <div className="product-image-wrap">
        <div className="skeleton-box skeleton-image" />
      </div>
      <div className="product-meta" style={{ marginTop: 14 }}>
        <div className="skeleton-box skeleton-text" style={{ width: "65%" }} />
        <div className="skeleton-box skeleton-text" style={{ width: "22%" }} />
      </div>
      <div className="skeleton-box skeleton-text-sub" />
    </article>
  );
}

function SkeletonCollectionCard() {
  return (
    <div className="collection-card skeleton-card" aria-hidden="true">
      <div className="collection-image">
        <div className="skeleton-box skeleton-collection-image" />
      </div>
      <div className="collection-title" style={{ marginTop: 16 }}>
        <div className="skeleton-box skeleton-text" style={{ width: "75%", height: 18 }} />
      </div>
      <div className="skeleton-box skeleton-text" style={{ width: "90%", height: 10, marginTop: 8 }} />
    </div>
  );
}

function ProductCardItem({
  product,
  isSaved,
  onShow,
  onToggleWish,
  onQuickAdd,
  imageSrc,
  formattedPrice,
}: {
  product: Product;
  isSaved: boolean;
  onShow: (p: Product) => void;
  onToggleWish: (id: string) => void;
  onQuickAdd: (p: Product) => void;
  imageSrc: string;
  formattedPrice: string;
}) {
  const productHref = getProductUrl(product);
  const handleOpenProduct = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    onShow(product);
  };
  return (
    <article className="product-card">
      <div className="product-image-wrap">
        <a
          className="product-picture"
          href={productHref}
          onClick={handleOpenProduct}
          aria-label={`View ${product.name}`}
        >
          <img src={imageSrc} alt={product.name} loading="lazy" />
        </a>
        {product.tag && <span className="product-tag">{product.tag}</span>}
        <button
          className={`wish-button ${isSaved ? "is-saved" : ""}`}
          onClick={() => onToggleWish(String(product.id))}
          aria-label={`${isSaved ? "Remove from" : "Add to"} wishlist`}
        >
          <Icon name="heart" size={19} />
        </button>
        <button className="quick-add" onClick={() => onQuickAdd(product)}>
          Quick add
          <Icon name="plus" size={16} />
        </button>
      </div>
      <div className="product-meta">
        <a href={productHref} onClick={handleOpenProduct}>{product.name}</a>
        <span>{formattedPrice}</span>
      </div>
      <p className="product-subtitle">
        {product.category}
        {product.sku ? ` · ${product.sku}` : ""}
      </p>
    </article>
  );
}

function NewsletterSection({ onSubscribe }: { onSubscribe: () => void }) {
  return (
    <section className="newsletter">
      <div>
        <span className="eyebrow">LET GOOD THINGS FIND YOU</span>
        <h2>A little something, just for you.</h2>
        <p>New collections, studio stories, and thoughtful things. Occasionally.</p>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSubscribe();
          event.currentTarget.reset();
        }}
      >
        <label className="sr-only" htmlFor="newsletter-email">
          Email address
        </label>
        <input id="newsletter-email" type="email" placeholder="Your email address" required />
        <button className="button button-dark" type="submit">
          Join the list
          <Icon name="arrow" size={17} />
        </button>
      </form>
    </section>
  );
}

function App() {
  const initialRoute =
    typeof window !== "undefined"
      ? parseAppRoute(window.location.pathname, window.location.search, window.location.hash)
      : { page: "home" };
  const [page, setPage] = useState(initialRoute.page);
  const [panel, setPanel] = useState<Panel>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeProduct, setActiveProduct] = useState<Product | null>(null);
  const [pendingProductCode, setPendingProductCode] = useState<string | null>(initialRoute.productCode || null);
  const [pendingCategorySlug, setPendingCategorySlug] = useState<string | null>(initialRoute.categorySlug || null);
  const [selectedImage, setSelectedImage] = useState<string>("");
  const [category, setCategory] = useState(initialRoute.category || "All pieces");
  const [sort, setSort] = useState("Featured");
  const [filterOpen, setFilterOpen] = useState(false);
  const [underBudget, setUnderBudget] = useState(false);
  // Persistent wishlist loaded from localStorage
  const [wishlist, setWishlist] = useState<(number | string)[]>(() => {
    try {
      const saved = localStorage.getItem("bgc_wishlist_inr_v1");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {
      console.warn("Failed to read wishlist from localStorage:", e);
    }
    return [];
  });

  // Persistent shopping bag/cart loaded from localStorage
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem("bgc_cart_inr_v1");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.filter(
            (item: any) =>
              item &&
              item.product &&
              item.product.id != null &&
              typeof item.quantity === "number" &&
              item.quantity > 0
          );
        }
      }
    } catch (e) {
      console.warn("Failed to read cart from localStorage:", e);
    }
    return [];
  });
  const itemCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const total = cart.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
  const [quantity, setQuantity] = useState(1);
  const [color, setColor] = useState("Natural ivory");
  const [query, setQuery] = useState(initialRoute.query || "");
  const [toast, setToast] = useState("");
  const [scrolled, setScrolled] = useState(false);
  const [loginMode, setLoginMode] = useState<"login" | "register" | "forgot">("login");

  // Real authenticated user state persisted in localStorage
  const [user, setUser] = useState<UserProfile | null>(() => {
    try {
      const stored = localStorage.getItem("bgc_auth_user_v2");
      if (!stored) return null;
      const parsed = JSON.parse(stored);
      if (parsed && Array.isArray(parsed.savedAddresses)) {
        parsed.savedAddresses = normalizeSavedAddresses(parsed.savedAddresses);
      }
      return parsed;
    } catch {
      return null;
    }
  });

  const [customer, setCustomer] = useState(() => {
    try {
      const stored = localStorage.getItem("bgc_auth_user_v2");
      if (stored) {
        const u = JSON.parse(stored);
        return u.name || u.email || "";
      }
    } catch {}
    return "";
  });

  // Auth flow states
  const [authRedirect, setAuthRedirect] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string>("");
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authStep, setAuthStep] = useState<"credentials" | "otp">("credentials");
  const [authUseOtpOnly, setAuthUseOtpOnly] = useState(false);
  const [pendingAuthData, setPendingAuthData] = useState<{
    name: string;
    phone: string;
    email: string;
    password: string;
    otpOnly?: boolean;
  } | null>(null);
  const [authOtpInput, setAuthOtpInput] = useState("");
  const [authEmailFailed, setAuthEmailFailed] = useState<{ message: string; sellerEmail?: string } | null>(null);
  const [authOtpCooldown, setAuthOtpCooldown] = useState(0);
  const [googleAuthLoading, setGoogleAuthLoading] = useState(false);

  // Real order and checkout states
  const [placingOrder, setPlacingOrder] = useState(false);
  const [orderError, setOrderError] = useState("");
  const [placedOrder, setPlacedOrder] = useState<{
    orderId: string;
    trackingNumber: string;
    carrier: string;
    estimatedDelivery: string;
    total: number;
    paymentMethod?: string;
    shippingAddress: any;
    items: any[];
  } | null>(null);
  const [checkoutShippingMethod, setCheckoutShippingMethod] = useState<"standard" | "express">("standard");
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    discountType: string;
    discountValue: number;
    calculatedDiscount: number;
    freeShipping: boolean;
    isOneTimeUse?: boolean;
  } | null>(null);
  const [couponError, setCouponError] = useState("");
  const [applyingCoupon, setApplyingCoupon] = useState(false);
  const [userOrders, setUserOrders] = useState<any[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [userNotifications, setUserNotifications] = useState<any[]>([]);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);
  const [loadingNotifications, setLoadingNotifications] = useState(false);

  // Controlled checkout inputs initialized and synced from authenticated user
  const [checkoutEmail, setCheckoutEmail] = useState("");
  const [checkoutFirstName, setCheckoutFirstName] = useState("");
  const [checkoutLastName, setCheckoutLastName] = useState("");
  const [checkoutStreet, setCheckoutStreet] = useState("");
  const [checkoutCity, setCheckoutCity] = useState("North Lakhimpur");
  const [checkoutPin, setCheckoutPin] = useState("787001");
  const [checkoutState, setCheckoutState] = useState("Assam");
  const [checkoutPhone, setCheckoutPhone] = useState("");
  const [checkoutAddressMode, setCheckoutAddressMode] = useState<"saved" | "new">("saved");
  const [selectedSavedAddressKey, setSelectedSavedAddressKey] = useState("");
  const [saveNewCheckoutAddress, setSaveNewCheckoutAddress] = useState(false);
  const [checkoutOtpSent, setCheckoutOtpSent] = useState(false);
  const [checkoutOtpSending, setCheckoutOtpSending] = useState(false);
  const [checkoutOtpVerifying, setCheckoutOtpVerifying] = useState(false);
  const [checkoutOtpInput, setCheckoutOtpInput] = useState("");
  const [checkoutOtpVerified, setCheckoutOtpVerified] = useState(false);
  const [checkoutOtpToken, setCheckoutOtpToken] = useState("");
  const [checkoutOtpVerifiedEmail, setCheckoutOtpVerifiedEmail] = useState("");
  const [checkoutOtpError, setCheckoutOtpError] = useState("");
  const [checkoutEmailFailed, setCheckoutEmailFailed] = useState<{ message: string; sellerEmail?: string } | null>(null);
  const [checkoutOtpCooldown, setCheckoutOtpCooldown] = useState(0);

  const [accountTab, setAccountTab] = useState("Overview");
  const [showNewAddressForm, setShowNewAddressForm] = useState(false);
  const [addressActionId, setAddressActionId] = useState<string | null>(null);
  const [studioFlowers, setStudioFlowers] = useState("Roses");
  const [studioPalette, setStudioPalette] = useState("Ivory & sage");
  const [studioSize, setStudioSize] = useState("Classic · 5 stems");
  const [customMainCategory, setCustomMainCategory] = useState<string>("Flowers & Bouquets");
  const [customSubcategory, setCustomSubcategory] = useState<string>("Crochet Roses");
  const [selectedCustomProductId, setSelectedCustomProductId] = useState<string | null>(null);
  const [customName, setCustomName] = useState<string>("");
  const [customWhatsapp, setCustomWhatsapp] = useState<string>("");
  const [customLocation, setCustomLocation] = useState<string>("");
  const [customEmail, setCustomEmail] = useState<string>("");
  const [customCategory, setCustomCategory] = useState<string>("Flowers & Bouquets — Crochet Roses");
  const [customBudget, setCustomBudget] = useState<string>("₹1,000 – ₹2,500");
  const [customNotes, setCustomNotes] = useState<string>("");
  const [customRefImage, setCustomRefImage] = useState<string>("");
  const [customSubmitting, setCustomSubmitting] = useState<boolean>(false);
  const [customReceipt, setCustomReceipt] = useState<any | null>(null);

  useEffect(() => {
    if (user?.name && !customName) setCustomName(user.name);
    if (user?.email && !customEmail) setCustomEmail(user.email);
  }, [user?.name, user?.email]);
  const [policy, setPolicy] = useState(initialRoute.policy || "Shipping & delivery");
  const [tracking, setTracking] = useState(false);
  const [trackOrderNumber, setTrackOrderNumber] = useState(initialRoute.orderId || "");
  const [trackEmail, setTrackEmail] = useState("");
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [trackedOrder, setTrackedOrder] = useState<any | null>(null);
  const [trackError, setTrackError] = useState("");
  const [trackOtpSent, setTrackOtpSent] = useState(false);
  const [trackOtpInput, setTrackOtpInput] = useState("");
  const [trackEmailFailed, setTrackEmailFailed] = useState<{ message: string; sellerEmail?: string } | null>(null);
  const [trackOtpCooldown, setTrackOtpCooldown] = useState(0);
  const [trackVerifiedEmail, setTrackVerifiedEmail] = useState("");
  const [expandedAccountOrderId, setExpandedAccountOrderId] = useState<string | null>(null);
  const [refreshingAccountTrackId, setRefreshingAccountTrackId] = useState<string | null>(null);
  const [userMatchedOrders, setUserMatchedOrders] = useState<any[]>([]);
  const [cancelModalOrder, setCancelModalOrder] = useState<any | null>(null);
  const [cancelReasonInput, setCancelReasonInput] = useState("");
  const [cancellingOrderId, setCancellingOrderId] = useState<string | null>(null);
  const [addressSaved, setAddressSaved] = useState(false);
  const [checkoutDone, setCheckoutDone] = useState(false);
  const [shippingInfo, setShippingInfo] = useState<{
    shippingCost: number;
    codCharges?: number;
    additionalCharges?: number;
    chargesBreakdown?: {
      freightCharge: number;
      whatsappCharges: number;
      coverageCharges: number;
      otherCharges: number;
      entryTax: number;
      codCharges: number;
      totalRawWithoutCod: number;
      totalRawWithCod: number;
    };
    partnerName: string;
    distanceKm: number;
    originCity: string;
    destinationCity: string;
    exampleCalculation: string;
    expectedDate?: string;
    estimatedDays?: string;
    options?: {
      standard: {
        name: string;
        rate: number;
        codCharges?: number;
        freightCharge?: number;
        additionalCharges?: number;
        chargesBreakdown?: any;
        etd: string;
        expectedDate: string;
        mode: string;
      };
      express: {
        name: string;
        rate: number;
        codCharges?: number;
        freightCharge?: number;
        additionalCharges?: number;
        chargesBreakdown?: any;
        etd: string;
        expectedDate: string;
        mode: string;
      };
    };
  } | null>(null);
  const [calculatingShipping, setCalculatingShipping] = useState(false);
  const [showAdminPanel, setShowAdminPanel] = useState<boolean>(() => {
    if (initialRoute.isAdmin) return true;
    try {
      return sessionStorage.getItem("bgc_admin_open") === "1";
    } catch {
      return false;
    }
  });
  const openAdminPortal = () => {
    setShowAdminPanel(true);
    try {
      sessionStorage.setItem("bgc_admin_open", "1");
      if (
        window.location.pathname !== "/admin" &&
        window.location.hash !== "#admin" &&
        window.location.hash !== "#/admin"
      ) {
        window.history.pushState(null, "", "/admin");
      }
    } catch {}
  };
  const [storeSettings, setStoreSettings] = useState<{
    announcementText?: string;
    announcementBadge?: string;
    announcementActive?: boolean;
    customOrdersEnabled?: boolean;
    supportPhone?: string;
    instagramUrl?: string;
    socialLinks?: {
      instagram?: string;
      pinterest?: string;
      facebook?: string;
      whatsapp?: string;
      youtube?: string;
    };
  }>({
    announcementText: "Thoughtfully handmade. Beautifully yours.",
    announcementBadge: "Complimentary shipping on orders above ₹2,500",
    announcementActive: true,
    customOrdersEnabled: true,
    instagramUrl: "https://instagram.com/babyygurll.in",
    socialLinks: {
      instagram: "https://instagram.com/babyygurll.in"
    }
  });

  const fetchStoreSettings = async () => {
    try {
      const res = await api.getSettings();
      if (res && res.data) {
        setStoreSettings(res.data);
      }
    } catch (e) {
      // Use fallback defaults
    }
  };

  useEffect(() => {
    const onCustomerSessionExpired = () => {
      setUser(null);
      setCustomer("");
      try {
        localStorage.removeItem("bgc_auth_user_v2");
        localStorage.removeItem("bgc_auth_token_v2");
      } catch {}
      setAuthNotice("Your session expired for security. Please sign in again.");
    };
    window.addEventListener("bgc:customer-session-expired", onCustomerSessionExpired);
    return () => window.removeEventListener("bgc:customer-session-expired", onCustomerSessionExpired);
  }, []);

  useEffect(() => {
    fetchStoreSettings();
    // Auto-recover paid order if customer switched back from UPI app (GPay/PhonePe/Paytm) or reloaded tab
    const rawPending = (() => {
      try {
        return localStorage.getItem("bgc_pending_paid_checkout");
      } catch {
        return null;
      }
    })();
    if (rawPending) {
      recoverPendingCheckoutSession().catch(() => {});
    }
  }, []);

  useEffect(() => {
    const checkAdminHash = () => {
      if (
        window.location.hash === "#admin" ||
        window.location.hash === "#/admin" ||
        window.location.pathname === "/admin"
      ) {
        try {
          sessionStorage.setItem("bgc_admin_open", "1");
        } catch {}
        setShowAdminPanel(true);
      }
    };
    checkAdminHash();
    window.addEventListener("hashchange", checkAdminHash);
    return () => window.removeEventListener("hashchange", checkAdminHash);
  }, []);

  // Dynamically detect shipping charge against distance & delivery partners
  useEffect(() => {
    const cleanPin = checkoutPin.replace(/[^0-9]/g, "");
    if (cleanPin.length === 6 && (page === "checkout" || page === "cart")) {
      let isCurrent = true;
      setCalculatingShipping(true);

      const totalWeightKg = Math.max(
        0.5,
        cart.reduce((sum, it) => sum + ((Number((it.product as any)?.weight) || 250) / 1000) * it.quantity, 0),
      );

      const formatFallbackDate = (daysAhead: number) =>
        new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000).toLocaleDateString("en-IN", {
          timeZone: "Asia/Kolkata",
          weekday: "short",
          day: "numeric",
          month: "short",
          year: "numeric",
        });

      const resolveExpectedDate = (etd?: string, days?: string | number, fallbackDays = 5) => {
        if (etd && typeof etd === "string") {
          const lower = etd.toLowerCase();
          if (!lower.includes("day") && !lower.includes("dispatch")) {
            const parsed = new Date(etd);
            if (!Number.isNaN(parsed.getTime()) && parsed.getTime() > Date.now() - 86400000) {
              return parsed.toLocaleDateString("en-IN", {
                timeZone: "Asia/Kolkata",
                weekday: "short",
                day: "numeric",
                month: "short",
                year: "numeric",
              });
            }
          }
        }
        const m = String(days || etd || "").match(/\d+/g);
        if (m && m.length > 0) {
          const nums = m.map(Number).filter((n) => n > 0 && n <= 30);
          if (nums.length > 0) return formatFallbackDate(Math.max(...nums));
        }
        return formatFallbackDate(fallbackDays);
      };

      const fetchXpressbeesFromServiceability = async (baseUrl: string, calcFallback: any) => {
        try {
          const [resPrepaid, resCod] = await Promise.all([
            fetch(`${baseUrl}/shipping/serviceability`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                pickupPostcode: "784164",
                deliveryPostcode: cleanPin,
                weightKg: Number(totalWeightKg.toFixed(2)),
                cod: 0,
              }),
            }),
            fetch(`${baseUrl}/shipping/serviceability`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                pickupPostcode: "784164",
                deliveryPostcode: cleanPin,
                weightKg: Number(totalWeightKg.toFixed(2)),
                cod: 1,
              }),
            }),
          ]);
          if (!resPrepaid.ok) return null;
          const srv = await resPrepaid.json();
          const srvCod = resCod.ok ? await resCod.json() : null;
          const list: any[] = Array.isArray(srv?.couriers) ? srv.couriers : [];
          const codList: any[] = Array.isArray(srvCod?.couriers) ? srvCod.couriers : [];

          const xbSurface =
            list.find((c) => {
              const n = String(c.name || "").toLowerCase();
              return n.includes("xpressbees") && n.includes("surface");
            }) ||
            list.find((c) => {
              const n = String(c.name || "").toLowerCase();
              return n.includes("xpressbees") && !n.includes("air");
            });
          const xbAir = list.find((c) => {
            const n = String(c.name || "").toLowerCase();
            return n.includes("xpressbees") && n.includes("air");
          });

          const xbSurfaceCod = codList.find((c) =>
            String(c.name || "").toLowerCase().includes("xpressbees") &&
            (String(c.name || "").toLowerCase().includes("surface") || !String(c.name || "").toLowerCase().includes("air")),
          );
          const xbAirCod = codList.find((c) =>
            String(c.name || "").toLowerCase().includes("xpressbees") &&
            String(c.name || "").toLowerCase().includes("air"),
          );

          const stdFallbackRate = Math.ceil(cleanPin.startsWith("78") ? 63 : 107);
          const expFallbackRate = Math.ceil(cleanPin.startsWith("78") ? 119 : 159);

          const stdRate = Math.ceil(Number(xbSurface?.rawRate ?? xbSurface?.rate) || stdFallbackRate);
          const expRate = Math.ceil(Number(xbAir?.rawRate ?? xbAir?.rate) || expFallbackRate);
          const stdCodFee = xbSurfaceCod?.rate && xbSurface?.rate
            ? Math.max(0, Math.ceil(Number(xbSurfaceCod.rate) - Number(xbSurface.rate)))
            : 48;
          const expCodFee = xbAirCod?.rate && xbAir?.rate
            ? Math.max(0, Math.ceil(Number(xbAirCod.rate) - Number(xbAir.rate)))
            : 48;

          const stdDate = resolveExpectedDate(xbSurface?.etd, xbSurface?.days, 5);
          const expDate = resolveExpectedDate(xbAir?.etd, xbAir?.days, 2);
          const isExpress = checkoutShippingMethod === "express";

          return {
            shippingCost: isExpress ? expRate : stdRate,
            codCharges: isExpress ? expCodFee : stdCodFee,
            additionalCharges: Number((isExpress ? xbAir?.additionalCharges : xbSurface?.additionalCharges) ?? 0),
            partnerName: isExpress ? (xbAir?.name || "Xpressbees Air") : (xbSurface?.name || "Xpressbees Surface"),
            distanceKm: Number(calcFallback?.distanceKm) || 0,
            originCity: calcFallback?.originCity || "Narayanpur / Lakhimpur",
            destinationCity: srv?.city || calcFallback?.destinationCity || "Delivery Destination",
            exampleCalculation: "",
            expectedDate: isExpress ? expDate : stdDate,
            estimatedDays: isExpress
              ? (xbAir?.days ? `${xbAir.days} Days` : "2-3 Days")
              : (xbSurface?.days ? `${xbSurface.days} Days` : "4-5 Days"),
            options: {
              standard: {
                name: xbSurface?.name || "Xpressbees Surface",
                rate: stdRate,
                codCharges: stdCodFee,
                freightCharge: Number(xbSurface?.freightCharge ?? stdRate),
                additionalCharges: Number(xbSurface?.additionalCharges ?? 0),
                chargesBreakdown: xbSurface?.chargesBreakdown,
                etd: xbSurface?.days ? `${xbSurface.days} Days` : "4-5 Days",
                expectedDate: stdDate,
                mode: "Surface Ground",
              },
              express: {
                name: xbAir?.name || "Xpressbees Air",
                rate: expRate,
                codCharges: expCodFee,
                freightCharge: Number(xbAir?.freightCharge ?? expRate),
                additionalCharges: Number(xbAir?.additionalCharges ?? 0),
                chargesBreakdown: xbAir?.chargesBreakdown,
                etd: xbAir?.days ? `${xbAir.days} Days` : "2-3 Days",
                expectedDate: expDate,
                mode: "Priority Air Express",
              },
            },
          };
        } catch (_) {
          return null;
        }
      };

      const normalizeShippingPayload = (data: any) => {
        const stdOpt = data.options?.standard;
        const expOpt = data.options?.express;
        const isExpress = checkoutShippingMethod === "express";
        const activeOpt = isExpress ? expOpt : stdOpt;
        const roundedCost = Math.ceil(Number(activeOpt?.rate ?? data.shippingCost) || 0);
        const stdRate = Math.ceil(Number(stdOpt?.rate ?? data.shippingCost) || 79);
        const expRate = Math.ceil(Number(expOpt?.rate) || Math.max(stdRate + 50, 149));
        const stdDate = stdOpt?.expectedDate || resolveExpectedDate(data.partner?.etd, stdOpt?.etd, 5);
        const expDate = expOpt?.expectedDate || resolveExpectedDate(data.partner?.etd, expOpt?.etd, 2);
        return {
          shippingCost: roundedCost,
          codCharges: Math.ceil(Number(activeOpt?.codCharges ?? data.codCharges ?? 48) || 0),
          additionalCharges: Number(activeOpt?.additionalCharges ?? data.additionalCharges ?? 0),
          chargesBreakdown: activeOpt?.chargesBreakdown || data.chargesBreakdown,
          partnerName: activeOpt?.name || data.partner?.name || (isExpress ? "Xpressbees Air" : "Xpressbees Surface"),
          distanceKm: Number(data.distanceKm) || 0,
          originCity: data.originCity || "Narayanpur Studio",
          destinationCity: data.destinationCity || "Delivery Destination",
          exampleCalculation: data.exampleCalculation || "",
          expectedDate: isExpress ? expDate : stdDate,
          estimatedDays: activeOpt?.etd || data.partner?.estimatedDays || (isExpress ? "2-3 Days" : "4-5 Days"),
          options: {
            standard: {
              name: stdOpt?.name || "Xpressbees Surface",
              rate: stdRate,
              codCharges: Math.ceil(Number(stdOpt?.codCharges ?? data.codCharges ?? 48) || 0),
              freightCharge: Number(stdOpt?.freightCharge ?? stdRate),
              additionalCharges: Number(stdOpt?.additionalCharges ?? 0),
              chargesBreakdown: stdOpt?.chargesBreakdown,
              etd: stdOpt?.etd || "4-5 Days",
              expectedDate: stdDate,
              mode: stdOpt?.mode || "Surface Ground",
            },
            express: {
              name: expOpt?.name || "Xpressbees Air",
              rate: expRate,
              codCharges: Math.ceil(Number(expOpt?.codCharges ?? data.codCharges ?? 48) || 0),
              freightCharge: Number(expOpt?.freightCharge ?? expRate),
              additionalCharges: Number(expOpt?.additionalCharges ?? 0),
              chargesBreakdown: expOpt?.chargesBreakdown,
              etd: expOpt?.etd || "2-3 Days",
              expectedDate: expDate,
              mode: expOpt?.mode || "Priority Air Express",
            },
          },
        };
      };

      const isXpressbeesPayload = (payload: any) =>
        String(payload?.options?.standard?.name || "").toLowerCase().includes("xpressbees") &&
        String(payload?.options?.express?.name || "").toLowerCase().includes("xpressbees");

      const tryFetch = async () => {
        const qs = `pickupPostcode=784164&deliveryPostcode=${cleanPin}&subtotal=${total}&shippingMethod=${checkoutShippingMethod}&weightKg=${totalWeightKg.toFixed(2)}&cod=0`;
        for (const base of [API_BASE, CLOUD_API_BASE]) {
          try {
            const res = await fetch(`${base}/shipping/calculate?${qs}`);
            if (res.ok) {
              const data = await res.json();
              if (isCurrent && data?.success) {
                const normalized = normalizeShippingPayload(data);
                if (isXpressbeesPayload(normalized)) {
                  setShippingInfo(normalized);
                  return;
                }
                // Backend returned non-Xpressbees (e.g., pending deploy): resolve directly via Shiprocket serviceability
                const xbOnly = await fetchXpressbeesFromServiceability(base, data);
                if (isCurrent && xbOnly) {
                  setShippingInfo(xbOnly);
                  return;
                }
              }
            }
          } catch (_) {}
        }

        if (isCurrent) {
          const surfaceFallback = Math.ceil(cleanPin.startsWith("78") ? 63 : 107);
          const airFallback = Math.ceil(cleanPin.startsWith("78") ? 119 : 159);
          const isExpress = checkoutShippingMethod === "express";
          const activeRate = isExpress ? airFallback : surfaceFallback;
          const activePartner = isExpress ? "Xpressbees Air" : "Xpressbees Surface";
          const activeDate = formatFallbackDate(isExpress ? 2 : 5);
          setShippingInfo({
            shippingCost: activeRate,
            codCharges: 48,
            additionalCharges: 0,
            partnerName: activePartner,
            distanceKm: cleanPin.startsWith("78") ? 45 : 1200,
            originCity: "Narayanpur Studio",
            destinationCity: "Delivery Address",
            expectedDate: activeDate,
            estimatedDays: isExpress ? "2-3 Days" : "4-5 Days",
            exampleCalculation: `₹${total} (Product price) + ₹${activeRate} (Shipping charge via ${activePartner}) = ₹${total + activeRate} (Total amount)`,
            options: {
              standard: {
                name: "Xpressbees Surface",
                rate: surfaceFallback,
                codCharges: 48,
                etd: "4-5 Days",
                expectedDate: formatFallbackDate(5),
                mode: "Surface Ground",
              },
              express: {
                name: "Xpressbees Air",
                rate: airFallback,
                codCharges: 48,
                etd: "2-3 Days",
                expectedDate: formatFallbackDate(2),
                mode: "Priority Air Express",
              },
            },
          });
        }
      };

      tryFetch().finally(() => {
        if (isCurrent) setCalculatingShipping(false);
      });

      return () => {
        isCurrent = false;
      };
    }
  }, [checkoutPin, total, page, checkoutShippingMethod, cart]);

  // Dynamically derive categories exclusively from active admin-uploaded products
  const categories = Array.from(new Set(products.map((p) => p.category))).map((catName) => {
    const sampleProduct = products.find((p) => p.category === catName);
    return {
      name: catName,
      image: String(sampleProduct?.image || sampleProduct?.id || ""),
      note: CATEGORY_METADATA[catName]?.note || "Handmade with care and attention to detail.",
      count: products.filter((p) => p.category === catName).length,
    };
  });

  // Persist shopping bag/cart to localStorage whenever it changes
  useEffect(() => {
    try {
      localStorage.setItem("bgc_cart_inr_v1", JSON.stringify(cart));
    } catch (e) {
      console.warn("Failed to persist cart to localStorage:", e);
    }
  }, [cart]);

  // Persist wishlist to localStorage whenever it changes
  useEffect(() => {
    try {
      localStorage.setItem("bgc_wishlist_inr_v1", JSON.stringify(wishlist));
    } catch (e) {
      console.warn("Failed to persist wishlist to localStorage:", e);
    }
  }, [wishlist]);

  // Synchronize cart and wishlist across browser tabs and windows
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === "bgc_cart_inr_v1" && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) {
            setCart(
              parsed.filter(
                (item: any) =>
                  item &&
                  item.product &&
                  item.product.id != null &&
                  typeof item.quantity === "number" &&
                  item.quantity > 0
              )
            );
          }
        } catch (_) {}
      }
      if (e.key === "bgc_wishlist_inr_v1" && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) {
            setWishlist(parsed);
          }
        } catch (_) {}
      }
    };

    window.addEventListener("storage", handleStorageChange);
    return () => window.removeEventListener("storage", handleStorageChange);
  }, []);

  // Keep cart items refreshed with live product details (prices, stock, images)
  useEffect(() => {
    if (products.length > 0) {
      setCart((prevCart) => {
        if (!prevCart.length) return prevCart;
        let changed = false;
        const updated = prevCart.map((item) => {
          const liveProduct = products.find((p) => String(p.id) === String(item.product.id));
          if (
            liveProduct &&
            (liveProduct.price !== item.product.price ||
              liveProduct.name !== item.product.name ||
              liveProduct.image !== item.product.image ||
              liveProduct.inStock !== item.product.inStock)
          ) {
            changed = true;
            return {
              ...item,
              product: {
                ...item.product,
                price: liveProduct.price,
                name: liveProduct.name,
                image: liveProduct.image,
                inStock: liveProduct.inStock,
              },
            };
          }
          return item;
        });
        return changed ? updated : prevCart;
      });
    }
  }, [products]);

  // Keep activeProduct in sync whenever products are updated or synced
  useEffect(() => {
    if (pendingProductCode) return;
    if (products.length > 0) {
      setActiveProduct((prev) => {
        if (!prev) return products[0];
        const found = products.find((p) => p.id === prev.id);
        return found || products[0];
      });
    }
  }, [products, pendingProductCode]);

  // Resolve direct deep-linked product URL (/product/:code) using product code (SKU) or ID
  useEffect(() => {
    if (!pendingProductCode) return;
    let active = true;

    const matched = findProductByCode(products, pendingProductCode);
    if (matched) {
      setActiveProduct(matched);
      setSelectedImage(matched.image);
      setQuantity(1);
      setColor(matched.colors && matched.colors.length > 0 ? matched.colors[0].name : "Natural ivory");
      setPendingProductCode(null);
      if (typeof window !== "undefined") {
        const canonical = getProductUrl(matched);
        if (window.location.pathname !== canonical) {
          window.history.replaceState(null, "", canonical);
        }
      }
      return;
    }

    if (!loading) {
      api
        .getProductById(pendingProductCode)
        .then((res: any) => {
          if (!active) return;
          const doc = res?.data || res;
          if (doc && (doc.id || doc._id)) {
            const mappedOne = mapApiProduct(doc);
            setActiveProduct(mappedOne);
            setSelectedImage(mappedOne.image);
            setQuantity(1);
            setColor(mappedOne.colors && mappedOne.colors.length > 0 ? mappedOne.colors[0].name : "Natural ivory");
            setPendingProductCode(null);
            if (typeof window !== "undefined") {
              const canonical = getProductUrl(mappedOne);
              if (window.location.pathname !== canonical) {
                window.history.replaceState(null, "", canonical);
              }
            }
          } else {
            setPendingProductCode(null);
            setToast(`Product code "${pendingProductCode}" was not found`);
            setPage("shop");
            setCategory("All pieces");
            setPanel(null);
            window.history.replaceState(null, "", "/shop");
          }
        })
        .catch(() => {
          if (!active) return;
          setPendingProductCode(null);
          setToast(`Product code "${pendingProductCode}" was not found`);
          setPage("shop");
          setCategory("All pieces");
          setPanel(null);
          window.history.replaceState(null, "", "/shop");
        });
    }

    return () => {
      active = false;
    };
  }, [pendingProductCode, products, loading]);

  // Resolve direct category URL (/shop/:categorySlug)
  useEffect(() => {
    if (!pendingCategorySlug) return;
    const slugLower = pendingCategorySlug.toLowerCase();
    const fromProduct = products.find(
      (p) =>
        (p.categorySlug && p.categorySlug.toLowerCase() === slugLower) ||
        slugifyCategory(p.category) === slugLower,
    );
    if (fromProduct) {
      setCategory(fromProduct.category);
      setPendingCategorySlug(null);
      return;
    }
    const metaMatch = Object.keys(CATEGORY_METADATA).find(
      (name) => slugifyCategory(name) === slugLower,
    );
    if (metaMatch) {
      setCategory(metaMatch);
      setPendingCategorySlug(null);
    } else if (!loading) {
      setPendingCategorySlug(null);
    }
  }, [pendingCategorySlug, products, loading]);

  // Browser Back / Forward navigation sync
  useEffect(() => {
    const handlePopState = () => {
      const parsed = parseAppRoute(window.location.pathname, window.location.search, window.location.hash);
      const isNextAdmin = Boolean(parsed.isAdmin);
      setShowAdminPanel(isNextAdmin);
      try {
        if (isNextAdmin) {
          sessionStorage.setItem("bgc_admin_open", "1");
        } else {
          sessionStorage.removeItem("bgc_admin_open");
        }
      } catch {}
      setPanel(null);
      setPage(parsed.page);
      if (parsed.category) setCategory(parsed.category);
      setPendingCategorySlug(parsed.categorySlug || null);
      if (parsed.query !== undefined) setQuery(parsed.query);
      if (parsed.policy) setPolicy(parsed.policy);
      if (parsed.page === "tracking") {
        if (parsed.orderId) {
          setTrackOrderNumber(stripOrderPrefix(parsed.orderId));
        } else {
          setTrackOrderNumber("");
          setTrackEmail("");
          setTrackedOrder(null);
          setUserMatchedOrders([]);
          setTrackError("");
          setTracking(false);
        }
      }
      if (parsed.productCode) {
        const match = findProductByCode(products, parsed.productCode);
        if (match) {
          setActiveProduct(match);
          setSelectedImage(match.image);
          setPendingProductCode(null);
        } else {
          setPendingProductCode(parsed.productCode);
        }
      } else {
        setPendingProductCode(null);
      }
      window.scrollTo({ top: 0, behavior: "instant" });
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [products]);

  // Dynamic browser tab title per page & product
  useEffect(() => {
    const base = "BabyyGurll — The Crochet Atelier";
    if (showAdminPanel) {
      document.title = `Studio Admin — ${base}`;
    } else if (page === "product" && activeProduct) {
      const code = getProductCode(activeProduct);
      document.title = `${activeProduct.name}${code ? ` (${code})` : ""} — BabyyGurll`;
    } else if (page === "shop") {
      document.title = `${category} — BabyyGurll`;
    } else if (page === "bouquet") {
      document.title = "Bouquet Studio — BabyyGurll";
    } else if (page === "commission") {
      document.title = "Custom Commissions — BabyyGurll";
    } else if (page === "tracking") {
      document.title = "Track Your Order — BabyyGurll";
    } else if (page === "cart") {
      document.title = "Shopping Bag — BabyyGurll";
    } else if (page === "checkout") {
      document.title = "Checkout — BabyyGurll";
    } else if (page === "wishlist") {
      document.title = "Wishlist — BabyyGurll";
    } else if (page === "account") {
      document.title = "My Account — BabyyGurll";
    } else if (page === "policies") {
      document.title = `${policy} — BabyyGurll`;
    } else if (page === "about") {
      document.title = "Our Story — BabyyGurll";
    } else if (page === "contact") {
      document.title = "Contact Us — BabyyGurll";
    } else {
      document.title = base;
    }
  }, [page, activeProduct, category, policy, showAdminPanel]);

  // Continuous anytime live synchronization with admin uploaded catalog
  useEffect(() => {
    let isMounted = true;

    const fetchCatalog = async () => {
      const endpoints = [
        `${API_BASE}/products`,
        `${CLOUD_API_BASE}/products`,
      ];

      for (const endpoint of endpoints) {
        try {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 8500);
          const res = await fetch(endpoint, {
            signal: controller.signal,
            headers: { Accept: "application/json" },
          });
          clearTimeout(timeoutId);
          if (!res.ok) continue;

          const json = await res.json();
          const rawList = Array.isArray(json)
            ? json
            : Array.isArray(json?.data)
              ? json.data
              : null;

          if (isMounted && rawList && rawList.length > 0) {
            const mapped: Product[] = rawList.map(mapApiProduct);

            setProducts(mapped);
            setLoading(false);
            try {
              localStorage.setItem("bgc_cached_catalog", JSON.stringify(mapped));
            } catch (e) {}
            break; // Successfully fetched from primary or fallback
          }
        } catch (err) {
          // Fall through to next endpoint
        }
      }
      if (isMounted) {
        setLoading(false);
      }
    };

    // Immediate initial sync
    fetchCatalog();

    // 1. Anytime background sync: Poll every 20 seconds
    const intervalId = setInterval(fetchCatalog, 20000);

    // 2. Tab focus & visibility change: Sync immediately when admin/user switches to page
    const handleFocus = () => {
      fetchCatalog();
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        fetchCatalog();
      }
    };

    // 3. Network reconnect: Sync immediately when reconnected
    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("online", handleFocus);

    // 4. Multi-tab storage sync: Sync if changed in another window/tab
    const handleStorage = (e: StorageEvent) => {
      if (e.key === "bgc_cached_catalog" && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed) && parsed.length > 0 && isMounted) {
            setProducts(parsed);
            setLoading(false);
          }
        } catch {}
      }
    };
    window.addEventListener("storage", handleStorage);

    return () => {
      isMounted = false;
      clearInterval(intervalId);
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("online", handleFocus);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const img = (name: string | number | undefined) => {
    if (!name) return "/images/craft-editorial.png";
    const str = String(name);
    if (
      str.startsWith("data:") ||
      str.startsWith("http://") ||
      str.startsWith("https://") ||
      str.startsWith("/")
    ) {
      return str;
    }
    const found = products.find((p) => p.id === name || p.image === str);
    if (found && found.image) return found.image;
    return `/images/${str}.jpg`;
  };

  const skeletonProductGrid = (count = 4) => (
    <div
      className="product-grid"
      role="status"
      aria-label="Loading handcrafted pieces"
      aria-busy="true"
    >
      {Array.from({ length: count }).map((_, i) => (
        <SkeletonProductCard key={`skel-prod-${i}`} />
      ))}
    </div>
  );

  const skeletonCollectionGrid = (count = 4) => (
    <div
      className="collection-grid"
      role="status"
      aria-label="Loading collections"
      aria-busy="true"
    >
      {Array.from({ length: count }).map((_, i) => (
        <SkeletonCollectionCard key={`skel-col-${i}`} />
      ))}
    </div>
  );

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3400);
    return () => window.clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    document.body.style.overflow = panel ? "hidden" : "";
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPanel(null);
    };
    document.addEventListener("keydown", escape);
    return () => {
      document.body.style.overflow = "";
      document.removeEventListener("keydown", escape);
    };
  }, [panel]);

  // Sync fresh savedAddresses from backend when viewing Account or Checkout
  useEffect(() => {
    if (!user?.email || (page !== "account" && page !== "checkout")) return;
    let active = true;
    api
      .getMe(user.email)
      .then((res: any) => {
        if (!active) return;
        const fresh = res?.user || res?.data;
        if (!fresh) return;
        const normalized = normalizeSavedAddresses(fresh.savedAddresses);
        setUser((prev) => {
          if (!prev) return prev;
          const updated: UserProfile = {
            ...prev,
            name: fresh.name || prev.name,
            phone: fresh.phone || prev.phone,
            memberTier: fresh.memberTier || prev.memberTier,
            memberSince: fresh.memberSince || prev.memberSince,
            savedAddresses: normalized,
            isAdmin: prev.isAdmin,
          };
          try {
            localStorage.setItem("bgc_auth_user_v2", JSON.stringify(updated));
          } catch {}
          return updated;
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user?.email, page]);

  // Reset checkout address selection mode when entering checkout page
  useEffect(() => {
    if (page === "checkout") {
      const savedList = normalizeSavedAddresses(user?.savedAddresses);
      setCheckoutAddressMode(savedList.length > 0 ? "saved" : "new");
      setSaveNewCheckoutAddress(savedList.length === 0);
      if (savedList.length > 0) {
        const defaultIdx = savedList.findIndex((a) => a.isDefault);
        const pickedIdx = defaultIdx >= 0 ? defaultIdx : 0;
        const picked = savedList[pickedIdx];
        setSelectedSavedAddressKey(picked._id || String(pickedIdx));
      } else {
        setSelectedSavedAddressKey("");
      }
    }
  }, [page]);

  // Prefill checkout fields from authenticated user profile and selected saved address
  useEffect(() => {
    if (!user) return;
    if (user.email) setCheckoutEmail(user.email);
    if (user.name) {
      const parts = user.name.trim().split(" ");
      setCheckoutFirstName(parts[0] || "");
      setCheckoutLastName(parts.slice(1).join(" ") || "");
    }
    const savedList = normalizeSavedAddresses(user.savedAddresses);
    if (savedList.length > 0 && checkoutAddressMode === "saved") {
      const matchedIdx = savedList.findIndex(
        (a, idx) => (a._id || String(idx)) === selectedSavedAddressKey,
      );
      const defaultIdx = savedList.findIndex((a) => a.isDefault);
      const targetIdx = matchedIdx >= 0 ? matchedIdx : defaultIdx >= 0 ? defaultIdx : 0;
      const chosen = savedList[targetIdx];
      const chosenKey = chosen._id || String(targetIdx);
      if (selectedSavedAddressKey !== chosenKey) {
        setSelectedSavedAddressKey(chosenKey);
      }
      setCheckoutStreet(chosen.street || "");
      setCheckoutCity(chosen.city || "North Lakhimpur");
      setCheckoutPin(chosen.zip || "787001");
      setCheckoutState(chosen.state || "Assam");
      setCheckoutPhone(chosen.phone || user.phone || "");
    } else if (savedList.length === 0 && user.phone && !checkoutPhone) {
      setCheckoutPhone(user.phone);
    }
  }, [user, checkoutAddressMode, selectedSavedAddressKey]);

  // Route guard: checkout requires customer authentication
  useEffect(() => {
    if (page === "checkout" && (!user || !user.email)) {
      setAuthRedirect("cart");
      setAuthNotice("Please sign in or create an account to proceed with your checkout.");
      setToast("Please sign in to proceed with checkout.");
      navigate("cart", { replace: true });
      setPanel("account");
    }
  }, [page, user]);

  // Fetch real user orders when viewing account orders or overview
  useEffect(() => {
    if (user?.email && (accountTab === "My orders" || accountTab === "Overview")) {
      let isMounted = true;
      setLoadingOrders(true);
      api
        .getOrders(user.email)
        .then((res: any) => {
          if (isMounted) {
            const list = Array.isArray(res) ? res : res.data || [];
            setUserOrders(list);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (isMounted) setLoadingOrders(false);
        });
      return () => {
        isMounted = false;
      };
    }
  }, [user, accountTab]);

  // Fetch customer updates & order notifications when viewing Account (with 30s live poll)
  const refreshCustomerNotifications = async (emailStr?: string) => {
    const clean = (emailStr || user?.email || "").trim().toLowerCase();
    if (!clean) return;
    try {
      setLoadingNotifications(true);
      const res: any = await api.getNotifications({ userEmail: clean, limit: 40 });
      const list = Array.isArray(res?.data) ? res.data : [];
      setUserNotifications(list);
      setUnreadNotifCount(Number(res?.unreadCount ?? list.filter((n: any) => !n.isRead).length));
    } catch (_) {
    } finally {
      setLoadingNotifications(false);
    }
  };

  useEffect(() => {
    if (!user?.email) {
      setUserNotifications([]);
      setUnreadNotifCount(0);
      return;
    }
    if (page !== "account") return;
    refreshCustomerNotifications(user.email);
    const interval = setInterval(() => {
      refreshCustomerNotifications(user.email);
    }, 30000);
    return () => clearInterval(interval);
  }, [user?.email, page, accountTab]);

  // Countdown timers for OTP resend buttons and checkout email change invalidation
  useEffect(() => {
    if (authOtpCooldown <= 0) return;
    const t = setTimeout(() => setAuthOtpCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [authOtpCooldown]);

  useEffect(() => {
    if (checkoutOtpCooldown <= 0) return;
    const t = setTimeout(() => setCheckoutOtpCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [checkoutOtpCooldown]);

  useEffect(() => {
    if (trackOtpCooldown <= 0) return;
    const t = setTimeout(() => setTrackOtpCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [trackOtpCooldown]);

  useEffect(() => {
    const cleanTarget = (checkoutEmail || user?.email || "").trim().toLowerCase();
    if (checkoutOtpVerifiedEmail && cleanTarget !== checkoutOtpVerifiedEmail) {
      setCheckoutOtpVerified(false);
      setCheckoutOtpToken("");
      setCheckoutOtpVerifiedEmail("");
      setCheckoutOtpSent(false);
      setCheckoutOtpInput("");
      setCheckoutEmailFailed(null);
      setCheckoutOtpError("");
    }
  }, [checkoutEmail, user?.email, checkoutOtpVerifiedEmail]);

  // Pre-fill order number when opening a deep link such as /track/BGC-ORD-... (requires email OTP to view)
  useEffect(() => {
    const deepOrderId = initialRoute.orderId;
    if (!deepOrderId || page !== "tracking" || trackedOrder) return;
    setTrackOrderNumber(stripOrderPrefix(deepOrderId));
  }, []);

  const navigate = (
    next: string,
    opts?: {
      replace?: boolean;
      skipHistory?: boolean;
      path?: string;
      policyTitle?: string;
      orderId?: string;
      preserveTracking?: boolean;
    },
  ) => {
    setPage(next);
    setPanel(null);
    if (opts?.policyTitle) {
      setPolicy(opts.policyTitle);
    }
    if (next === "tracking" && !opts?.preserveTracking && !opts?.orderId) {
      setTrackOrderNumber("");
      setTrackEmail("");
      setTrackedOrder(null);
      setUserMatchedOrders([]);
      setTrackError("");
      setTracking(false);
      setTrackOtpSent(false);
      setTrackOtpInput("");
      setTrackEmailFailed(null);
      setTrackOtpCooldown(0);
      setTrackVerifiedEmail("");
    }
    if (typeof window !== "undefined" && !opts?.skipHistory) {
      let targetPath = opts?.path;
      if (!targetPath) {
        if (next === "home") targetPath = "/";
        else if (next === "shop") targetPath = "/shop";
        else if (next === "product" && activeProduct) targetPath = getProductUrl(activeProduct);
        else if (next === "bouquet") targetPath = "/bouquet-studio";
        else if (next === "commission") targetPath = "/commissions";
        else if (next === "about") targetPath = "/about";
        else if (next === "cart") targetPath = "/cart";
        else if (next === "wishlist") targetPath = "/wishlist";
        else if (next === "checkout") targetPath = "/checkout";
        else if (next === "account") targetPath = "/account";
        else if (next === "contact") targetPath = "/contact";
        else if (next === "tracking") {
          const oid = opts?.orderId || (opts?.preserveTracking ? formatFullOrderId(trackOrderNumber) : "");
          targetPath = oid ? `/track/${encodeURIComponent(oid)}` : "/track";
        } else if (next === "policies") {
          const pol = opts?.policyTitle || policy;
          targetPath = `/policies/${POLICY_TO_SLUG[pol] || "shipping"}`;
        } else {
          targetPath = "/";
        }
      }
      const currentFull = window.location.pathname + window.location.search;
      if (currentFull !== targetPath) {
        if (opts?.replace) {
          window.history.replaceState(null, "", targetPath);
        } else {
          window.history.pushState(null, "", targetPath);
        }
      }
    }
    window.scrollTo({ top: 0, behavior: "instant" });
  };

  const doesOrderMatchEmail = (order: any, email: string) => {
    if (!order || !email) return false;
    const target = email.trim().toLowerCase();
    const ordUserEmail = String(order.userEmail || "").trim().toLowerCase();
    const ordShipEmail = String(order.shippingAddress?.email || "").trim().toLowerCase();
    return ordUserEmail === target || ordShipEmail === target;
  };

  const handleTrackSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTrackError("");
    setUserMatchedOrders([]);
    const rawOrderNo = trackOrderNumber.trim();
    const cleanOrderNo = formatFullOrderId(rawOrderNo);
    const cleanEmail = trackEmail.trim().toLowerCase();

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setTrackError("Please enter the email address used for your order to receive an OTP verification code.");
      return;
    }

    setTrackingLoading(true);
    if (!trackOtpSent) {
      setTracking(false);
      setTrackedOrder(null);
    }

    try {
      // Step 1: Verify order exists for email (and optional orderId) & send tracking OTP
      if (!trackOtpSent) {
        setTrackEmailFailed(null);
        const otpRes = await api.sendOtp({
          email: cleanEmail,
          purpose: "tracking",
          orderId: cleanOrderNo,
        });
        setTrackOtpSent(true);
        setTrackOtpInput("");
        setTrackOtpCooldown(30);
        setToast(otpRes.message || `Verification OTP sent to ${cleanEmail}`);
        return;
      }

      // Step 2: Verify 6-digit OTP and unlock live order tracking
      const cleanOtp = trackOtpInput.trim();
      if (!cleanOtp || cleanOtp.length < 4) {
        setTrackError("Please enter the 6-digit verification code sent to your email.");
        return;
      }

      const verifiedRes = await api.trackOrderWithOtp({
        email: cleanEmail,
        orderId: cleanOrderNo,
        otp: cleanOtp,
      });

      const found = verifiedRes?.data || verifiedRes;
      if (!found || !(found.orderId || found._id) || !doesOrderMatchEmail(found, cleanEmail)) {
        setTrackedOrder(null);
        setUserMatchedOrders([]);
        setTracking(false);
        setTrackVerifiedEmail("");
        setTrackError(
          cleanOrderNo
            ? `No orders found matching Order #${cleanOrderNo} and ${cleanEmail}.`
            : `No orders found matching ${cleanEmail}.`,
        );
        return;
      }

      setTrackedOrder(found);
      setTrackVerifiedEmail(cleanEmail);
      setUserMatchedOrders(
        Array.isArray(verifiedRes?.otherOrders)
          ? verifiedRes.otherOrders.filter((o: any) => doesOrderMatchEmail(o, cleanEmail))
          : [],
      );
      setTrackError("");
      setTracking(true);
      setTrackOtpSent(false);
      setTrackOtpInput("");
      setTrackEmailFailed(null);
      if (typeof window !== "undefined" && found.orderId) {
        window.history.replaceState(null, "", `/track/${encodeURIComponent(found.orderId)}`);
      }
    } catch (err: any) {
      if (err?.emailFailed) {
        setTrackEmailFailed({
          message: err.message || "Unable to send verification email. Please contact the seller.",
          sellerEmail: err.sellerEmail,
        });
        setTrackError("");
      } else {
        setTrackEmailFailed(null);
        setTrackError(err.message || "Could not verify tracking details. Please try again.");
      }
      if (!trackOtpSent) {
        setTrackedOrder(null);
        setTracking(false);
      }
    } finally {
      setTrackingLoading(false);
    }
  };

  const handleProceedToCheckout = () => {
    if (!user || !user.email) {
      setAuthRedirect("cart");
      setAuthNotice("Please sign in or create an account to proceed with your checkout.");
      setToast("Please sign in to proceed to checkout.");
      setPanel("account");
      return;
    }
    setCheckoutDone(false);
    navigate("checkout");
  };

  const completeCustomerLoginSuccess = (
    loggedInUser: UserProfile,
    defaultToastMsg: string,
    isAdminAccount = false
  ) => {
    if (isAdminAccount) {
      loggedInUser.isAdmin = true;
      saveAdminSession(undefined, loggedInUser);
    } else {
      loggedInUser.isAdmin = false;
      clearAdminSession();
    }

    if (Array.isArray(loggedInUser.savedAddresses)) {
      loggedInUser.savedAddresses = normalizeSavedAddresses(loggedInUser.savedAddresses);
    }

    setAuthStep("credentials");
    setPendingAuthData(null);
    setAuthOtpInput("");
    setAuthEmailFailed(null);
    setAuthError("");
    setUser(loggedInUser);
    setCustomer(loggedInUser.name || loggedInUser.email);
    localStorage.setItem("bgc_auth_user_v2", JSON.stringify(loggedInUser));

    if (authRedirect === "cart") {
      setAuthRedirect(null);
      setAuthNotice("");
      setPage("cart");
      setPanel("bag");
      setToast(`Welcome back, ${loggedInUser.name || "friend"}! Proceeding to your shopping bag.`);
    } else {
      setPanel(null);
      setPage("account");
      setToast(defaultToastMsg);
    }
  };

  const openOrderInvoice = async (ord: any) => {
    const orderId = String(ord?.orderId || "").trim();
    if (!orderId) return;
    const popup = window.open("", "_blank");
    if (!popup) {
      setToast("Please allow popups to open the printable invoice.");
      return;
    }
    popup.document.write(
      "<p style='font-family:sans-serif;padding:24px;color:#555;'>Generating BabyyGurll invoice…</p>"
    );
    try {
      const html = await api.fetchOrderInvoiceHtml(orderId);
      popup.document.open();
      popup.document.write(html);
      popup.document.close();
    } catch {
      const esc = (v: any) =>
        String(v ?? "")
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;");
      const items = Array.isArray(ord?.items) ? ord.items : [];
      const rows = items
        .map(
          (it: any, idx: number) =>
            `<tr><td style="padding:8px;border-bottom:1px solid #eee;">${idx + 1}</td><td style="padding:8px;border-bottom:1px solid #eee;"><strong>${esc(it.name)}</strong>${it.color ? ` · ${esc(it.color)}` : ""}</td><td style="padding:8px;border-bottom:1px solid #eee;text-align:center;">${Number(it.quantity || 1)}</td><td style="padding:8px;border-bottom:1px solid #eee;text-align:right;">₹${Math.round(Number(it.price || 0) * Number(it.quantity || 1)).toLocaleString("en-IN")}</td></tr>`
        )
        .join("");
      const totalAmt = Math.round(Number(ord?.total || ord?.totals?.total || ord?.totalAmount || 0)).toLocaleString("en-IN");
      popup.document.open();
      popup.document.write(`<!doctype html><html><head><title>Invoice #${esc(orderId)}</title><style>body{font-family:sans-serif;padding:28px;color:#202020;max-width:720px;margin:0 auto;}table{width:100%;border-collapse:collapse;margin:18px 0;}th{text-align:left;border-bottom:2px solid #202020;padding:8px;font-size:12px;}@media print{.no-print{display:none;}}</style></head><body><div class="no-print" style="text-align:right;margin-bottom:12px;"><button onclick="window.print()" style="padding:8px 14px;background:#202020;color:#fff;border:none;border-radius:6px;cursor:pointer;">Print / Save PDF</button></div><h2 style="font-family:Georgia,serif;margin:0;">BabyyGurll — Order Invoice</h2><p style="color:#666;font-size:13px;">Order #${esc(orderId)} · ${esc(ord?.customerEmail || "")}</p><table><thead><tr><th>#</th><th>Item</th><th style="text-align:center;">Qty</th><th style="text-align:right;">Amount</th></tr></thead><tbody>${rows}</tbody></table><h3 style="text-align:right;">Total Paid: ₹${totalAmt}</h3></body></html>`);
      popup.document.close();
    }
  };

  const handleGoogleCustomerAuth = async () => {
    setAuthError("");
    setAuthEmailFailed(null);
    setGoogleAuthLoading(true);
    let firebaseAuthMod: typeof import("./services/firebaseAuth") | null = null;
    try {
      firebaseAuthMod = await import("./services/firebaseAuth");
      const gAuth = await firebaseAuthMod.signInWithGooglePopup();
      const res = await api.googleSignIn(gAuth.idToken);
      const loggedInUser: UserProfile = res.user || res.data || {
        email: gAuth.email,
        name: gAuth.name || gAuth.email.split("@")[0],
      };
      const isAdminAccount = Boolean(
        res.isAdmin === true || res.user?.memberTier === "Master Artisan & Admin"
      );
      completeCustomerLoginSuccess(
        loggedInUser,
        res.isNewUser
          ? `Welcome to BabyyGurll, ${loggedInUser.name || "lovely"}!`
          : `Signed in with Google as ${loggedInUser.name || loggedInUser.email}`,
        isAdminAccount
      );
    } catch (err: any) {
      try {
        if (!firebaseAuthMod) firebaseAuthMod = await import("./services/firebaseAuth");
        await firebaseAuthMod.signOutFirebaseSession();
        setAuthError(firebaseAuthMod.formatGoogleAuthError(err));
      } catch {
        setAuthError(err?.message || "Google sign-in could not be completed.");
      }
    } finally {
      setGoogleAuthLoading(false);
    }
  };

  const handleAuthSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAuthError("");
    setAuthLoading(true);

    const form = event.currentTarget;
    const data = new FormData(form);

    try {
      // Step 1: Validate inputs & email OTP dispatch
      if (authStep === "credentials") {
        const email = String(data.get("email") || "").trim().toLowerCase();
        const password = String(data.get("password") || "");
        const name = String(data.get("name") || "").trim();
        const phone = String(data.get("phone") || "").trim();

        const purpose = loginMode === "register" ? "register" : loginMode === "forgot" ? "reset" : "login";
        setAuthEmailFailed(null);
        const otpRes = await api.sendOtp({
          email,
          purpose,
          name,
          password: loginMode === "login" && !authUseOtpOnly ? password : "",
        });

        setPendingAuthData({
          name,
          phone,
          email: otpRes.email || email,
          password,
          otpOnly: loginMode === "login" && authUseOtpOnly,
        });
        setAuthStep("otp");
        setAuthOtpInput("");
        setAuthOtpCooldown(30);
        setToast(otpRes.message || `Verification OTP sent to ${email}`);
        return;
      }

      // Step 2: Verify 6-digit OTP & complete registration, login, or password reset
      const target = pendingAuthData;
      if (!target || !target.email) {
        setAuthStep("credentials");
        return;
      }
      const cleanOtp = authOtpInput.trim();
      if (!cleanOtp || cleanOtp.length < 4) {
        setAuthError("Please enter the 6-digit verification code sent to your email.");
        return;
      }

      if (loginMode === "forgot") {
        const newPassword = String(data.get("newPassword") || "");
        if (newPassword.length < 6) {
          setAuthError("New password must be at least 6 characters.");
          return;
        }
        await api.resetPassword({
          email: target.email,
          otp: cleanOtp,
          newPassword,
        });
        setAuthStep("credentials");
        setPendingAuthData(null);
        setAuthOtpInput("");
        setAuthEmailFailed(null);
        setLoginMode("login");
        setToast("Password updated! Please sign in with your new password.");
        return;
      }

      const purpose = loginMode === "register" ? "register" : "login";
      const verifyRes = await api.verifyOtp({
        email: target.email,
        otp: cleanOtp,
        purpose,
      });

      let loggedInUser: UserProfile;
      let toastMessage = "";
      let isAdminAccount = false;
      if (loginMode === "register") {
        const res = await api.register({
          name: target.name || "Customer",
          email: target.email,
          password: target.password,
          phone: target.phone,
          requireOtp: true,
          verificationToken: verifyRes.verificationToken,
        });
        loggedInUser = res.user || res.data || { name: target.name, email: target.email, phone: target.phone };
        toastMessage = "Email verified & account created! Welcome to BabyyGurll.";
      } else {
        const res = await api.login(target.email, target.password, {
          requireOtp: true,
          otpOnly: target.otpOnly,
          verificationToken: verifyRes.verificationToken,
        });
        loggedInUser = res.user || res.data || { email: target.email, name: target.email.split("@")[0] };
        isAdminAccount = Boolean(
          res.isAdmin === true || res.user?.memberTier === "Master Artisan & Admin"
        );
        toastMessage = `Welcome back, ${loggedInUser.name || "lovely"}!`;
      }

      completeCustomerLoginSuccess(loggedInUser, toastMessage, isAdminAccount);
    } catch (err: any) {
      if (err?.emailFailed) {
        setAuthEmailFailed({
          message: err.message || "Unable to send email. Please contact the seller.",
          sellerEmail: err.sellerEmail,
        });
        setAuthError("");
      } else {
        setAuthEmailFailed(null);
        setAuthError(err.message || "Authentication failed. Please check your details and try again.");
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const getCheckoutShippingSummary = () => {
    const isExpressShipping = checkoutShippingMethod === "express";
    const activeOpt = shippingInfo?.options
      ? isExpressShipping
        ? shippingInfo.options.express
        : shippingInfo.options.standard
      : null;
    const partnerName =
      activeOpt?.name ||
      shippingInfo?.partnerName ||
      (isExpressShipping ? "Xpressbees Air" : "Xpressbees Surface");
    const expectedDate =
      activeOpt?.expectedDate ||
      shippingInfo?.expectedDate ||
      new Date(Date.now() + (isExpressShipping ? 2 : 5) * 24 * 60 * 60 * 1000).toLocaleDateString("en-IN", {
        timeZone: "Asia/Kolkata",
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      });
    const baseShippingRate = Math.ceil(
      Number(activeOpt?.rate ?? shippingInfo?.shippingCost ?? (isExpressShipping ? 149 : 79)) || 0,
    );
    const hasFreeShippingCoupon = Boolean(appliedCoupon?.freeShipping);
    const effectiveShipping =
      !total || hasFreeShippingCoupon || (!isExpressShipping && total >= 2500) ? 0 : baseShippingRate;
    const rawCouponDiscount = appliedCoupon
      ? appliedCoupon.discountType === "percentage"
        ? Math.round(total * (Number(appliedCoupon.discountValue || 0) / 100))
        : appliedCoupon.discountType === "flat"
          ? Math.min(total, Number(appliedCoupon.discountValue || 0))
          : Number(appliedCoupon.calculatedDiscount || 0)
      : 0;
    const couponDiscount = Math.min(total, Math.max(0, Math.round(rawCouponDiscount)));
    const freightCharge = Number(activeOpt?.freightCharge ?? shippingInfo?.chargesBreakdown?.freightCharge ?? baseShippingRate);
    const additionalCharges = Number(activeOpt?.additionalCharges ?? shippingInfo?.additionalCharges ?? 0);
    const breakdown = activeOpt?.chargesBreakdown ?? shippingInfo?.chargesBreakdown;
    const grandTotal = Math.max(0, total - couponDiscount) + effectiveShipping;
    return {
      isExpressShipping,
      activeOpt,
      partnerName,
      expectedDate,
      baseShippingRate,
      effectiveShipping,
      couponDiscount,
      hasFreeShippingCoupon,
      freightCharge,
      additionalCharges,
      breakdown,
      grandTotal,
    };
  };

  const handleApplyCoupon = async () => {
    const code = couponInput.trim().toUpperCase();
    if (!code) {
      setCouponError("Please enter a promo code.");
      return;
    }
    setApplyingCoupon(true);
    setCouponError("");
    try {
      const res = await api.validateCoupon(code, total);
      const d = res?.data;
      if (d) {
        setAppliedCoupon({
          code: d.code,
          discountType: d.discountType,
          discountValue: Number(d.discountValue) || 0,
          calculatedDiscount: Number(d.calculatedDiscount) || 0,
          freeShipping: Boolean(d.freeShipping),
          isOneTimeUse: Boolean(d.isOneTimeUse),
        });
        setToast(`Promo code ${d.code} applied!`);
      }
    } catch (err: any) {
      setAppliedCoupon(null);
      setCouponError(err.message || "Invalid or expired promo code.");
    } finally {
      setApplyingCoupon(false);
    }
  };

  /** Shared promo code input/badge used in both the checkout form and order summary. */
  const renderPromoCodeBox = (couponDiscount: number) =>
    appliedCoupon ? (
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          background: "#edf3ec",
          border: "1px solid #c7dec5",
          borderRadius: "4px",
          padding: "9px 12px",
          fontSize: "12.5px",
          color: "#1e5422",
        }}
      >
        <span>
          <strong>{appliedCoupon.code}</strong> applied
          {appliedCoupon.freeShipping
            ? " (Free Shipping)"
            : couponDiscount > 0
              ? ` (-${money(couponDiscount)})`
              : ""}
        </span>
        <button
          type="button"
          onClick={() => {
            setAppliedCoupon(null);
            setCouponInput("");
            setCouponError("");
          }}
          style={{
            background: "none",
            border: "none",
            color: "#8a2b2b",
            fontSize: "11.5px",
            fontWeight: 600,
            cursor: "pointer",
            textDecoration: "underline",
          }}
        >
          Remove
        </button>
      </div>
    ) : (
      <div>
        <div style={{ display: "flex", gap: "8px" }}>
          <input
            type="text"
            placeholder="Enter promo or coupon code"
            aria-label="Promo or coupon code"
            value={couponInput}
            onChange={(e) => {
              setCouponInput(e.target.value.toUpperCase());
              if (couponError) setCouponError("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleApplyCoupon();
              }
            }}
            style={{
              flex: 1,
              padding: "9px 12px",
              border: "1px solid #d5cec5",
              background: "#ffffff",
              fontSize: "12.5px",
              borderRadius: "4px",
              textTransform: "uppercase",
            }}
          />
          <button
            type="button"
            disabled={applyingCoupon}
            onClick={handleApplyCoupon}
            style={{
              padding: "9px 16px",
              background: "#202020",
              color: "#ffffff",
              border: "none",
              borderRadius: "4px",
              fontSize: "12px",
              fontWeight: 600,
              cursor: applyingCoupon ? "not-allowed" : "pointer",
              whiteSpace: "nowrap",
            }}
          >
            {applyingCoupon ? "…" : "Apply"}
          </button>
        </div>
        {couponError && (
          <p style={{ color: "#b91c1c", fontSize: "11.5px", marginTop: "6px", marginBottom: 0 }}>
            {couponError}
          </p>
        )}
      </div>
    );

  const applyConfirmedOrderSuccess = (created: any, fallbackPayload: any, toastMsg = "Payment verified & order confirmed with love!") => {
    try {
      localStorage.removeItem("bgc_pending_paid_checkout");
    } catch {}

    const currentSaved = normalizeSavedAddresses(user?.savedAddresses);
    if (
      saveNewCheckoutAddress &&
      user?.email &&
      fallbackPayload?.shippingAddress?.street &&
      (currentSaved.length === 0 || checkoutAddressMode === "new")
    ) {
      api
        .addAddress(user.email, {
          ...fallbackPayload.shippingAddress,
          isDefault: currentSaved.length === 0,
        })
        .then((addrRes: any) => {
          const list = normalizeSavedAddresses(
            addrRes?.data || addrRes?.savedAddresses || [
              ...currentSaved,
              { ...fallbackPayload.shippingAddress, isDefault: currentSaved.length === 0 },
            ],
          );
          setUser((prev) => {
            if (!prev) return prev;
            const updated = { ...prev, savedAddresses: list };
            try {
              localStorage.setItem("bgc_auth_user_v2", JSON.stringify(updated));
            } catch {}
            return updated;
          });
        })
        .catch(() => {});
    }

    const now = new Date();
    const dateCode =
      now.getFullYear().toString().slice(-2) +
      String(now.getMonth() + 1).padStart(2, "0") +
      String(now.getDate()).padStart(2, "0");
    const fallbackOrderId = `BGC-ORD-${dateCode}-${Math.floor(10000 + Math.random() * 90000)}`;

    setPlacedOrder({
      orderId: created?.orderId || fallbackOrderId,
      trackingNumber: isRealAwbNumber(created?.trackingNumber) ? created.trackingNumber : "",
      carrier: created?.shiprocketCourier || (isRealAwbNumber(created?.trackingNumber) ? created.carrier : "") || "",
      estimatedDelivery: created?.estimatedDelivery || fallbackPayload?.estimatedDelivery || "",
      total: Number(created?.total ?? fallbackPayload?.totals?.total ?? 0),
      paymentMethod: "Online Payment",
      shippingAddress: created?.shippingAddress || fallbackPayload?.shippingAddress,
      items: created?.items || fallbackPayload?.items || [],
    });
    setCart([]);
    setAppliedCoupon(null);
    setCouponInput("");
    setCouponError("");
    setCheckoutOtpVerified(false);
    setCheckoutOtpToken("");
    setCheckoutOtpVerifiedEmail("");
    setCheckoutOtpSent(false);
    setCheckoutOtpInput("");
    setCheckoutEmailFailed(null);
    setOrderError("");
    setCheckoutDone(true);
    setPage("checkout");
    setToast(toastMsg);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const recoverPendingCheckoutSession = async (overrideRazorpayOrderId = "") => {
    try {
      const raw = localStorage.getItem("bgc_pending_paid_checkout");
      if (!raw) return false;
      const saved = JSON.parse(raw);
      if (!saved || Date.now() - Number(saved.createdAt || 0) > 24 * 60 * 60 * 1000) {
        localStorage.removeItem("bgc_pending_paid_checkout");
        return false;
      }

      const rec = await api.recoverPendingOrder({
        draftId: saved.draftId || "",
        razorpayOrderId: overrideRazorpayOrderId || saved.razorpayOrderId || "",
        orderPayload: saved.orderPayload || null,
      });

      if (rec?.recovered && rec?.data) {
        applyConfirmedOrderSuccess(
          rec.data,
          saved.orderPayload,
          "Your paid order has been confirmed!"
        );
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  const handleCheckoutSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!cart.length) return;
    if (!user || !user.email) {
      setAuthRedirect("cart");
      setAuthNotice("Please sign in or create an account to proceed with your checkout.");
      setPage("cart");
      setPanel("account");
      return;
    }

    const cleanCheckoutEmail = (checkoutEmail || user.email).trim().toLowerCase();
    if (!checkoutOtpVerified || !checkoutOtpToken || checkoutOtpVerifiedEmail !== cleanCheckoutEmail) {
      setOrderError("Please verify your checkout email using the 6-digit OTP code above before proceeding to payment.");
      return;
    }

    setPlacingOrder(true);
    setOrderError("");

    const {
      expectedDate: resolvedExpectedDate,
      effectiveShipping,
      couponDiscount,
      grandTotal,
    } = getCheckoutShippingSummary();

    const recipientFullName =
      [checkoutFirstName, checkoutLastName].filter(Boolean).join(" ") || user.name || "Customer";

    const draftId = `draft_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const baseOrderPayload = {
      draftId,
      userEmail: cleanCheckoutEmail,
      shippingMethod: checkoutShippingMethod,
      estimatedDelivery: resolvedExpectedDate,
      shippingAddress: {
        recipientName: recipientFullName,
        phone: checkoutPhone || user.phone || "+91 98200 00000",
        street: checkoutStreet || "Delivery Address",
        city: checkoutCity || "North Lakhimpur",
        state: checkoutState || "Assam",
        zip: checkoutPin || "787001",
        country: "India",
      },
      paymentMethod: "Online Payment",
      paymentStatus: "Paid",
      items: cart.map((item, idx) => ({
        id: String(item.product.id),
        itemNumber: item.product.sku || `ITEM-${(idx + 1).toString().padStart(3, "0")}`,
        sku: item.product.sku || `SKU-${String(item.product.id)}`,
        name: item.product.name,
        color: item.color,
        quantity: item.quantity,
        price: item.product.price,
        image: item.product.image,
      })),
      totals: {
        subtotal: total,
        shipping: effectiveShipping,
        handling: 0,
        discount: couponDiscount,
        total: grandTotal,
      },
      couponCode: appliedCoupon?.code || "",
      requireCheckoutOtp: true,
      checkoutOtpToken,
    };

    try {
      // Persist checkout draft in MongoDB & browser storage BEFORE launching Razorpay / UPI app switch
      let verifiedAmountRupees = grandTotal;
      try {
        const prepRes: any = await api.preparePendingCheckout(baseOrderPayload);
        if (prepRes?.totals && typeof prepRes.totals.total === "number" && prepRes.totals.total > 0) {
          baseOrderPayload.totals = prepRes.totals;
          verifiedAmountRupees = prepRes.totals.total;
        }
      } catch (prepErr: any) {
        setOrderError(prepErr.message || "Could not verify checkout session before payment.");
        setPlacingOrder(false);
        return;
      }

      try {
        localStorage.setItem(
          "bgc_pending_paid_checkout",
          JSON.stringify({
            draftId,
            razorpayOrderId: "",
            orderPayload: baseOrderPayload,
            createdAt: Date.now(),
          }),
        );
      } catch {}

      await openRazorpayStandardCheckout({
        amountInRupees: verifiedAmountRupees,
        draftId,
        notes: {
          customerName: recipientFullName.slice(0, 80),
          customerCity: (checkoutCity || "").slice(0, 60),
          customerPin: String(checkoutPin || "").slice(0, 12),
        },
        prefill: {
          name: recipientFullName,
          email: cleanCheckoutEmail,
          contact: checkoutPhone || user.phone || "+918822361549",
        },
        onOrderCreated: async (rzpOrderId: string) => {
          try {
            localStorage.setItem(
              "bgc_pending_paid_checkout",
              JSON.stringify({
                draftId,
                razorpayOrderId: rzpOrderId,
                orderPayload: baseOrderPayload,
                createdAt: Date.now(),
              }),
            );
          } catch {}
          api.attachPaymentToPendingCheckout({ draftId, razorpayOrderId: rzpOrderId }).catch(() => {});
        },
        onSuccess: async (verifiedPayment: any) => {
          try {
            const alreadyRecorded = verifiedPayment?.verifiedResponse?.order;
            if (alreadyRecorded) {
              applyConfirmedOrderSuccess(alreadyRecorded, baseOrderPayload);
              return;
            }

            const orderPayload = {
              ...baseOrderPayload,
              razorpayPaymentId:
                verifiedPayment?.paymentId ||
                verifiedPayment?.payment_id ||
                verifiedPayment?.razorpay_payment_id ||
                verifiedPayment?.verifiedResponse?.payment_id ||
                "",
              razorpayOrderId:
                verifiedPayment?.orderId ||
                verifiedPayment?.order_id ||
                verifiedPayment?.razorpay_order_id ||
                verifiedPayment?.verifiedResponse?.order_id ||
                "",
            };

            const res = await api.createOrder(orderPayload);
            const created = res.order || res.data || orderPayload;
            applyConfirmedOrderSuccess(created, orderPayload);
          } catch (createErr: any) {
            const recovered = await recoverPendingCheckoutSession(
              verifiedPayment?.orderId || verifiedPayment?.order_id || "",
            );
            if (!recovered) {
              setOrderError(
                "Payment received, but order saving failed: " +
                  (createErr.message || "Please contact support."),
              );
            }
          } finally {
            setPlacingOrder(false);
          }
        },
        onError: async (errMsg: string) => {
          const recovered = await recoverPendingCheckoutSession();
          if (!recovered) {
            setOrderError(errMsg || "Payment could not be completed.");
          }
          setPlacingOrder(false);
        },
        onDismiss: async (rzpOrderId?: string) => {
          const recovered = await recoverPendingCheckoutSession(rzpOrderId || "");
          if (!recovered) {
            setPlacingOrder(false);
          } else {
            setPlacingOrder(false);
          }
        },
      });
    } catch (err: any) {
      setOrderError(err.message || "Failed to initialize online payment.");
      setPlacingOrder(false);
    }
  };

  const handleConfirmCancelOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelModalOrder?.orderId) return;
    const targetId = cancelModalOrder.orderId;
    setCancellingOrderId(targetId);
    try {
      const res = await api.cancelOrder(targetId, cancelReasonInput.trim() || "Cancelled by customer");
      const updatedOrder = res?.data || {
        ...cancelModalOrder,
        statusCode: "cancelled",
        statusLabel: "Order Cancelled",
        cancelReason: cancelReasonInput.trim() || "Cancelled by customer",
      };
      setUserOrders((prev) =>
        prev.map((o) => (o.orderId === targetId ? { ...o, ...updatedOrder } : o)),
      );
      setTrackedOrder((prev: any) =>
        prev && prev.orderId === targetId ? { ...prev, ...updatedOrder } : prev,
      );
      setToast(res?.message || `Order #${targetId} has been cancelled.`);
      setCancelModalOrder(null);
      setCancelReasonInput("");
    } catch (err: any) {
      setToast(err.message || "Failed to cancel order.");
    } finally {
      setCancellingOrderId(null);
    }
  };
  const shop = (next = "All pieces") => {
    setCategory(next);
    setPendingCategorySlug(null);
    setQuery("");
    let shopPath = "/shop";
    if (next === "New arrivals") shopPath = "/shop/new-arrivals";
    else if (next === "Bestsellers") shopPath = "/shop/bestsellers";
    else if (next !== "All pieces") {
      const matched = products.find((p) => p.category.toLowerCase() === next.toLowerCase());
      const catSlug = matched?.categorySlug || slugifyCategory(next);
      if (catSlug) shopPath = `/shop/${encodeURIComponent(catSlug)}`;
    }
    navigate("shop", { path: shopPath });
  };
  const showProduct = (product: Product) => {
    setActiveProduct(product);
    setPendingProductCode(null);
    setSelectedImage(product.image);
    setQuantity(1);
    setColor(product.colors && product.colors.length > 0 ? product.colors[0].name : "Natural ivory");
    navigate("product", { path: getProductUrl(product) });
  };
  const toggleWish = (id: number | string) =>
    setWishlist((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  const addToBag = (product: Product, count = 1, variant = "Natural ivory") => {
    setCart((prev) => {
      const exists = prev.find((item) => item.product.id === product.id && item.color === variant);
      return exists
        ? prev.map((item) =>
            item === exists ? { ...item, quantity: item.quantity + count } : item,
          )
        : [...prev, { product, quantity: count, color: variant }];
    });
    setToast(`${product.name} added to your bag`);
  };
  const changeQuantity = (index: number, delta: number) =>
    setCart((prev) =>
      prev
        .map((item, i) => (i === index ? { ...item, quantity: item.quantity + delta } : item))
        .filter((item) => item.quantity > 0),
    );
  const filtered = products
    .filter(
      (product) =>
        (category === "All pieces" ||
          (category === "New arrivals" && (product.tag === "NEW" || product.tag === "New")) ||
          (category === "Bestsellers" && (product.tag === "BESTSELLER" || product.badge === "Published" || product.price > 500)) ||
          product.category.toLowerCase() === category.toLowerCase() ||
          product.categorySlug?.toLowerCase() === category.toLowerCase()) &&
        (!underBudget || product.price < 2000) &&
        (!query ||
          `${product.name} ${product.sku || ""} ${product.category} ${product.subcategory || ""} ${product.description || ""}`
            .toLowerCase()
            .includes(query.toLowerCase())),
    )
    .sort((a, b) =>
      sort === "Price: low to high"
        ? a.price - b.price
        : sort === "Price: high to low"
          ? b.price - a.price
          : typeof a.id === "number" && typeof b.id === "number"
            ? a.id - b.id
            : String(a.id).localeCompare(String(b.id)),
    );
  const link = (text: string, action: () => void, cls = "") => (
    <button className={`text-link ${cls}`} onClick={action}>
      {text}
      <Icon name="arrow" size={17} />
    </button>
  );

  const productGrid = (items: Product[]) => (
    <div className="product-grid">
      {items.map((product) => (
        <ProductCardItem
          key={product.id}
          product={product}
          isSaved={wishlist.includes(product.id)}
          onShow={showProduct}
          onToggleWish={toggleWish}
          onQuickAdd={addToBag}
          imageSrc={img(product.image)}
          formattedPrice={money(product.price)}
        />
      ))}
    </div>
  );

  const home = (
    <>
      <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow">
            <span className="short-line" /> THE ART OF SLOW LIVING
          </span>
          <h1>
            Handcrafted.
            <br />
            Timeless. <em>Yours.</em>
          </h1>
          <p>
            Thoughtfully made by hand.
            <br />
            For the moments, and the people, that matter.
          </p>
          <button className="button button-dark" onClick={() => shop()}>
            Shop the collection
            <Icon name="arrow" size={18} />
          </button>
          <div className="hero-footnote">
            <Icon name="flower" size={17} /> Made slowly. Loved for a lifetime.
          </div>
        </div>
        <div className="hero-image">
          <img
            src="/images/bouquet-editorial.png"
            alt="Handcrafted ivory and butter-yellow crochet bouquet on sunlit linen"
            fetchPriority="high"
          />
          <div className="image-caption">
            <span>THE FOREVER COLLECTION</span>
            <button onClick={() => (products.length > 0 ? showProduct(products[0]) : shop())}>
              Flowers that never fade
              <Icon name="arrow" size={18} />
            </button>
          </div>
          <div className="hero-image-number">01 — 03</div>
        </div>
      </section>
      <div className="values-strip">
        <span>
          <Icon name="flower" size={17} /> Thoughtfully handmade
        </span>
        <span>
          <Icon name="gift" size={18} /> Made for meaningful gifting
        </span>
        <span>
          <Icon name="truck" size={20} /> Delivered with love, across India
        </span>
      </div>

      <section className="section collections-section" id="collections">
        <div className="section-heading">
          <div>
            <span className="eyebrow">LITTLE THINGS. LASTING JOY.</span>
            <h2>A world of handmade.</h2>
          </div>
          {link("Explore all collections", () => shop())}
        </div>
        {loading && categories.length === 0 ? (
          skeletonCollectionGrid(4)
        ) : (
          <div className="collection-grid">
            {categories.map((item, i) => (
              <button className="collection-card" key={item.name} onClick={() => shop(item.name)}>
                <div className="collection-image">
                  <img src={img(item.image)} alt={item.name} loading="lazy" />
                  <span className="collection-number">0{i + 1}</span>
                </div>
                <div className="collection-title">
                  <h3>{item.name}</h3>
                  <Icon name="arrow" size={18} />
                </div>
                <p>{item.note}</p>
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="section featured-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">FROM OUR HANDS TO YOURS</span>
            <h2>Pieces to fall in love with.</h2>
          </div>
          {link("Shop all pieces", () => shop())}
        </div>
        {loading && products.length === 0 ? (
          skeletonProductGrid(4)
        ) : (
          productGrid(products.slice(0, 4))
        )}
        <div className="center-link mobile-only">{link("Shop all pieces", () => shop())}</div>
      </section>

      <section className="brand-story">
        <div className="story-image">
          <img
            src="/images/craft-editorial.png"
            alt="An artisan carefully crocheting an ivory flower in a sunlit studio"
            loading="lazy"
          />
          <span className="photo-note">A little patience. A lot of heart.</span>
        </div>
        <div className="story-copy">
          <span className="eyebrow">NOT MASS-MADE. MEANINGFULLY MADE.</span>
          <h2>
            Made by Hand.
            <br />
            <em>Made to Last.</em>
          </h2>
          <p>
            Every loop holds a little patience, every piece a little soul. We create thoughtful,
            one-of-a-kind keepsakes to be loved today, tomorrow, and for years to come.
          </p>
          {link("The story behind the stitches", () => navigate("about"))}
          <span className="signature">With love, BabyyGurll</span>
        </div>
      </section>

      <section className="section bestsellers-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">YOUR FOREVER FAVOURITES</span>
            <h2>Loved, for a reason.</h2>
          </div>
          {link("Discover bestsellers", () => shop("Bestsellers"))}
        </div>
        {productGrid(products.slice(4, 8).length ? products.slice(4, 8) : products.slice(0, 4))}
      </section>

      {storeSettings.customOrdersEnabled !== false && (
        <section className="studio-promo">
          <div className="studio-promo-copy">
            <span className="eyebrow">A BOUQUET AS UNIQUE AS YOUR STORY</span>
            <h2>
              Your flowers.
              <br />
              Your colours.
              <br />
              <em>Your kind of forever.</em>
            </h2>
            <p>
              Choose the blooms, find your palette, and let us handcraft something that could only be
              yours.
            </p>
            <button className="button button-dark" onClick={() => navigate("bouquet")}>
              Enter the bouquet studio
              <Icon name="arrow" size={18} />
            </button>
            <span className="small-note">Thoughtfully personalised. Beautifully handmade.</span>
          </div>
          <div className="studio-promo-image">
            <img
              src="/images/bouquet-editorial.png"
              alt="Custom forever bouquet with ivory roses and golden tulips"
              loading="lazy"
            />
            <span className="studio-seal">
              THE BOUQUET
              <br />
              <em>Studio</em>
              <span>MADE JUST FOR YOU</span>
            </span>
          </div>
        </section>
      )}

      <section className="section journal-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">THE EVERYDAY, A LITTLE SOFTER</span>
            <h2>A glimpse into our world.</h2>
          </div>
          <a
            className="text-link"
            href={storeSettings.socialLinks?.instagram || storeSettings.instagramUrl || "https://instagram.com/babyygurll.in"}
            target="_blank"
            rel="noreferrer"
          >
            <Icon name="instagram" size={17} />
            {(storeSettings.socialLinks?.instagram || storeSettings.instagramUrl || "@babyygurll.in").replace(/https?:\/\/(www\.)?instagram\.com\/?/, '@').replace(/\/$/, '')}
            <Icon name="arrow" size={17} />
          </a>
        </div>
        <div className="journal-grid">
          <img
            src="/images/craft-editorial.png"
            alt="A quiet moment in our crochet studio"
            loading="lazy"
          />
          <img
            src={
              products.find((p) => p.category.toLowerCase().includes("hair"))?.image ||
              products[0]?.image ||
              "/images/bouquet-editorial.png"
            }
            alt="Handcrafted crochet scrunchies and accessories"
            loading="lazy"
          />
          <img
            src="/images/bouquet-editorial.png"
            alt="Forever flowers in the afternoon light"
            loading="lazy"
          />
          <img
            src={
              products.find(
                (p) =>
                  p.category.toLowerCase().includes("clothing") ||
                  p.category.toLowerCase().includes("wearables"),
              )?.image ||
              products[1]?.image ||
              "/images/craft-editorial.png"
            }
            alt="The intricate texture of our handmade knitwear"
            loading="lazy"
          />
        </div>
        <p className="journal-caption">Small moments. Beautiful things. A life made by hand.</p>
      </section>
      <Reviews
        products={products}
        user={user}
        onShowToast={(msg: string) => setToast(msg)}
        onReviewSubmitted={() => window.dispatchEvent(new Event("focus"))}
      />
      <NewsletterSection onSubscribe={() => setToast("You’re on the list. Welcome to our world.")} />
    </>
  );

  const shopPage = (
    <main className="section catalog-page">
      <div className="breadcrumb">
        <button onClick={() => navigate("home")}>Home</button>
        <span>/</span>
        <span>The collection</span>
      </div>
      <div className="page-intro">
        <span className="eyebrow">CONSIDERED PIECES. EVERYDAY JOY.</span>
        <h1>{category === "All pieces" ? "The handmade edit." : category}</h1>
        <p>Thoughtfully crafted, never quite the same. Find the piece that feels like you.</p>
      </div>
      <div className="category-tabs">
        {loading && categories.length === 0 ? (
          ["All pieces", "Hair Accessories", "Clothing & Wearables", "Jewellery & Keychains"].map((name, i) => (
            <button key={i} className={i === 0 ? "active" : ""} style={{ pointerEvents: "none", opacity: 0.65 }}>
              {name}
            </button>
          ))
        ) : (
          [
            "All pieces",
            ...Array.from(new Set([...categories.map((c) => c.name), ...products.map((p) => p.category)])),
          ].map((name) => (
            <button
              className={category === name ? "active" : ""}
              key={name}
              onClick={() => setCategory(name)}
            >
              {name}
            </button>
          ))
        )}
      </div>
      <div className="catalog-toolbar">
        <span>{loading && products.length === 0 ? "Loading pieces…" : `${filtered.length} considered pieces`}</span>
        <div>
          <button onClick={() => setFilterOpen(!filterOpen)}>
            Filter{underBudget ? " (1)" : ""}
            <Icon name="plus" size={15} />
          </button>
          <label>
            <span className="sr-only">Sort products</span>
            <select value={sort} onChange={(event) => setSort(event.target.value)}>
              <option>Featured</option>
              <option>Price: low to high</option>
              <option>Price: high to low</option>
            </select>
          </label>
        </div>
      </div>
      {filterOpen && (
        <div className="filter-bar">
          <label>
            <input
              type="checkbox"
              checked={underBudget}
              onChange={(event) => setUnderBudget(event.target.checked)}
            />{" "}
            Under ₹2,000
          </label>
          <button
            className="text-link"
            onClick={() => {
              setUnderBudget(false);
              setCategory("All pieces");
            }}
          >
            Clear filters
          </button>
        </div>
      )}
      {loading && products.length === 0 ? (
        skeletonProductGrid(8)
      ) : filtered.length ? (
        productGrid(filtered)
      ) : (
        <div className="empty-state">
          <h2>No pieces found.</h2>
          <p>Try a different category or clear your filters.</p>
          <button
            className="button button-outline"
            onClick={() => {
              setUnderBudget(false);
              setCategory("All pieces");
              setQuery("");
            }}
          >
            View all pieces
          </button>
        </div>
      )}
    </main>
  );

  const productPage = activeProduct ? (
    <main className="section product-page">
      <div className="breadcrumb">
        <button onClick={() => navigate("home")}>Home</button>
        <span>/</span>
        <button onClick={() => shop(activeProduct.category)}>{activeProduct.category}</button>
        <span>/</span>
        <span>{activeProduct.name}</span>
      </div>
      <div className="product-detail">
        <div className="product-gallery">
          <img
            className="detail-main-image"
            src={img(selectedImage || activeProduct.image)}
            alt={activeProduct.name}
          />
          <div className="detail-thumbnails">
            {activeProduct.images && activeProduct.images.length > 1 ? (
              activeProduct.images.map((imgUrl, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setSelectedImage(imgUrl)}
                  style={{ border: (selectedImage || activeProduct.image) === imgUrl ? "2px solid #202020" : "1px solid #e4ddd3", padding: 0, background: "none", borderRadius: "4px", overflow: "hidden", cursor: "pointer" }}
                >
                  <img src={img(imgUrl)} alt={`${activeProduct.name} view ${i + 1}`} />
                </button>
              ))
            ) : (
              <>
                <img src={img(activeProduct.image)} alt="Product front view" />
                <div>
                  <Icon name="flower" size={25} />
                  <span>
                    Every stitch,
                    <br />
                    thoughtfully made.
                  </span>
                </div>
              </>
            )}
          </div>
        </div>
        <div className="product-info">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", flexWrap: "wrap" }}>
            <span className="eyebrow" style={{ margin: 0 }}>
              {activeProduct.tag || activeProduct.badge || "THE HANDMADE EDIT"}
              {` · CODE: ${getProductCode(activeProduct)}`}
            </span>
            <button
              type="button"
              onClick={async () => {
                const shareUrl = `${window.location.origin}${getProductUrl(activeProduct)}`;
                try {
                  if (navigator.share) {
                    await navigator.share({ title: activeProduct.name, url: shareUrl });
                    return;
                  }
                } catch {}
                try {
                  await navigator.clipboard.writeText(shareUrl);
                  setToast(`Product link copied (${getProductCode(activeProduct)})`);
                } catch {
                  setToast(`Link: ${shareUrl}`);
                }
              }}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
                padding: "4px 10px",
                borderRadius: "999px",
                border: "1px solid #d5cec5",
                background: "#fbf9f5",
                fontSize: "10.5px",
                fontWeight: 600,
                color: "#524c45",
                cursor: "pointer",
              }}
              title="Copy direct product link"
            >
              <Icon name="link" size={12} />
              <span>Copy link</span>
            </button>
          </div>
          <h1>{activeProduct.name}</h1>
          <p className="detail-price">
            {money(activeProduct.price)}
            {activeProduct.originalPrice && activeProduct.originalPrice > activeProduct.price ? (
              <span style={{ textDecoration: "line-through", color: "#a8a29e", marginLeft: "8px", fontSize: "13px" }}>
                {money(activeProduct.originalPrice)}
              </span>
            ) : null}
            <span>Inclusive of all taxes</span>
          </p>
          <p className="detail-description">
            {activeProduct.description ||
              "A little piece of forever, made just for you. Lovingly crocheted with soft cotton yarn and the kind of attention that makes every detail matter."}
          </p>
          {activeProduct.colors && activeProduct.colors.length > 0 && (
            <>
              <div className="variant-label">
                Colour <span>— {color}</span>
              </div>
              <div className="swatches">
                {activeProduct.colors.map((c) => (
                  <button
                    title={c.name}
                    aria-label={c.name}
                    aria-pressed={color === c.name}
                    key={c.name}
                    className={color === c.name ? "selected" : ""}
                    style={{ background: c.hex }}
                    onClick={() => setColor(c.name)}
                  />
                ))}
              </div>
            </>
          )}
          <label className="personalise-label" htmlFor="gift-note">
            Make it personal <span>(optional)</span>
          </label>
          <input
            className="field"
            id="gift-note"
            placeholder="A little note for someone special…"
            maxLength={160}
          />
          <div className="add-to-bag-row">
            <div className="quantity">
              <button
                aria-label="Decrease quantity"
                onClick={() => setQuantity(Math.max(1, quantity - 1))}
              >
                <Icon name="minus" size={15} />
              </button>
              <span>{quantity}</span>
              <button aria-label="Increase quantity" onClick={() => setQuantity(quantity + 1)}>
                <Icon name="plus" size={15} />
              </button>
            </div>
            <button
              className="button button-dark"
              onClick={() => {
                addToBag(activeProduct, quantity, color);
                setPanel("bag");
              }}
            >
              Add to bag — {money(activeProduct.price * quantity)}
              <Icon name="bag" size={18} />
            </button>
            <button
              className={`detail-wish ${wishlist.includes(activeProduct.id) ? "is-saved" : ""}`}
              aria-label="Save to wishlist"
              onClick={() => toggleWish(activeProduct.id)}
            >
              <Icon name="heart" />
            </button>
          </div>
          <p className="delivery-note">
            <Icon name="truck" size={19} /> Made to order. Ships in 5–7 working days.
          </p>
          {[
            [
              "The little details",
              "Each piece is handcrafted individually. Small variations in shape and stitch are part of its unique character. Beautifully wrapped and ready for gifting.",
            ],
            [
              "Materials & care",
              "Made from premium soft cotton yarn. Gently spot clean with a damp cloth and mild soap. Air dry flat, away from direct sunlight.",
            ],
            [
              "Delivery & returns",
              "Complimentary delivery on orders over ₹2,500 across India. Made-to-order pieces ship in 5–7 working days. Contact us within 48 hours of delivery if your piece arrives damaged.",
            ],
          ].map(([title, text]) => (
            <details key={title}>
              <summary>
                {title}
                <Icon name="plus" size={16} />
              </summary>
              <p>{text}</p>
            </details>
          ))}
        </div>
      </div>
      <Reviews
        compact
        productId={activeProduct.id}
        productName={activeProduct.name}
        products={products}
        user={user}
        onShowToast={(msg: string) => setToast(msg)}
        onReviewSubmitted={() => window.dispatchEvent(new Event("focus"))}
      />
      <div className="section-heading related-heading">
        <div>
          <span className="eyebrow">BETTER TOGETHER</span>
          <h2>A few more forever things.</h2>
        </div>
      </div>
      {productGrid(products.filter((p) => p.id !== activeProduct.id).slice(0, 4))}
    </main>
  ) : (
    <main className="section product-page" role="status" aria-label="Loading product details">
      <div className="product-detail">
        <div className="product-gallery">
          <div className="skeleton-box skeleton-image" style={{ aspectRatio: 0.85 }} />
        </div>
        <div className="product-info">
          <div className="skeleton-box skeleton-text-sub" />
          <div className="skeleton-box skeleton-text" style={{ width: "75%", height: 32, marginTop: 14 }} />
          <div className="skeleton-box skeleton-text" style={{ width: "30%", height: 22, marginTop: 14 }} />
          <div className="skeleton-box skeleton-text" style={{ width: "100%", height: 70, marginTop: 20 }} />
          <div className="skeleton-box skeleton-text" style={{ width: "100%", height: 48, marginTop: 24, borderRadius: 30 }} />
        </div>
      </div>
    </main>
  );

  const renderBagContents = (full = false) => {
    return cart.length ? (
      <>
        <div className="bag-items">
          {cart.map((item, index) => (
            <div className="bag-item" key={`${item.product.id}-${item.color}`}>
              <button onClick={() => showProduct(item.product)}>
                <img src={img(item.product.image)} alt={item.product.name} />
              </button>
              <div>
                <button className="bag-product-name" onClick={() => showProduct(item.product)}>
                  {item.product.name}
                </button>
                <p>{item.color}</p>
                <span>{money(item.product.price)}</span>
                <div className="bag-quantity-row">
                  <div className="quantity">
                    <button
                      aria-label="Decrease quantity"
                      onClick={() => changeQuantity(index, -1)}
                    >
                      <Icon name="minus" size={13} />
                    </button>
                    <span>{item.quantity}</span>
                    <button aria-label="Increase quantity" onClick={() => changeQuantity(index, 1)}>
                      <Icon name="plus" size={13} />
                    </button>
                  </div>
                  <button
                    className="remove-link"
                    onClick={() => setCart((prev) => prev.filter((_, i) => i !== index))}
                  >
                    Remove
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
        <div className="bag-summary">
          <div>
            <span>Subtotal</span>
            <span>{money(total)}</span>
          </div>
          <p>
            {total >= 2500
              ? "Your order qualifies for complimentary delivery."
              : `You’re ${money(2500 - total)} away from complimentary delivery.`}
          </p>
          <button
            className="button button-dark"
            onClick={handleProceedToCheckout}
          >
            Continue to checkout
            <Icon name="arrow" size={17} />
          </button>
          {!full && (
            <button className="continue-shopping" onClick={() => navigate("cart")}>
              View shopping bag
            </button>
          )}
          <span className="small-note">A little joy, beautifully wrapped.</span>
        </div>
      </>
    ) : (
      <div className="empty-state">
        <Icon name="bag" size={38} />
        <h2>A little room for joy.</h2>
        <p>Your bag is waiting for something special.</p>
        <button className="button button-dark" onClick={() => shop()}>
          Explore the collection
          <Icon name="arrow" size={17} />
        </button>
      </div>
    );
  };
  const BagContents = ({ full = false }: { full?: boolean }) => renderBagContents(full);

  const accountForm = (
    <form className="stack-form" onSubmit={handleAuthSubmit}>
      <span className="eyebrow">YOUR OWN LITTLE CORNER</span>
      <h2>
        {authStep === "otp"
          ? "Verify your email."
          : loginMode === "register"
            ? "Join our world."
            : loginMode === "forgot"
              ? "Reset your password."
              : "Welcome back."}
      </h2>
      <p>
        {authStep === "otp"
          ? `Enter the 6-digit verification code sent to ${pendingAuthData?.email || "your email"}.`
          : loginMode === "register"
            ? "Create an account — we’ll verify your email with a quick 6-digit OTP."
            : loginMode === "forgot"
              ? "We’ll send a 6-digit verification code to your email to reset your password."
              : "Sign in to complete your checkout and manage orders."}
      </p>

      {authNotice && (
        <div className="auth-checkout-callout" role="alert">
          <Icon name="user" size={18} />
          <span>{authNotice}</span>
        </div>
      )}

      {authEmailFailed ? (
        <SellerEmailErrorBox
          message={authEmailFailed.message}
          sellerEmail={authEmailFailed.sellerEmail}
          contextSubject="Account Verification Email Issue — BabyyGurll Crochet"
          contextBody={`Hello BabyyGurll Crochet,\n\nI was unable to receive my ${loginMode} verification email for ${pendingAuthData?.email || "my account"}. Please help.\n`}
        />
      ) : authError ? (
        <div className="auth-error-message" role="alert">
          {authError}
        </div>
      ) : null}

      {authStep === "credentials" ? (
        <>
          {loginMode === "register" && (
            <>
              <label>
                Your name
                <input
                  name="name"
                  type="text"
                  autoComplete="name"
                  placeholder="e.g. Narayan Phukan"
                  required
                />
              </label>
              <label>
                Phone number
                <input
                  type="tel"
                  name="phone"
                  autoComplete="tel"
                  placeholder="+91 88223 61549"
                />
              </label>
            </>
          )}
          <label>
            Email address
            <input
              type="email"
              name="email"
              autoComplete="username"
              spellCheck={false}
              placeholder="your.email@example.com"
              required
            />
          </label>
          {loginMode !== "forgot" && !(loginMode === "login" && authUseOtpOnly) && (
            <label>
              Password
              <PasswordInput
                name="password"
                minLength={6}
                autoComplete={loginMode === "register" ? "new-password" : "current-password"}
                required
              />
            </label>
          )}
          {loginMode === "login" && (
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "8px",
                marginTop: "-4px",
              }}
            >
              <button
                type="button"
                className="switch-login"
                style={{ fontSize: "12px" }}
                onClick={() => {
                  setAuthUseOtpOnly((v) => !v);
                  setAuthError("");
                }}
              >
                {authUseOtpOnly ? "Use password + OTP instead" : "Sign in with Email OTP only"}
              </button>
              <button
                type="button"
                className="switch-login"
                style={{ fontSize: "12px", fontWeight: 600 }}
                onClick={() => {
                  setLoginMode("forgot");
                  setAuthStep("credentials");
                  setAuthError("");
                }}
              >
                Forgot password?
              </button>
            </div>
          )}
          <button className="button button-dark" disabled={authLoading} type="submit">
            {authLoading
              ? "Sending OTP…"
              : loginMode === "register"
                ? "Send verification OTP"
                : loginMode === "forgot"
                  ? "Send reset OTP"
                  : "Send sign-in OTP"}
            <Icon name="arrow" size={17} />
          </button>
          {loginMode !== "forgot" && (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: "10px", margin: "2px 0" }}>
                <span style={{ flex: 1, height: "1px", background: "#e4ddd3" }} />
                <span style={{ fontSize: "11px", color: "#8c8479", textTransform: "uppercase", letterSpacing: "0.08em" }}>
                  or
                </span>
                <span style={{ flex: 1, height: "1px", background: "#e4ddd3" }} />
              </div>
              <GoogleSignInButton
                onClick={handleGoogleCustomerAuth}
                loading={googleAuthLoading}
                label={loginMode === "register" ? "Sign up with Google" : "Continue with Google"}
                loadingLabel="Signing in with Google..."
                style={{ borderRadius: "4px", padding: "11px 16px" }}
              />
            </>
          )}
        </>
      ) : (
        <>
          <div
            style={{
              padding: "12px 14px",
              background: "#fbf9f5",
              border: "1px solid #e4ddd3",
              borderRadius: "6px",
              fontSize: "12.5px",
              color: "#555047",
            }}
          >
            Code sent to <strong style={{ color: "#202020" }}>{pendingAuthData?.email}</strong>
          </div>
          <label>
            6-digit verification code (OTP)
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              autoComplete="one-time-code"
              placeholder="Enter 6-digit OTP"
              value={authOtpInput}
              onChange={(e) => setAuthOtpInput(e.target.value.replace(/[^0-9]/g, ""))}
              style={{ letterSpacing: "4px", fontWeight: 600, textAlign: "center" }}
              required
            />
          </label>
          {loginMode === "forgot" && (
            <label>
              New password
              <PasswordInput
                name="newPassword"
                minLength={6}
                autoComplete="new-password"
                placeholder="At least 6 characters"
                required
              />
            </label>
          )}
          <button className="button button-dark" disabled={authLoading} type="submit">
            {authLoading
              ? "Verifying…"
              : loginMode === "register"
                ? "Verify OTP & create account"
                : loginMode === "forgot"
                  ? "Verify OTP & reset password"
                  : "Verify OTP & sign in"}
            <Icon name="arrow" size={17} />
          </button>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "8px",
            }}
          >
            <button
              type="button"
              className="switch-login"
              style={{ fontSize: "12px" }}
              onClick={() => {
                setAuthStep("credentials");
                setAuthOtpInput("");
                setAuthEmailFailed(null);
                setAuthError("");
              }}
            >
              ← Edit details
            </button>
            <button
              type="button"
              className="switch-login"
              disabled={authLoading || authOtpCooldown > 0}
              style={{ fontSize: "12px" }}
              onClick={async () => {
                if (!pendingAuthData?.email) return;
                setAuthError("");
                setAuthEmailFailed(null);
                try {
                  const purpose =
                    loginMode === "register" ? "register" : loginMode === "forgot" ? "reset" : "login";
                  const res = await api.sendOtp({
                    email: pendingAuthData.email,
                    purpose,
                    name: pendingAuthData.name,
                    password: loginMode === "login" && !pendingAuthData.otpOnly ? pendingAuthData.password : "",
                  });
                  setAuthOtpCooldown(30);
                  setToast(res.message || "A new verification code has been sent!");
                } catch (e: any) {
                  if (e?.emailFailed) {
                    setAuthEmailFailed({
                      message: e.message || "Unable to send email. Please contact the seller.",
                      sellerEmail: e.sellerEmail,
                    });
                  } else {
                    setAuthError(e.message || "Could not resend OTP");
                  }
                }
              }}
            >
              {authOtpCooldown > 0 ? `Resend OTP in ${authOtpCooldown}s` : "Resend verification OTP"}
            </button>
          </div>
        </>
      )}

      <button
        type="button"
        className="switch-login"
        onClick={() => {
          setLoginMode(loginMode === "login" ? "register" : "login");
          setAuthStep("credentials");
          setPendingAuthData(null);
          setAuthOtpInput("");
          setAuthEmailFailed(null);
          setAuthError("");
        }}
      >
        {loginMode === "login"
          ? "New here? Create an account"
          : loginMode === "forgot"
            ? "Remembered your password? Back to sign in"
            : "Already part of our world? Sign in"}
      </button>
    </form>
  );

  const customStudioCategoryCatalog = useMemo(() => {
    const base = BOUTIQUE_CATEGORIES.map((c: any) => ({
      id: c.id,
      name: c.name,
      icon: c.icon || "🧶",
      subcategories: Array.isArray(c.subcategories) ? c.subcategories.map((s: any) => s.name) : [],
    }));
    const knownNames = new Set(base.map((c: any) => c.name.toLowerCase()));
    const extraProductCats = Array.from(
      new Set(
        products
          .map((p) => String(p.category || "").trim())
          .filter((name) => name && !knownNames.has(name.toLowerCase()))
      )
    );
    extraProductCats.forEach((catName) => {
      knownNames.add(catName.toLowerCase());
      base.push({
        id: slugifyCategory(catName),
        name: catName,
        icon: "🧶",
        subcategories: products
          .filter((p) => p.category === catName)
          .map((p) => p.name)
          .slice(0, 8),
      });
    });
    return base;
  }, [products]);

  const activeCustomCategoryObj =
    customStudioCategoryCatalog.find((c: any) => c.name === customMainCategory) ||
    customStudioCategoryCatalog[2] ||
    customStudioCategoryCatalog[0];

  const selectCustomStudioCategory = (catName: string, preferredSub?: string) => {
    const found =
      customStudioCategoryCatalog.find((c: any) => c.name === catName) ||
      customStudioCategoryCatalog[0];
    const nextSub =
      preferredSub ||
      (Array.isArray(found?.subcategories) && found.subcategories[0]) ||
      "Custom Design";
    setCustomMainCategory(found?.name || catName);
    setCustomSubcategory(nextSub);
    setCustomCategory(`${found?.name || catName}${nextSub ? ` — ${nextSub}` : ""}`);
  };

  const customCatalogInspirations = useMemo(() => {
    if (!Array.isArray(products) || products.length === 0) return [];
    const targetLower = String(customMainCategory || "").trim().toLowerCase();
    const sorted = [...products].sort((a, b) => {
      const aCat = String(a?.category || "").toLowerCase();
      const bCat = String(b?.category || "").toLowerCase();
      const aMatch = aCat === targetLower || (targetLower && aCat.includes(targetLower.split("&")[0].trim()));
      const bMatch = bCat === targetLower || (targetLower && bCat.includes(targetLower.split("&")[0].trim()));
      if (aMatch !== bMatch) return aMatch ? -1 : 1;
      return 0;
    });
    return sorted.slice(0, 6);
  }, [products, customMainCategory]);

  const activeCatalogInspo =
    products.find((p) => String(p.id) === String(selectedCustomProductId || "")) ||
    customCatalogInspirations[0] ||
    null;

  const handleSubmitCustomEnquiry = async (event: React.FormEvent, mode: "bouquet" | "commission") => {
    event.preventDefault();
    const resolvedName = (customName || user?.name || "").trim();
    const resolvedWhatsapp = (customWhatsapp || "").trim();
    const resolvedLocation = (customLocation || "").trim();
    const resolvedEmail = (customEmail || user?.email || "").trim();

    if (!resolvedName) {
      setToast("Please enter your name.");
      return;
    }
    if (resolvedWhatsapp.replace(/\D/g, "").length < 8) {
      setToast("Please enter a valid WhatsApp number so we can share yarn swatches & quote.");
      return;
    }
    if (!resolvedLocation) {
      setToast("Please enter your city / delivery location.");
      return;
    }

    const isBouquetSelection = customMainCategory === "Flowers & Bouquets" && mode === "bouquet";
    const selectionSummary = isBouquetSelection
      ? `${customMainCategory} (${customSubcategory || studioFlowers}) · Palette: ${studioPalette} · Size: ${studioSize}. `
      : `Category: ${customMainCategory}${customSubcategory ? ` (${customSubcategory})` : ""} · Palette: ${studioPalette}. `;
    const resolvedCategoryLabel = isBouquetSelection
      ? `${customMainCategory} — ${customSubcategory || studioFlowers}`
      : `${customMainCategory}${customSubcategory ? ` — ${customSubcategory}` : ""}`;
    const composedNotes = `${selectionSummary}${(customNotes || "").trim() || `Bespoke ${resolvedCategoryLabel} request`}`;

    setCustomSubmitting(true);
    try {
      const res = await api.submitCustomOrderRequest({
        name: resolvedName,
        whatsapp: resolvedWhatsapp,
        location: resolvedLocation,
        email: resolvedEmail,
        category: resolvedCategoryLabel || customCategory,
        budget: customBudget,
        description: composedNotes,
        demoId: activeCatalogInspo && !customRefImage ? String(activeCatalogInspo.id) : "",
        demoTitle: activeCatalogInspo && !customRefImage ? activeCatalogInspo.name : "",
        demoImage: activeCatalogInspo && !customRefImage ? img(activeCatalogInspo.image) : "",
        referenceImage: customRefImage || "",
      });
      setCustomReceipt(res?.data || {
        requestId: "BGC-CUST",
        name: resolvedName,
        whatsapp: resolvedWhatsapp,
        location: resolvedLocation,
        category: resolvedCategoryLabel || customCategory,
      });
      setToast("Custom order request sent! Our studio will WhatsApp you shortly.");
    } catch (err: any) {
      setToast(err?.message || "Could not submit your custom request right now.");
    } finally {
      setCustomSubmitting(false);
    }
  };

  const studioPage = (
    <main className="studio-page">
      <div className="studio-heading">
        <span className="eyebrow">SOMETHING ONLY YOU COULD DREAM UP</span>
        <h1>{page === "bouquet" ? "The Bouquet Studio." : "The Commission Studio."}</h1>
        <p>
          {page === "bouquet"
            ? "Pick a category, style & yarn palette, and share your WhatsApp & location for a bespoke handmade creation."
            : "Choose a boutique category, upload a reference photo if you have one, and share your WhatsApp details."}
        </p>
        <div style={{ display: "flex", justifyContent: "center", gap: "10px", marginTop: "18px", flexWrap: "wrap" }}>
          <button
            type="button"
            className={page === "commission" ? "button button-dark" : "button button-outline"}
            style={{ minHeight: "38px", padding: "0 18px", fontSize: "12.5px" }}
            onClick={() => navigate("commission")}
          >
            Custom Commission Form
          </button>
          <button
            type="button"
            className={page === "bouquet" ? "button button-dark" : "button button-outline"}
            style={{ minHeight: "38px", padding: "0 18px", fontSize: "12.5px" }}
            onClick={() => navigate("bouquet")}
          >
            Bouquet Studio
          </button>
        </div>
      </div>

      {storeSettings.customOrdersEnabled === false ? (
        <div style={{ textAlign: "center", padding: "4rem 1.5rem", maxWidth: "620px", margin: "2rem auto", background: "#fcfbf9", borderRadius: "16px", border: "1px solid #ede8e1" }}>
          <div style={{ fontSize: "2.75rem", marginBottom: "1rem" }}>🧶</div>
          <span style={{ fontSize: "0.75rem", fontWeight: 700, letterSpacing: "1px", textTransform: "uppercase", color: "#8a7e72" }}>
            Studio Notice
          </span>
          <h2 style={{ fontFamily: "var(--serif)", fontSize: "1.85rem", color: "#22252b", margin: "0.6rem 0 0.85rem" }}>
            Custom Orders Are Currently Paused
          </h2>
          <p style={{ color: "#6b6459", lineHeight: 1.7, fontSize: "0.95rem", marginBottom: "1.75rem" }}>
            Our handmade crochet atelier is currently catching up with existing bespoke batches to give each stitch the slow, devoted care it deserves. The Bouquet Studio and custom commissions will reopen soon!
          </p>
          <div style={{ display: "flex", gap: "0.75rem", justifyContent: "center", flexWrap: "wrap" }}>
            <button className="button button-dark" onClick={() => shop()}>
              Explore Ready-to-Ship Pieces
              <Icon name="arrow" size={17} />
            </button>
            <button
              className="button"
              style={{ background: "#ffffff", border: "1px solid #d5cec5", color: "#22252b" }}
              onClick={() => navigate("home")}
            >
              Back to Boutique Home
            </button>
          </div>
        </div>
      ) : (
        <div className="studio-layout">
          <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
            <div className="studio-preview">
              {customRefImage ? (
                <>
                  <img
                    src={customRefImage}
                    alt="Your uploaded custom crochet reference"
                    style={{ width: "100%", borderRadius: "10px", objectFit: "cover", maxHeight: "420px" }}
                  />
                  <div style={{ marginTop: "12px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                    <span style={{ fontWeight: 600, color: "#202020" }}>
                      Your Uploaded Inspiration Photo
                    </span>
                    <button
                      type="button"
                      onClick={() => setCustomRefImage("")}
                      style={{ fontSize: "11.5px", padding: "4px 10px", borderRadius: "999px", border: "1px solid #fecdd3", background: "#fff1f2", color: "#be123c", cursor: "pointer" }}
                    >
                      Remove Photo
                    </button>
                  </div>
                  <p style={{ margin: "6px 0 0", fontSize: "12.5px", color: "#6e6659", lineHeight: 1.5 }}>
                    Your photo will be sent straight to our maker along with your WhatsApp details and category selection.
                  </p>
                </>
              ) : activeCatalogInspo ? (
                <>
                  <img
                    src={img(activeCatalogInspo.image)}
                    alt={activeCatalogInspo.name}
                    style={{ width: "100%", borderRadius: "10px", objectFit: "cover", maxHeight: "420px" }}
                  />
                  <div style={{ marginTop: "12px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                    <span style={{ fontWeight: 600, color: "#202020" }}>
                      {activeCatalogInspo.name}
                    </span>
                    <span style={{ fontSize: "12.5px", color: "#6e6659", fontWeight: 700 }}>
                      {money(activeCatalogInspo.price)}
                    </span>
                  </div>
                  <p style={{ margin: "6px 0 0", fontSize: "12.5px", color: "#6e6659", lineHeight: 1.5 }}>
                    {activeCatalogInspo.description || `Crafted to order in ${activeCatalogInspo.category}. Customize colours, size, or details on the right.`}
                  </p>
                </>
              ) : (
                <div
                  style={{
                    background: "#fbf9f5",
                    border: "1px dashed #cfc5b6",
                    borderRadius: "12px",
                    padding: "28px 22px",
                    textAlign: "center",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: "12px",
                  }}
                >
                  <div style={{ fontSize: "2.25rem", lineHeight: 1 }}>
                    {activeCustomCategoryObj?.icon || "🧶"}
                  </div>
                  <span className="eyebrow" style={{ margin: 0, color: "#9a856b" }}>
                    BESPOKE STUDIO BRIEF
                  </span>
                  <h3 style={{ margin: 0, fontFamily: "var(--serif)", fontSize: "1.45rem", color: "#202020" }}>
                    {customMainCategory}
                  </h3>
                  <p style={{ margin: 0, fontSize: "13px", color: "#524c45", lineHeight: 1.55, maxWidth: "360px" }}>
                    Selected style: <strong>{customSubcategory}</strong>
                    <br />
                    Palette: <strong>{studioPalette}</strong> · Budget: <strong>{customBudget}</strong>
                  </p>
                  <label
                    style={{
                      marginTop: "6px",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "8px",
                      padding: "10px 18px",
                      borderRadius: "999px",
                      background: "#202020",
                      color: "#ffffff",
                      fontSize: "12px",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    <span>Upload Inspiration Photo (Optional)</span>
                    <input
                      type="file"
                      accept="image/*"
                      style={{
                        position: "absolute",
                        clipPath: "inset(50%)",
                        overflow: "hidden",
                        width: "1px",
                        height: "1px",
                        margin: "-1px",
                        padding: 0,
                        border: 0,
                        whiteSpace: "nowrap",
                      }}
                      onChange={async (ev) => {
                        const file = ev.target.files?.[0];
                        if (!file || !file.type.startsWith("image/")) return;
                        try {
                          const { prepareCompressedImage } = await import("./services/firebaseStorage");
                          const compressed = await prepareCompressedImage(file, { maxSide: 960, quality: 0.78 });
                          setCustomRefImage(compressed.dataUrl);
                          setToast("Reference photo attached!");
                        } catch {
                          setToast("Could not read image file.");
                        }
                      }}
                    />
                  </label>
                  <span style={{ fontSize: "11.5px", color: "#8a7e72" }}>
                    Share a Pinterest photo, sketch, or colour idea — we&apos;ll preview the yarn shades on WhatsApp before crafting.
                  </span>
                </div>
              )}
            </div>

            {customCatalogInspirations.length > 0 && (
              <div
                style={{
                  background: "#fbf9f5",
                  border: "1px solid #e4ddd3",
                  borderRadius: "10px",
                  padding: "16px",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px", flexWrap: "wrap", gap: "6px" }}>
                  <span className="eyebrow" style={{ margin: 0 }}>STUDIO CATALOG INSPIRATION</span>
                  <span style={{ fontSize: "11.5px", color: "#6e6659" }}>Tap any uploaded product to customize</span>
                </div>
                <div className="studio-inspo-grid">
                  {customCatalogInspirations.map((prod) => {
                    const isSel = !customRefImage && String(activeCatalogInspo?.id) === String(prod.id);
                    return (
                      <button
                        key={prod.id}
                        type="button"
                        onClick={() => {
                          setCustomRefImage("");
                          setSelectedCustomProductId(String(prod.id));
                          if (prod.category) {
                            selectCustomStudioCategory(prod.category);
                          }
                        }}
                        style={{
                          textAlign: "left",
                          background: "#ffffff",
                          border: isSel ? "2px solid #202020" : "1px solid #e4ddd3",
                          borderRadius: "8px",
                          padding: "6px",
                          cursor: "pointer",
                          transition: "border-color 0.15s ease",
                        }}
                      >
                        <img
                          src={img(prod.image)}
                          alt={prod.name}
                          loading="lazy"
                          style={{
                            width: "100%",
                            height: "84px",
                            objectFit: "cover",
                            borderRadius: "5px",
                            display: "block",
                          }}
                        />
                        <div style={{ fontSize: "11px", fontWeight: 700, color: "#202020", marginTop: "6px", lineHeight: 1.25 }}>
                          {prod.name}
                        </div>
                        <div style={{ fontSize: "10.5px", color: "#6e6659", marginTop: "2px" }}>
                          {money(prod.price)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {customReceipt ? (
            <div
              style={{
                background: "#fbf9f5",
                border: "1px solid #dfd8cd",
                borderRadius: "12px",
                padding: "28px",
                display: "flex",
                flexDirection: "column",
                gap: "12px",
              }}
            >
              <span className="eyebrow" style={{ color: "#166534" }}>CUSTOM REQUEST SAVED</span>
              <h2 style={{ margin: 0, fontFamily: "var(--serif)", fontSize: "1.6rem" }}>
                We&apos;ve received your idea, {customReceipt.name}!
              </h2>
              <p style={{ margin: 0, color: "#524c45", fontSize: "13.5px", lineHeight: 1.6 }}>
                Request ID: <strong>{customReceipt.requestId}</strong>
                <br />
                WhatsApp: <strong>{customReceipt.whatsapp}</strong>
                <br />
                Location: <strong>{customReceipt.location}</strong>
                <br />
                Style: <strong>{customReceipt.category || customCategory}</strong>
              </p>
              <p style={{ margin: 0, color: "#6e6659", fontSize: "13px" }}>
                Our maker has been notified and will reach out on WhatsApp with yarn colours, exact quote &amp; timeline.
              </p>
              <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", marginTop: "8px" }}>
                <a
                  href={`https://wa.me/${String(storeSettings.socialLinks?.whatsapp || storeSettings.supportPhone || "919820012345").replace(/\D/g, "")}?text=${encodeURIComponent(
                    `Hi BabyyGurll! I just submitted Custom Order Request ${customReceipt.requestId} (${customReceipt.category || customCategory}) from ${customReceipt.location}. My name is ${customReceipt.name}.`
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="button button-dark"
                  style={{ textDecoration: "none" }}
                >
                  Message Studio on WhatsApp
                  <Icon name="arrow" size={16} />
                </a>
                <button
                  type="button"
                  className="button button-outline"
                  onClick={() => {
                    setCustomReceipt(null);
                    setCustomNotes("");
                    setCustomRefImage("");
                  }}
                >
                  Submit Another Request
                </button>
              </div>
            </div>
          ) : (
            <form
              className="stack-form"
              onSubmit={(ev) => handleSubmitCustomEnquiry(ev, page === "bouquet" ? "bouquet" : "commission")}
            >
              {page === "bouquet" ? (
                <>
                  <span className="eyebrow">BESPOKE CROCHET STUDIO</span>
                  <h2 style={{ marginTop: 0 }}>Customize &amp; send your order details.</h2>
                  <fieldset className="studio-fieldset">
                    <legend>
                      01 <span>Choose a category</span>
                    </legend>
                    <div className="choice-buttons" role="group" aria-label="Boutique categories">
                      {customStudioCategoryCatalog.map((catObj: any) => {
                        const isSelected = customMainCategory === catObj.name;
                        return (
                          <button
                            type="button"
                            key={catObj.id || catObj.name}
                            aria-pressed={isSelected}
                            className={isSelected ? "selected" : ""}
                            onClick={() => selectCustomStudioCategory(catObj.name)}
                            style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
                          >
                            <span aria-hidden="true">{catObj.icon}</span>
                            <span>{catObj.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>

                  <div className="form-row">
                    <label htmlFor="studio-subcategory-select">
                      <span>02 Style / Piece in {customMainCategory}</span>
                      <select
                        id="studio-subcategory-select"
                        name="customSubcategory"
                        className="field studio-select"
                        value={customSubcategory}
                        onChange={(e) => {
                          const val = e.target.value;
                          setCustomSubcategory(val);
                          setCustomCategory(`${customMainCategory} — ${val}`);
                          if (/rose/i.test(val)) setStudioFlowers("Roses");
                          else if (/tulip/i.test(val)) setStudioFlowers("Tulips");
                          else if (/mixed|bouquet/i.test(val)) setStudioFlowers("A little of both");
                        }}
                      >
                        {(activeCustomCategoryObj?.subcategories || []).map((subName: string) => (
                          <option key={subName} value={subName}>
                            {subName}
                          </option>
                        ))}
                        <option value="Custom Idea (Described in Notes)">
                          Custom Idea (Described in Notes)
                        </option>
                      </select>
                    </label>
                    <label htmlFor="studio-budget-select">
                      <span>Estimated Budget Range</span>
                      <select
                        id="studio-budget-select"
                        name="customBudget"
                        className="field studio-select"
                        value={customBudget}
                        onChange={(e) => setCustomBudget(e.target.value)}
                      >
                        <option>Under ₹1,000</option>
                        <option>₹1,000 – ₹2,500</option>
                        <option>₹2,500 – ₹5,000</option>
                        <option>₹5,000+</option>
                      </select>
                    </label>
                  </div>

                  {customMainCategory === "Flowers & Bouquets" && (
                    <fieldset className="studio-fieldset">
                      <legend>
                        03 <span>Choose your blooms &amp; arrangement</span>
                      </legend>
                      <div className="choice-buttons" style={{ marginBottom: "12px" }}>
                        {["Roses", "Tulips", "A little of both"].map((option) => (
                          <button
                            type="button"
                            aria-pressed={studioFlowers === option}
                            className={studioFlowers === option ? "selected" : ""}
                            key={option}
                            onClick={() => {
                              setStudioFlowers(option);
                              if (option === "Roses") setCustomSubcategory("Crochet Roses");
                              else if (option === "Tulips") setCustomSubcategory("Crochet Tulips");
                              else setCustomSubcategory("Mixed Flower Bouquets");
                            }}
                          >
                            {option}
                          </button>
                        ))}
                      </div>
                      <label htmlFor="studio-size-select">
                        <span>Bouquet size</span>
                        <select
                          id="studio-size-select"
                          name="studioSize"
                          className="field studio-select"
                          value={studioSize}
                          onChange={(event) => setStudioSize(event.target.value)}
                        >
                          <option>Petite · 3 stems (₹1,490)</option>
                          <option>Classic · 5 stems (₹2,290)</option>
                          <option>Abundant · 9 stems (₹3,490)</option>
                        </select>
                      </label>
                    </fieldset>
                  )}

                  <fieldset className="studio-fieldset">
                    <legend>
                      {customMainCategory === "Flowers & Bouquets" ? "04" : "03"} <span>Find your yarn palette</span>
                    </legend>
                    <div className="choice-buttons">
                      {["Ivory & sage", "Butter & cream", "Earthy neutrals", "Pastel rose & lavender", "Custom shades"].map((option) => (
                        <button
                          type="button"
                          aria-pressed={studioPalette === option}
                          className={studioPalette === option ? "selected" : ""}
                          key={option}
                          onClick={() => setStudioPalette(option)}
                        >
                          {option}
                        </button>
                      ))}
                    </div>
                  </fieldset>

                  {customMainCategory === "Flowers & Bouquets" && (
                    <>
                      <div className="studio-total" style={{ marginBottom: "6px" }}>
                        <span>Estimated Bouquet Price</span>
                        <strong>
                          {money(
                            studioSize.startsWith("Petite")
                              ? 1490
                              : studioSize.startsWith("Classic")
                                ? 2290
                                : 3490,
                          )}
                        </strong>
                      </div>
                      <button
                        type="button"
                        className="button button-outline"
                        style={{ marginBottom: "10px" }}
                        onClick={() =>
                          addToBag(
                            {
                              id: 100,
                              name: `Your ${studioFlowers} Bouquet`,
                              category: "Flowers & Bouquets",
                              price: studioSize.startsWith("Petite")
                                ? 1490
                                : studioSize.startsWith("Classic")
                                  ? 2290
                                  : 3490,
                              image:
                                customRefImage ||
                                img(
                                  activeCatalogInspo?.image ||
                                    products.find((p) =>
                                      /bouquet|flower|rose|tulip/i.test(`${p.category} ${p.name}`)
                                    )?.image ||
                                    products[0]?.image
                                ),
                            },
                            1,
                            `${studioPalette} · ${studioSize}`,
                          )
                        }
                      >
                        Quick Add Bouquet to Bag
                      </button>
                    </>
                  )}
                </>
              ) : (
                <>
                  <span className="eyebrow">BESPOKE COMMISSION</span>
                  <h2 style={{ marginTop: 0 }}>Let&apos;s bring it to life.</h2>
                  <fieldset className="studio-fieldset">
                    <legend>
                      01 <span>Select a boutique category</span>
                    </legend>
                    <div className="choice-buttons" role="group" aria-label="Commission categories">
                      {customStudioCategoryCatalog.map((catObj: any) => {
                        const isSelected = customMainCategory === catObj.name;
                        return (
                          <button
                            type="button"
                            key={catObj.id || catObj.name}
                            aria-pressed={isSelected}
                            className={isSelected ? "selected" : ""}
                            onClick={() => selectCustomStudioCategory(catObj.name)}
                            style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
                          >
                            <span aria-hidden="true">{catObj.icon}</span>
                            <span>{catObj.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                </>
              )}

              <div className="form-row">
                <label>
                  Your name *
                  <input
                    required
                    placeholder="e.g. Ananya Das"
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                  />
                </label>
                <label>
                  WhatsApp number *
                  <input
                    type="tel"
                    required
                    placeholder="e.g. +91 98765 43210"
                    value={customWhatsapp}
                    onChange={(e) => setCustomWhatsapp(e.target.value)}
                  />
                </label>
              </div>

              <div className="form-row">
                <label>
                  Your location (City / Area / PIN) *
                  <input
                    required
                    placeholder="e.g. Guwahati, Assam - 781001"
                    value={customLocation}
                    onChange={(e) => setCustomLocation(e.target.value)}
                  />
                </label>
                <label>
                  Email address (Optional)
                  <input
                    type="email"
                    placeholder="For email updates"
                    value={customEmail}
                    onChange={(e) => setCustomEmail(e.target.value)}
                  />
                </label>
              </div>

              {page !== "bouquet" && (
                <div className="form-row">
                  <label htmlFor="commission-category-select">
                    What are you dreaming of? ({customMainCategory})
                    <select
                      id="commission-category-select"
                      name="commissionSubcategory"
                      className="field studio-select"
                      value={customSubcategory}
                      onChange={(e) => {
                        setCustomSubcategory(e.target.value);
                        setCustomCategory(`${customMainCategory} — ${e.target.value}`);
                      }}
                    >
                      {(activeCustomCategoryObj?.subcategories || []).map((subName: string) => (
                        <option key={subName} value={subName}>
                          {subName}
                        </option>
                      ))}
                      <option value="Custom Idea (Described in Notes)">
                        Custom Idea (Described in Notes)
                      </option>
                    </select>
                  </label>
                  <label htmlFor="commission-budget-select">
                    Your budget
                    <select
                      id="commission-budget-select"
                      name="commissionBudget"
                      className="field studio-select"
                      value={customBudget}
                      onChange={(e) => setCustomBudget(e.target.value)}
                    >
                      <option>Under ₹1,000</option>
                      <option>₹1,000 – ₹2,500</option>
                      <option>₹2,500 – ₹5,000</option>
                      <option>₹5,000+</option>
                    </select>
                  </label>
                </div>
              )}

              <label>
                Upload reference / demo photo (Optional)
                <div style={{ display: "flex", alignItems: "center", gap: "10px", marginTop: "6px", flexWrap: "wrap" }}>
                  <input
                    type="file"
                    accept="image/*"
                    style={{ fontSize: "12px" }}
                    onChange={async (ev) => {
                      const file = ev.target.files?.[0];
                      if (!file || !file.type.startsWith("image/")) return;
                      try {
                        const { prepareCompressedImage } = await import("./services/firebaseStorage");
                        const compressed = await prepareCompressedImage(file, { maxSide: 960, quality: 0.78 });
                        setCustomRefImage(compressed.dataUrl);
                        setToast("Reference photo attached!");
                      } catch {
                        setToast("Could not read image file.");
                      }
                    }}
                  />
                  {customRefImage && (
                    <button
                      type="button"
                      onClick={() => setCustomRefImage("")}
                      style={{ fontSize: "11.5px", padding: "4px 10px", borderRadius: "999px", border: "1px solid #fecdd3", background: "#fff1f2", color: "#be123c", cursor: "pointer" }}
                    >
                      Use studio demo photo instead
                    </button>
                  )}
                </div>
              </label>

              <label>
                Colours, inspiration &amp; custom notes
                <textarea
                  rows={3}
                  placeholder="Tell us colours, preferred size, occasion date, or anything special..."
                  value={customNotes}
                  onChange={(e) => setCustomNotes(e.target.value)}
                />
              </label>

              <button
                type="submit"
                disabled={customSubmitting}
                className="button button-dark"
              >
                {customSubmitting ? "Sending to Studio..." : "Send Custom Order Request"}
                <Icon name="arrow" size={17} />
              </button>
              <span className="small-note">
                Saved directly to BabyyGurll Studio — we&apos;ll message you on WhatsApp with yarn previews &amp; exact quote.
              </span>
            </form>
          )}
        </div>
      )}
    </main>
  );

  const aboutPage = (
    <main>
      <section className="about-hero">
        <span className="eyebrow">A SLOWER KIND OF BEAUTIFUL</span>
        <h1>
          Made with intention.
          <br />
          <em>Kept with love.</em>
        </h1>
        <p>
          BabyyGurll is a little world of handmade things, created to bring a little more meaning to
          the everyday.
        </p>
      </section>
      <section className="brand-story">
        <div className="story-image">
          <img src="/images/craft-editorial.png" alt="Our maker at work" />
        </div>
        <div className="story-copy">
          <span className="eyebrow">THE HANDS BEHIND THE BRAND</span>
          <h2>
            Small beginnings.
            <br />
            Endless possibilities.
          </h2>
          <p>
            What began with a hook, a ball of yarn, and a little curiosity became a love for making
            meaningful things. We believe in fewer, better pieces — things with a story, a purpose,
            and a little soul.
          </p>
          <p>
            Each BabyyGurll creation is made slowly, by hand, in Assam, India. Based out of North Lakhimpur,
            our studio crafts every piece with thoughtful materials, careful stitches, and a whole lot of heart.
            No assembly lines.
          </p>
          {link("Find your forever piece", () => shop())}
        </div>
      </section>
      <section className="about-values">
        <div>
          <Icon name="flower" size={28} />
          <h3>Made slowly.</h3>
          <p>Time, care, and intention in every stitch.</p>
        </div>
        <div>
          <Icon name="heart" size={28} />
          <h3>Made meaningfully.</h3>
          <p>Thoughtful pieces for the stories that matter.</p>
        </div>
        <div>
          <Icon name="gift" size={28} />
          <h3>Made for keeping.</h3>
          <p>A little joy, to love for a long time.</p>
        </div>
      </section>
      <NewsletterSection onSubscribe={() => setToast("You’re on the list. Welcome to our world.")} />
    </main>
  );

  const checkoutPage = (
    <main className="section checkout-page">
      {checkoutDone && placedOrder ? (
        <div className="order-confirmed-card">
          <Icon name="check" size={44} />
          <span className="eyebrow">ORDER CONFIRMED & IN THE ATELIER</span>
          <h1>Thank you, {placedOrder.shippingAddress?.recipientName || "thoughtfully"}!</h1>
          <p>
            Your bespoke crochet order <strong>#{placedOrder.orderId}</strong> has been received and
            is assigned to our master hook in North Lakhimpur, Assam.
          </p>
          <div className="order-summary-box">
            <div>
              <span>Order Number</span>
              <strong>#{placedOrder.orderId}</strong>
            </div>
            <div>
              <span>AWB Number</span>
              <strong>{isRealAwbNumber(placedOrder.trackingNumber) ? placedOrder.trackingNumber : "Not assigned yet"}</strong>
            </div>
            <div>
              <span>Assigned Courier</span>
              <strong>{placedOrder.carrier || "Not assigned yet"}</strong>
            </div>
            <div>
              <span>Delivery Destination</span>
              <strong>
                {placedOrder.shippingAddress?.street}, {placedOrder.shippingAddress?.city},{" "}
                {placedOrder.shippingAddress?.state} - {placedOrder.shippingAddress?.zip}
              </strong>
            </div>
            {isRealAwbNumber(placedOrder.trackingNumber) &&
              placedOrder.carrier &&
              !/^not assigned/i.test(String(placedOrder.carrier).trim()) &&
              placedOrder.estimatedDelivery && (
                <div>
                  <span>Estimated Delivery</span>
                  <strong>{placedOrder.estimatedDelivery}</strong>
                </div>
              )}
            <div>
              <span>{placedOrder.paymentMethod === "Cash on Delivery" ? "Total Due on Delivery" : "Total Paid"}</span>
              <strong>
                {money(placedOrder.total)} ({placedOrder.paymentMethod || "Online Payment"})
              </strong>
            </div>
          </div>
          <div style={{ marginTop: 24, display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
            <button
              className="button button-dark"
              onClick={() => {
                setAccountTab("My orders");
                setExpandedAccountOrderId(placedOrder.orderId);
                navigate("account");
              }}
            >
              Track package live
              <Icon name="arrow" size={17} />
            </button>
            <button
              className="button button-light"
              onClick={() => openOrderInvoice(placedOrder)}
            >
              Print / Save Invoice
            </button>
            <button
              className="button button-light"
              onClick={() => {
                setAccountTab("My orders");
                navigate("account");
              }}
            >
              View in My Orders
            </button>
            <button className="button button-light" onClick={() => shop()}>
              Continue shopping
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="page-intro">
            <span className="eyebrow">ALMOST YOURS</span>
            <h1>The finishing touches.</h1>
            <p>Secure checkout. Handcrafted with love in Assam.</p>
          </div>
          <div className="checkout-layout">
            <form
              id="checkout-form"
              className="stack-form"
              onSubmit={handleCheckoutSubmit}
            >
              <h3>01 · Your details</h3>
              <label>
                Email address
                <input
                  type="email"
                  required
                  autoComplete="email"
                  spellCheck={false}
                  value={checkoutEmail}
                  onChange={(e) => setCheckoutEmail(e.target.value)}
                />
              </label>
              <div className="form-row">
                <label>
                  First name
                  <input
                    required
                    autoComplete="given-name"
                    value={checkoutFirstName}
                    onChange={(e) => setCheckoutFirstName(e.target.value)}
                  />
                </label>
                <label>
                  Last name
                  <input
                    required
                    autoComplete="family-name"
                    value={checkoutLastName}
                    onChange={(e) => setCheckoutLastName(e.target.value)}
                  />
                </label>
              </div>
              <h3>02 · A place to call home</h3>
              {(() => {
                const savedAddresses = normalizeSavedAddresses(user?.savedAddresses);
                const hasSavedAddresses = savedAddresses.length > 0;
                const defaultIdx = savedAddresses.findIndex((a) => a.isDefault);
                const activeIdx = Math.max(
                  0,
                  savedAddresses.findIndex((a, idx) => (a._id || String(idx)) === selectedSavedAddressKey),
                );
                const effectiveSavedIdx =
                  selectedSavedAddressKey &&
                  savedAddresses.some((a, idx) => (a._id || String(idx)) === selectedSavedAddressKey)
                    ? activeIdx
                    : defaultIdx >= 0
                      ? defaultIdx
                      : 0;
                const selectedSavedAddr = savedAddresses[effectiveSavedIdx];

                const selectSavedCard = (addr: SavedAddress, key: string) => {
                  setCheckoutAddressMode("saved");
                  setSelectedSavedAddressKey(key);
                  setCheckoutStreet(addr.street || "");
                  setCheckoutCity(addr.city || "North Lakhimpur");
                  setCheckoutPin(addr.zip || "787001");
                  setCheckoutState(addr.state || "Assam");
                  setCheckoutPhone(addr.phone || user?.phone || "");
                };

                const renderAddressInputs = (allowSaveOption: boolean) => (
                  <div style={{ display: "flex", flexDirection: "column", gap: "14px", marginTop: hasSavedAddresses ? "12px" : 0 }}>
                    <label>
                      Street address
                      <input
                        required
                        autoComplete="street-address"
                        value={checkoutStreet}
                        onChange={(e) => setCheckoutStreet(e.target.value)}
                        placeholder="House / Flat / Street / Landmark"
                      />
                    </label>
                    <div className="form-row">
                      <label>
                        City
                        <input
                          required
                          autoComplete="address-level2"
                          value={checkoutCity}
                          onChange={(e) => setCheckoutCity(e.target.value)}
                          placeholder="e.g. North Lakhimpur"
                        />
                      </label>
                      <label>
                        PIN code (6 digits)
                        <input
                          required
                          pattern="[0-9]{6}"
                          maxLength={6}
                          inputMode="numeric"
                          autoComplete="postal-code"
                          value={checkoutPin}
                          onChange={(e) => setCheckoutPin(e.target.value.replace(/[^0-9]/g, ""))}
                          placeholder="787001"
                        />
                      </label>
                    </div>
                    <div className="form-row">
                      <label>
                        State
                        <input
                          required
                          autoComplete="address-level1"
                          value={checkoutState}
                          onChange={(e) => setCheckoutState(e.target.value)}
                        />
                      </label>
                      <label>
                        Country
                        <select defaultValue="India">
                          <option value="India">India</option>
                        </select>
                      </label>
                    </div>
                    <label>
                      Phone number
                      <input
                        type="tel"
                        required
                        autoComplete="tel"
                        placeholder="+91 88223 61549"
                        value={checkoutPhone}
                        onChange={(e) => setCheckoutPhone(e.target.value)}
                      />
                    </label>
                    {allowSaveOption && (
                      <label
                        style={{
                          display: "flex",
                          flexDirection: "row",
                          alignItems: "center",
                          gap: "10px",
                          fontSize: "12.5px",
                          color: "#555047",
                          cursor: "pointer",
                          marginTop: "2px",
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={saveNewCheckoutAddress}
                          onChange={(e) => setSaveNewCheckoutAddress(e.target.checked)}
                          style={{ width: "16px", height: "16px", accentColor: "#202020", cursor: "pointer" }}
                        />
                        <span>
                          {hasSavedAddresses
                            ? "Save this new address to my account"
                            : "Save as my default delivery address for future orders"}
                        </span>
                      </label>
                    )}
                  </div>
                );

                if (!hasSavedAddresses) {
                  return renderAddressInputs(true);
                }

                return (
                  <div style={{ display: "flex", flexDirection: "column", gap: "12px", marginBottom: "8px" }}>
                    {/* Option 1: Saved / Default address */}
                    <div
                      className={`payment-option-card ${checkoutAddressMode === "saved" ? "selected" : ""}`}
                      onClick={() => {
                        if (selectedSavedAddr) {
                          selectSavedCard(
                            selectedSavedAddr,
                            selectedSavedAddr._id || String(effectiveSavedIdx),
                          );
                        }
                      }}
                      style={{
                        padding: "16px 18px",
                        background: checkoutAddressMode === "saved" ? "#fbf9f5" : "#ffffff",
                        border: checkoutAddressMode === "saved" ? "1.5px solid #202020" : "1px solid #e4ddd3",
                        borderRadius: "6px",
                        cursor: "pointer",
                        transition: "all 0.15s ease",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                          <input
                            type="radio"
                            id="checkout-address-saved"
                            name="checkoutAddressOption"
                            value="saved"
                            checked={checkoutAddressMode === "saved"}
                            onChange={() => {
                              if (selectedSavedAddr) {
                                selectSavedCard(
                                  selectedSavedAddr,
                                  selectedSavedAddr._id || String(effectiveSavedIdx),
                                );
                              }
                            }}
                            style={{ accentColor: "#202020", width: "17px", height: "17px", cursor: "pointer" }}
                          />
                          <label
                            htmlFor="checkout-address-saved"
                            style={{ fontWeight: 600, color: "#202020", cursor: "pointer", fontSize: "13.5px" }}
                          >
                            {selectedSavedAddr?.recipientName || user?.name || "Saved Address"}
                          </label>
                        </div>
                        {selectedSavedAddr?.isDefault && (
                          <span
                            style={{
                              fontSize: "11px",
                              fontWeight: 600,
                              color: "#202020",
                              background: "#ede6da",
                              padding: "3px 8px",
                              borderRadius: "999px",
                              letterSpacing: "0.02em",
                            }}
                          >
                            Default
                          </span>
                        )}
                      </div>
                      {selectedSavedAddr && (
                        <div style={{ margin: "6px 0 0 27px", fontSize: "12.5px", color: "#555047", lineHeight: 1.5 }}>
                          <div>
                            {selectedSavedAddr.street}, {selectedSavedAddr.city}, {selectedSavedAddr.state} — {selectedSavedAddr.zip}
                          </div>
                          {selectedSavedAddr.phone && (
                            <div style={{ fontSize: "11.5px", color: "#77736e", marginTop: "2px" }}>
                              {selectedSavedAddr.phone}
                            </div>
                          )}
                        </div>
                      )}
                      {savedAddresses.length > 1 && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          style={{
                            display: "flex",
                            flexWrap: "wrap",
                            gap: "8px",
                            marginTop: "10px",
                            marginLeft: "27px",
                          }}
                        >
                          {savedAddresses.map((addr, idx) => {
                            const addrKey = addr._id || String(idx);
                            const isActive =
                              checkoutAddressMode === "saved" &&
                              (selectedSavedAddr?._id || String(effectiveSavedIdx)) === addrKey;
                            return (
                              <button
                                key={addrKey}
                                type="button"
                                onClick={() => selectSavedCard(addr, addrKey)}
                                style={{
                                  padding: "5px 10px",
                                  borderRadius: "4px",
                                  fontSize: "11.5px",
                                  fontWeight: isActive ? 600 : 500,
                                  cursor: "pointer",
                                  border: isActive ? "1px solid #202020" : "1px solid #dcd7ce",
                                  background: isActive ? "#202020" : "#ffffff",
                                  color: isActive ? "#ffffff" : "#555047",
                                }}
                              >
                                {addr.city || `Address ${idx + 1}`}
                                {addr.isDefault ? " · Default" : ""}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Option 2: Add new address */}
                    <div
                      className={`payment-option-card ${checkoutAddressMode === "new" ? "selected" : ""}`}
                      onClick={() => {
                        if (checkoutAddressMode !== "new") {
                          setCheckoutAddressMode("new");
                          setCheckoutStreet("");
                          setCheckoutCity("");
                          setCheckoutPin("");
                          setCheckoutState("Assam");
                          setCheckoutPhone(user?.phone || "");
                          setSaveNewCheckoutAddress(false);
                        }
                      }}
                      style={{
                        padding: "16px 18px",
                        background: checkoutAddressMode === "new" ? "#fbf9f5" : "#ffffff",
                        border: checkoutAddressMode === "new" ? "1.5px solid #202020" : "1px solid #e4ddd3",
                        borderRadius: "6px",
                        cursor: "pointer",
                        transition: "all 0.15s ease",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                        <input
                          type="radio"
                          id="checkout-address-new"
                          name="checkoutAddressOption"
                          value="new"
                          checked={checkoutAddressMode === "new"}
                          onChange={() => {
                            setCheckoutAddressMode("new");
                            setCheckoutStreet("");
                            setCheckoutCity("");
                            setCheckoutPin("");
                            setCheckoutState("Assam");
                            setCheckoutPhone(user?.phone || "");
                            setSaveNewCheckoutAddress(false);
                          }}
                          style={{ accentColor: "#202020", width: "17px", height: "17px", cursor: "pointer" }}
                        />
                        <label
                          htmlFor="checkout-address-new"
                          style={{ fontWeight: 600, color: "#202020", cursor: "pointer", fontSize: "13.5px" }}
                        >
                          Add new address
                        </label>
                      </div>
                      <p style={{ margin: "4px 0 0 27px", fontSize: "12px", color: "#66615b" }}>
                        Deliver this order to a different address
                      </p>
                      {checkoutAddressMode === "new" && (
                        <div onClick={(e) => e.stopPropagation()}>
                          {renderAddressInputs(true)}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}
              <h3>03 · Delivery Method</h3>
              {(() => {
                const stdOpt = shippingInfo?.options?.standard;
                const expOpt = shippingInfo?.options?.express;
                const stdRate = Math.ceil(Number(stdOpt?.rate ?? (checkoutShippingMethod === "standard" ? shippingInfo?.shippingCost : undefined) ?? 79) || 79);
                const expRate = Math.ceil(Number(expOpt?.rate ?? (checkoutShippingMethod === "express" ? shippingInfo?.shippingCost : undefined) ?? 149) || 149);
                const isStdFree = total >= 2500;
                const fallbackDate = (days: number) =>
                  new Date(Date.now() + days * 24 * 60 * 60 * 1000).toLocaleDateString("en-IN", {
                    timeZone: "Asia/Kolkata",
                    weekday: "short",
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  });
                const stdDate = stdOpt?.expectedDate || fallbackDate(5);
                const expDate = expOpt?.expectedDate || fallbackDate(2);
                return (
                  <div style={{ display: "flex", flexDirection: "column", gap: "12px", marginBottom: "8px" }}>
                    {/* Option 1: Normal Delivery (Xpressbees Surface) */}
                    <div
                      className={`payment-option-card ${checkoutShippingMethod === "standard" ? "selected" : ""}`}
                      onClick={() => setCheckoutShippingMethod("standard")}
                      style={{
                        padding: "16px 18px",
                        background: checkoutShippingMethod === "standard" ? "#fbf9f5" : "#ffffff",
                        border: checkoutShippingMethod === "standard" ? "1.5px solid #202020" : "1px solid #e4ddd3",
                        borderRadius: "6px",
                        cursor: "pointer",
                        transition: "all 0.15s ease",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "6px", gap: "8px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                          <input
                            type="radio"
                            id="delivery-normal"
                            name="deliveryMethod"
                            value="standard"
                            checked={checkoutShippingMethod === "standard"}
                            onChange={() => setCheckoutShippingMethod("standard")}
                            style={{ accentColor: "#202020", width: "17px", height: "17px", cursor: "pointer" }}
                          />
                          <label
                            htmlFor="delivery-normal"
                            style={{ fontWeight: 600, color: "#202020", cursor: "pointer", fontSize: "13.5px" }}
                          >
                            1. Normal Delivery
                          </label>
                        </div>
                        <span style={{ fontWeight: 700, fontSize: "13.5px", color: isStdFree ? "#1e5422" : "#202020", whiteSpace: "nowrap" }}>
                          {calculatingShipping ? "Calculating…" : isStdFree ? "Complimentary" : money(stdRate)}
                        </span>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "6px", margin: "4px 0 0 27px", fontSize: "12px", color: "#66615b" }}>
                        <span>Standard shipping · {stdOpt?.etd || "4-5 Days"}</span>
                        <span style={{ color: "#263B59", fontWeight: 600 }}>
                          Expected by {stdDate}
                        </span>
                      </div>
                    </div>

                    {/* Option 2: Fastest Delivery */}
                    <div
                      className={`payment-option-card ${checkoutShippingMethod === "express" ? "selected" : ""}`}
                      onClick={() => setCheckoutShippingMethod("express")}
                      style={{
                        padding: "16px 18px",
                        background: checkoutShippingMethod === "express" ? "#fbf9f5" : "#ffffff",
                        border: checkoutShippingMethod === "express" ? "1.5px solid #202020" : "1px solid #e4ddd3",
                        borderRadius: "6px",
                        cursor: "pointer",
                        transition: "all 0.15s ease",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "6px", gap: "8px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                          <input
                            type="radio"
                            id="delivery-fastest"
                            name="deliveryMethod"
                            value="express"
                            checked={checkoutShippingMethod === "express"}
                            onChange={() => setCheckoutShippingMethod("express")}
                            style={{ accentColor: "#202020", width: "17px", height: "17px", cursor: "pointer" }}
                          />
                          <label
                            htmlFor="delivery-fastest"
                            style={{ fontWeight: 600, color: "#202020", cursor: "pointer", fontSize: "13.5px" }}
                          >
                            2. Fastest Delivery
                          </label>
                        </div>
                        <span style={{ fontWeight: 700, fontSize: "13.5px", color: "#202020", whiteSpace: "nowrap" }}>
                          {calculatingShipping ? "Calculating…" : money(expRate)}
                        </span>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "6px", margin: "4px 0 0 27px", fontSize: "12px", color: "#66615b" }}>
                        <span>Express shipping · {expOpt?.etd || "2-3 Days"}</span>
                        <span style={{ color: "#1e5422", fontWeight: 600 }}>
                          Expected by {expDate}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })()}

              <h3>04 · Payment</h3>

              {/* Online Payment */}
              <div
                className="payment-option-card selected"
                style={{
                  padding: "16px 18px",
                  background: "#fbf9f5",
                  border: "1.5px solid #202020",
                  borderRadius: "6px",
                  marginBottom: "16px",
                  transition: "all 0.15s ease",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: "6px",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <input
                      type="radio"
                      id="payment-online"
                      name="paymentOption"
                      value="online"
                      checked
                      readOnly
                      style={{ accentColor: "#202020", width: "17px", height: "17px" }}
                    />
                    <label
                      htmlFor="payment-online"
                      style={{ fontWeight: 600, color: "#202020", fontSize: "13.5px" }}
                    >
                      Online Payment
                    </label>
                  </div>
                  <span
                    style={{
                      fontSize: "11px",
                      background: "#edf3ec",
                      color: "#1e5422",
                      padding: "2px 8px",
                      borderRadius: "12px",
                      fontWeight: 500,
                    }}
                  >
                    Direct & Verified
                  </span>
                </div>
                <p
                  style={{
                    fontSize: "12px",
                    color: "#66615b",
                    margin: "4px 0 0 27px",
                    lineHeight: "1.5",
                  }}
                >
                  Pay securely using UPI (Google Pay, PhonePe, Paytm), Debit/Credit Cards, or NetBanking.
                </p>
              </div>

              {orderError && (
                <div className="auth-error-message" role="alert" style={{ marginBottom: "16px" }}>
                  {orderError}
                </div>
              )}

              {(() => {
                const { couponDiscount, grandTotal } = getCheckoutShippingSummary();
                const targetEmail = (checkoutEmail || user?.email || "").trim().toLowerCase();
                const isVerifiedForEmail =
                  checkoutOtpVerified && Boolean(checkoutOtpToken) && checkoutOtpVerifiedEmail === targetEmail;

                const sendCheckoutOtpCode = async () => {
                  if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
                    setCheckoutOtpError("Please enter a valid contact email above before sending an OTP.");
                    return;
                  }
                  setCheckoutOtpError("");
                  setCheckoutEmailFailed(null);
                  setCheckoutOtpSending(true);
                  try {
                    const recipientFullName =
                      [checkoutFirstName, checkoutLastName].filter(Boolean).join(" ") || user?.name || "";
                    const res = await api.sendOtp({
                      email: targetEmail,
                      purpose: "checkout",
                      name: recipientFullName,
                    });
                    setCheckoutOtpSent(true);
                    setCheckoutOtpInput("");
                    setCheckoutOtpCooldown(30);
                    setToast(res.message || `Checkout verification OTP sent to ${targetEmail}`);
                  } catch (err: any) {
                    if (err?.emailFailed) {
                      setCheckoutEmailFailed({
                        message: err.message || "Unable to send verification email. Please contact the seller.",
                        sellerEmail: err.sellerEmail,
                      });
                    } else {
                      setCheckoutOtpError(err.message || "Could not send verification OTP.");
                    }
                  } finally {
                    setCheckoutOtpSending(false);
                  }
                };

                const verifyCheckoutOtpCode = async () => {
                  const cleanOtp = checkoutOtpInput.trim();
                  if (!cleanOtp || cleanOtp.length < 4) {
                    setCheckoutOtpError("Enter the 6-digit code sent to your email.");
                    return;
                  }
                  setCheckoutOtpError("");
                  setCheckoutOtpVerifying(true);
                  try {
                    const res = await api.verifyOtp({
                      email: targetEmail,
                      otp: cleanOtp,
                      purpose: "checkout",
                    });
                    setCheckoutOtpVerified(true);
                    setCheckoutOtpToken(res.verificationToken || "verified");
                    setCheckoutOtpVerifiedEmail(targetEmail);
                    setCheckoutEmailFailed(null);
                    setOrderError("");
                    setToast("Checkout email verified!");
                  } catch (err: any) {
                    setCheckoutOtpError(err.message || "Invalid verification code.");
                  } finally {
                    setCheckoutOtpVerifying(false);
                  }
                };

                return (
                  <>
                    {/* Checkout Email OTP Verification */}
                    <div
                      style={{
                        padding: "16px 18px",
                        background: isVerifiedForEmail ? "#f3f8f2" : "#fbf9f5",
                        border: isVerifiedForEmail ? "1.5px solid #2e6b34" : "1px solid #d5cec5",
                        borderRadius: "6px",
                        marginBottom: "16px",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "8px",
                          marginBottom: "6px",
                          flexWrap: "wrap",
                        }}
                      >
                        <strong style={{ fontSize: "13px", color: "#202020" }}>
                          Email Verification (OTP)
                        </strong>
                        <span
                          style={{
                            fontSize: "11px",
                            padding: "2px 8px",
                            borderRadius: "999px",
                            fontWeight: 600,
                            background: isVerifiedForEmail ? "#dfeedd" : "#ede6da",
                            color: isVerifiedForEmail ? "#1e5422" : "#555047",
                          }}
                        >
                          {isVerifiedForEmail ? "Verified ✓" : "Required before payment"}
                        </span>
                      </div>
                      <p style={{ margin: "0 0 10px", fontSize: "12px", color: "#555047", lineHeight: 1.5 }}>
                        {isVerifiedForEmail
                          ? `Verified for ${targetEmail} — ready for secure payment.`
                          : `Verify ${targetEmail || "your contact email"} with a 6-digit OTP to confirm your order.`}
                      </p>

                      {checkoutEmailFailed && !isVerifiedForEmail ? (
                        <SellerEmailErrorBox
                          message={checkoutEmailFailed.message}
                          sellerEmail={checkoutEmailFailed.sellerEmail}
                          contextSubject="Checkout Email Verification Issue — BabyyGurll Crochet"
                          contextBody={`Hello BabyyGurll Crochet,\n\nI was unable to receive my checkout OTP for ${targetEmail}. Please assist.\n`}
                        />
                      ) : checkoutOtpError ? (
                        <div
                          className="auth-error-message"
                          role="alert"
                          style={{ marginBottom: "10px", fontSize: "12px" }}
                        >
                          {checkoutOtpError}
                        </div>
                      ) : null}

                      {!isVerifiedForEmail && (
                        !checkoutOtpSent ? (
                          <button
                            type="button"
                            className="button button-outline"
                            disabled={checkoutOtpSending || !targetEmail}
                            onClick={sendCheckoutOtpCode}
                            style={{ minHeight: "36px", padding: "7px 14px", fontSize: "12px", gap: "8px" }}
                          >
                            {checkoutOtpSending ? "Sending OTP…" : "Send 6-digit OTP to email"}
                          </button>
                        ) : (
                          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                            <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                              <input
                                type="text"
                                inputMode="numeric"
                                maxLength={6}
                                autoComplete="one-time-code"
                                placeholder="6-digit OTP"
                                value={checkoutOtpInput}
                                onChange={(e) => setCheckoutOtpInput(e.target.value.replace(/[^0-9]/g, ""))}
                                style={{
                                  flex: "1 1 140px",
                                  padding: "9px 12px",
                                  border: "1px solid #dcd7ce",
                                  borderRadius: "4px",
                                  background: "#fff",
                                  fontWeight: 600,
                                  letterSpacing: "3px",
                                  textAlign: "center",
                                }}
                              />
                              <button
                                type="button"
                                className="button button-dark"
                                disabled={checkoutOtpVerifying || checkoutOtpInput.trim().length < 4}
                                onClick={verifyCheckoutOtpCode}
                                style={{ minHeight: "36px", padding: "8px 16px", fontSize: "12px", gap: "8px" }}
                              >
                                {checkoutOtpVerifying ? "Verifying…" : "Verify OTP"}
                              </button>
                            </div>
                            <button
                              type="button"
                              className="switch-login"
                              disabled={checkoutOtpSending || checkoutOtpCooldown > 0}
                              onClick={sendCheckoutOtpCode}
                              style={{ fontSize: "11.5px", alignSelf: "flex-start" }}
                            >
                              {checkoutOtpCooldown > 0
                                ? `Resend OTP in ${checkoutOtpCooldown}s`
                                : "Resend verification OTP"}
                            </button>
                          </div>
                        )
                      )}
                    </div>

                    <div
                      style={{
                        padding: "14px 16px",
                        background: "#fbf9f5",
                        border: "1px solid #d5cec5",
                        borderRadius: "6px",
                        marginBottom: "16px",
                      }}
                    >
                      <label
                        style={{
                          display: "block",
                          fontSize: "12.5px",
                          fontWeight: 600,
                          color: "#202020",
                          marginBottom: "8px",
                        }}
                      >
                        Promo Code
                      </label>
                      {renderPromoCodeBox(couponDiscount)}
                    </div>
                    <button
                      className="button button-dark"
                      disabled={!cart.length || placingOrder || !isVerifiedForEmail}
                      type="submit"
                      style={{ width: "100%", justifyContent: "center" }}
                    >
                      {placingOrder
                        ? "Connecting to secure payment…"
                        : !isVerifiedForEmail
                          ? `Verify Email OTP to Pay — ${money(grandTotal)}`
                          : `Proceed to Pay Online — ${money(grandTotal)}`}
                      <Icon name="arrow" size={17} />
                    </button>
                  </>
                );
              })()}
              <span
                className="small-note"
                style={{ display: "block", textAlign: "center", marginTop: "10px" }}
              >
                All prices include applicable GST · 256-Bit SSL Encrypted Checkout
              </span>
            </form>
            <aside className="checkout-summary">
              <h2>A few lovely things.</h2>
              {cart.map((item, index) => (
                <div className="checkout-item" key={index}>
                  <img src={img(item.product.image)} alt={item.product.name} />
                  <div>
                    <span>{item.product.name}</span>
                    <p>
                      {item.quantity} × {money(item.product.price)}
                    </p>
                  </div>
                  <span>{money(item.product.price * item.quantity)}</span>
                </div>
              ))}
              {(() => {
                const {
                  isExpressShipping,
                  expectedDate: activeExpectedDate,
                  effectiveShipping,
                  couponDiscount,
                  hasFreeShippingCoupon,
                  grandTotal,
                } = getCheckoutShippingSummary();

                return (
                  <>
                    {/* Promo / Coupon Code Input */}
                    <div style={{ marginTop: "14px", paddingBottom: "12px", borderBottom: "1px solid #ded8ce" }}>
                      {renderPromoCodeBox(couponDiscount)}
                    </div>

                    <div className="summary-line">
                      <span>Subtotal (Product price)</span>
                      <span>{money(total)}</span>
                    </div>
                    {couponDiscount > 0 && (
                      <div className="summary-line" style={{ color: "#1e5422" }}>
                        <span>Promo discount ({appliedCoupon?.code})</span>
                        <span>-{money(couponDiscount)}</span>
                      </div>
                    )}
                    <div className="summary-line">
                      <span>
                        {isExpressShipping ? "Fastest Delivery" : "Normal Delivery"}
                      </span>
                      <span>
                        {!total || hasFreeShippingCoupon || (!isExpressShipping && total >= 2500)
                          ? "Complimentary"
                          : calculatingShipping
                            ? "Calculating…"
                            : money(effectiveShipping)}
                      </span>
                    </div>
                    <div className="summary-line">
                      <span>Expected delivery</span>
                      <span style={{ fontWeight: 600, color: "#263B59" }}>
                        {calculatingShipping ? "Checking…" : activeExpectedDate}
                      </span>
                    </div>
                    <div className="summary-line total" style={{ alignItems: "baseline" }}>
                      <span>
                        Total amount{" "}
                        <small style={{ fontSize: "11px", fontWeight: 600, color: "#5f584d" }}>
                          (GST included)
                        </small>
                      </span>
                      <span>{money(grandTotal)}</span>
                    </div>
                    {total > 0 && (() => {
                      const includedGstSum = cart.reduce((sum, item) => {
                        const qty = Math.max(1, Number(item.quantity) || 1);
                        const p = item.product;
                        if (p.gstAmount !== undefined && Number(p.gstAmount) >= 0 && Number(p.basePrice) > 0) {
                          return sum + Number(p.gstAmount) * qty;
                        }
                        const rate = Number(p.gstRate) || (p.price > Math.round(2500 * 1.05) ? 18 : 5);
                        const itemGst = Math.max(0, Math.round(p.price - p.price / (1 + rate / 100)));
                        return sum + itemGst * qty;
                      }, 0);
                      return (
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "11px", color: "#5f584d", marginTop: "6px" }}>
                          <span>Taxes (GST included in product prices)</span>
                          <span>{includedGstSum > 0 ? `Includes ${money(includedGstSum)} GST` : "GST included"}</span>
                        </div>
                      );
                    })()}
                    {(effectiveShipping > 0 || couponDiscount > 0) && total > 0 && (
                      <div className="shipping-calculation-callout">
                        <Icon name="truck" size={16} />
                        <span>
                          {`₹${total} (Product price, GST included)${couponDiscount > 0 ? ` - ₹${couponDiscount} (${appliedCoupon?.code})` : ""} + ₹${effectiveShipping} (Delivery) = ₹${grandTotal} (Total amount)`}
                        </span>
                      </div>
                    )}
                    {!isExpressShipping && total >= 2500 && (
                      <span className="small-note">Complimentary Normal delivery unlocked on orders above ₹2,500.</span>
                    )}
                  </>
                );
              })()}
              <span className="small-note">Handmade in North Lakhimpur, Assam. Wrapped with love.</span>
            </aside>
          </div>
        </>
      )}
    </main>
  );

  const dashboard = (
    <main className="section dashboard-page">
      <div className="page-intro">
        <span className="eyebrow">YOUR OWN LITTLE CORNER</span>
        <h1>Hello, {user?.name || customer || "lovely"}.</h1>
        <p>Your favourite pieces, thoughtful details, and little things to look forward to.</p>
      </div>
      <div className="dashboard-layout">
        <nav className="account-tabs">
          {["Overview", "My orders", "Updates", "Saved addresses", "Account details"].map((tab) => (
            <button
              className={accountTab === tab ? "active" : ""}
              onClick={() => setAccountTab(tab)}
              key={tab}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                <span>{tab}</span>
                {tab === "Updates" && unreadNotifCount > 0 && (
                  <span
                    style={{
                      fontSize: "10px",
                      fontWeight: 700,
                      padding: "1px 7px",
                      borderRadius: "999px",
                      background: "#202020",
                      color: "#ffffff",
                    }}
                  >
                    {unreadNotifCount}
                  </span>
                )}
              </span>
              <Icon name="arrow" size={15} />
            </button>
          ))}
          {Boolean(user?.isAdmin) && (
            <button
              onClick={openAdminPortal}
              style={{
                background: "#0F172A",
                color: "#FFFFFF",
                fontWeight: 600,
                borderRadius: "8px",
                margin: "4px 0",
              }}
            >
              ⚙️ Studio Admin Portal
              <Icon name="arrow" size={15} />
            </button>
          )}
          <button onClick={() => navigate("wishlist")}>
            My wishlist ({wishlist.length})
            <Icon name="heart" size={15} />
          </button>
          <button
            onClick={() => {
              setUser(null);
              setCustomer("");
              localStorage.removeItem("bgc_auth_user_v2");
              localStorage.removeItem("bgc_auth_token_v2");
              clearAdminSession();
              try {
                localStorage.removeItem("bgc_admin_open");
                sessionStorage.removeItem("bgc_admin_open");
              } catch {}
              import("./services/firebaseAuth")
                .then((m) => m.signOutFirebaseSession())
                .catch(() => {});
              navigate("home");
              setToast("You have been signed out.");
            }}
          >
            Sign out
          </button>
        </nav>
        <div className="dashboard-content">
          {accountTab === "Overview" ? (
            <>
              <span className="eyebrow">MAKE YOURSELF AT HOME</span>
              <h2>Good things take time.</h2>
              <p>Welcome to BabyyGurll. Your handmade crochet journey continues here.</p>
              <div className="dashboard-boxes">
                <button onClick={() => setAccountTab("My orders")}>
                  <Icon name="bag" size={25} />
                  <h3>Your orders</h3>
                  <p>
                    {userOrders.length > 0
                      ? `${userOrders.length} order${userOrders.length > 1 ? "s" : ""} placed.`
                      : "No orders yet. Your next favourite awaits."}
                  </p>
                </button>
                <button onClick={() => setAccountTab("Updates")}>
                  <Icon name="truck" size={25} />
                  <h3>Order &amp; studio updates</h3>
                  <p>
                    {unreadNotifCount > 0
                      ? `${unreadNotifCount} unread update${unreadNotifCount > 1 ? "s" : ""} waiting for you.`
                      : userNotifications.length > 0
                        ? `${userNotifications.length} recent update${userNotifications.length > 1 ? "s" : ""}.`
                        : "Live order status & studio news."}
                  </p>
                </button>
                <button onClick={() => navigate("wishlist")}>
                  <Icon name="heart" size={25} />
                  <h3>Your little loves</h3>
                  <p>{wishlist.length} pieces saved for another day.</p>
                </button>
              </div>

              {userNotifications.length > 0 && (
                <div style={{ marginTop: "26px" }}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      marginBottom: "10px",
                    }}
                  >
                    <span className="eyebrow" style={{ margin: 0 }}>
                      LATEST UPDATES
                    </span>
                    <button
                      type="button"
                      className="switch-login"
                      style={{ fontSize: "12px" }}
                      onClick={() => setAccountTab("Updates")}
                    >
                      View all updates →
                    </button>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                    {userNotifications.slice(0, 3).map((notif: any, idx: number) => (
                      <div
                        key={notif._id || idx}
                        style={{
                          padding: "12px 14px",
                          background: notif.isRead ? "#ffffff" : "#fbf9f5",
                          border: notif.isRead ? "1px solid #e4ddd3" : "1.5px solid #202020",
                          borderRadius: "6px",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "flex-start",
                          gap: "12px",
                          flexWrap: "wrap",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "flex-start", gap: "10px" }}>
                          <img
                            src="/app-icon.png"
                            alt="BabyyGurll"
                            style={{ width: "32px", height: "32px", borderRadius: "8px", border: "1px solid #e4ddd3", flexShrink: 0, objectFit: "cover" }}
                          />
                          <div>
                            <strong style={{ fontSize: "13px", color: "#202020", display: "block" }}>
                              {notif.title}
                            </strong>
                            <p style={{ margin: "3px 0 0", fontSize: "12px", color: "#555047" }}>
                              {notif.message}
                            </p>
                          </div>
                        </div>
                        <span style={{ fontSize: "11px", color: "#77736e", whiteSpace: "nowrap" }}>
                          {formatIstDateTime(notif.createdAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : accountTab === "Updates" ? (
            <div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "10px",
                  marginBottom: "16px",
                }}
              >
                <div>
                  <span className="eyebrow">ORDER ALERTS &amp; STUDIO NEWS</span>
                  <h2 style={{ margin: "4px 0 0" }}>Your updates.</h2>
                </div>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="button button-outline"
                    style={{ minHeight: "34px", height: "34px", padding: "0 14px", fontSize: "11.5px", gap: "6px" }}
                    onClick={() => refreshCustomerNotifications(user?.email)}
                    disabled={loadingNotifications}
                  >
                    {loadingNotifications ? "Refreshing…" : "Refresh"}
                  </button>
                  {unreadNotifCount > 0 && (
                    <button
                      type="button"
                      className="button button-dark"
                      style={{ minHeight: "34px", height: "34px", padding: "0 14px", fontSize: "11.5px", gap: "6px" }}
                      onClick={async () => {
                        if (!user?.email) return;
                        try {
                          await api.markAllNotificationsRead({ userEmail: user.email });
                          setUserNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
                          setUnreadNotifCount(0);
                          setToast("All updates marked as read.");
                        } catch (_) {}
                      }}
                    >
                      Mark all read
                    </button>
                  )}
                </div>
              </div>

              {loadingNotifications && userNotifications.length === 0 ? (
                <div style={{ padding: "32px 0", textAlign: "center", color: "#66615b" }}>
                  Loading your updates…
                </div>
              ) : userNotifications.length > 0 ? (
                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                  {userNotifications.map((notif: any, idx: number) => {
                    const orderIdRef = notif?.data?.orderId;
                    const typeLabel =
                      notif.type === "shipping"
                        ? "Shipping"
                        : notif.type === "order"
                          ? "Order Update"
                          : "Studio Update";
                    return (
                      <div
                        key={notif._id || idx}
                        style={{
                          padding: "14px 16px",
                          background: notif.isRead ? "#ffffff" : "#fbf9f5",
                          border: notif.isRead ? "1px solid #e4ddd3" : "1.5px solid #202020",
                          borderRadius: "6px",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: "10px",
                            flexWrap: "wrap",
                            marginBottom: "6px",
                          }}
                        >
                          <div style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                            {!notif.isRead && (
                              <span
                                style={{
                                  width: "8px",
                                  height: "8px",
                                  borderRadius: "50%",
                                  background: "#202020",
                                  display: "inline-block",
                                }}
                              />
                            )}
                            <span
                              style={{
                                fontSize: "10.5px",
                                fontWeight: 700,
                                textTransform: "uppercase",
                                letterSpacing: "0.05em",
                                padding: "2px 8px",
                                borderRadius: "999px",
                                background: "#ede6da",
                                color: "#202020",
                              }}
                            >
                              {typeLabel}
                            </span>
                          </div>
                          <span style={{ fontSize: "11.5px", color: "#77736e" }}>
                            {formatIstDateTime(notif.createdAt)}
                          </span>
                        </div>
                        <div style={{ display: "flex", alignItems: "flex-start", gap: "10px" }}>
                          <img
                            src="/app-icon.png"
                            alt="BabyyGurll"
                            style={{ width: "36px", height: "36px", borderRadius: "8px", border: "1px solid #e4ddd3", flexShrink: 0, objectFit: "cover" }}
                          />
                          <div style={{ flex: 1 }}>
                            <strong style={{ display: "block", fontSize: "14px", color: "#202020" }}>
                              {notif.title}
                            </strong>
                            <p style={{ margin: "5px 0 0", fontSize: "13px", lineHeight: 1.55, color: "#555047" }}>
                              {notif.message}
                            </p>
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: "10px", marginTop: "10px", flexWrap: "wrap" }}>
                          {orderIdRef && (
                            <button
                              type="button"
                              className="button button-dark"
                              style={{ minHeight: "32px", height: "32px", padding: "0 12px", fontSize: "11.5px", gap: "6px" }}
                              onClick={() => {
                                setAccountTab("My orders");
                                setExpandedAccountOrderId(String(orderIdRef));
                              }}
                            >
                              View Order #{orderIdRef}
                            </button>
                          )}
                          {!notif.isRead && notif._id && (
                            <button
                              type="button"
                              className="button button-outline"
                              style={{ minHeight: "32px", height: "32px", padding: "0 12px", fontSize: "11.5px", gap: "6px" }}
                              onClick={async () => {
                                try {
                                  await api.markNotificationRead(notif._id);
                                  setUserNotifications((prev) =>
                                    prev.map((item) =>
                                      item._id === notif._id ? { ...item, isRead: true } : item,
                                    ),
                                  );
                                  setUnreadNotifCount((c) => Math.max(0, c - 1));
                                } catch (_) {}
                              }}
                            >
                              Mark read
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="empty-state">
                  <Icon name="truck" size={32} />
                  <h2>All caught up.</h2>
                  <p>Order updates, courier pickup alerts, and studio announcements will appear here.</p>
                </div>
              )}
            </div>
          ) : accountTab === "My orders" ? (
            loadingOrders ? (
              <div style={{ padding: "40px 0", textAlign: "center", color: "#66615b" }}>
                <p>Loading your orders…</p>
              </div>
            ) : userOrders.length > 0 ? (
              <div className="account-orders-list">
                {userOrders.map((ord: any) => {
                  const statusMeta = getOrderStatusDisplay(ord);
                  const orderKey = String(ord.orderId || ord._id || "");
                  const isExpanded = expandedAccountOrderId === orderKey;
                  const refreshInlineOrder = async () => {
                    if (!ord.orderId) return;
                    setRefreshingAccountTrackId(orderKey);
                    try {
                      const freshRes = await api.getOrderById(ord.orderId);
                      const fresh = freshRes?.data || freshRes;
                      if (fresh && fresh.orderId) {
                        setUserOrders((prev) =>
                          prev.map((item) =>
                            item.orderId === fresh.orderId ? fresh : item,
                          ),
                        );
                      }
                    } catch (_) {
                    } finally {
                      setRefreshingAccountTrackId(null);
                    }
                  };
                  return (
                  <div className="account-order-card" key={orderKey}>
                    <div className="account-order-header">
                      <div>
                        <span className="account-order-id">Order #{ord.orderId}</span>
                        <span className="account-order-date">
                          {ord.dateFormatted ||
                            (ord.createdAt ? new Date(ord.createdAt).toLocaleDateString("en-IN") : "")}
                        </span>
                      </div>
                      <span
                        className="account-order-badge"
                        style={
                          statusMeta.isCancelled
                            ? { background: "#fff1f2", color: "#be123c", border: "1px solid #fecdd3" }
                            : undefined
                        }
                      >
                        {statusMeta.label}
                      </span>
                    </div>
                    <div className="account-order-items">
                      {(ord.items || []).map((it: any, idx: number) => (
                        <div className="account-order-item" key={idx}>
                          <img src={img(it.image)} alt={it.name} />
                          <div className="account-order-item-info">
                            <div className="account-order-item-name">{it.name}</div>
                            <div className="account-order-item-meta">
                              <span style={{ fontWeight: 600, color: "#6e6659" }}>
                                {it.itemNumber || it.sku || `ITEM-${(idx + 1).toString().padStart(3, "0")}`}
                              </span>
                              {" · "}{it.color} · Qty: {it.quantity} · {money(it.price)}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="account-order-footer" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
                      {(() => {
                        const shipLabels = getOrderShippingLabels(ord);
                        return (
                          <div>
                            <span className="account-order-tracking" style={{ display: "block" }}>
                              {statusMeta.isCancelled
                                ? `Order cancelled${ord.cancelledAt ? ` · ${ord.cancelledAt}` : ""}`
                                : `Courier: ${shipLabels.courier} · AWB: ${shipLabels.awb}`}
                            </span>
                            <span className="account-order-total" style={{ display: "block", marginTop: "2px" }}>
                              Total: {money(ord.total || ord.totals?.total || ord.totalAmount || 0)}
                            </span>
                          </div>
                        );
                      })()}
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        {statusMeta.canCancel && (
                          <button
                            type="button"
                            onClick={() => {
                              setCancelModalOrder(ord);
                              setCancelReasonInput("");
                            }}
                            style={{
                              minHeight: "34px",
                              height: "34px",
                              padding: "0 14px",
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              gap: "6px",
                              fontSize: "11.5px",
                              fontWeight: 600,
                              borderRadius: "3px",
                              border: "1px solid #fecdd3",
                              background: "#fff1f2",
                              color: "#be123c",
                              cursor: "pointer",
                              whiteSpace: "nowrap",
                            }}
                          >
                            Cancel Order
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openOrderInvoice(ord)}
                          style={{
                            minHeight: "34px",
                            height: "34px",
                            padding: "0 12px",
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: "5px",
                            fontSize: "11.5px",
                            fontWeight: 600,
                            borderRadius: "3px",
                            border: "1px solid #d5cec5",
                            background: "#fbf9f5",
                            color: "#202020",
                            cursor: "pointer",
                            whiteSpace: "nowrap",
                          }}
                        >
                          Invoice
                        </button>
                        {!statusMeta.isCancelled && (
                          <button
                            type="button"
                            className={isExpanded ? "button button-outline" : "button button-dark"}
                            style={{
                              minHeight: "34px",
                              height: "34px",
                              padding: "0 14px",
                              fontSize: "11.5px",
                              fontWeight: 500,
                              gap: "8px",
                              borderRadius: "3px",
                              whiteSpace: "nowrap",
                            }}
                            onClick={() => {
                              if (isExpanded) {
                                setExpandedAccountOrderId(null);
                              } else {
                                setExpandedAccountOrderId(orderKey);
                                refreshInlineOrder();
                              }
                            }}
                          >
                            {isExpanded ? "Hide tracking" : "Track package live"}
                            <Icon name={isExpanded ? "close" : "arrow"} size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                    {isExpanded && !statusMeta.isCancelled && (
                      <ShiprocketTransitPanel
                        order={ord}
                        showHorizontalSteps={true}
                        onRefresh={refreshInlineOrder}
                        refreshing={refreshingAccountTrackId === orderKey}
                      />
                    )}
                  </div>
                  );
                })}
              </div>
            ) : (
              <div className="empty-state">
                <Icon name="bag" size={32} />
                <h2>A story waiting to begin.</h2>
                <p>You haven’t placed any orders yet.</p>
                <button className="button button-dark" onClick={() => shop()}>
                  Find something lovely
                  <Icon name="arrow" size={17} />
                </button>
              </div>
            )
          ) : accountTab === "Saved addresses" ? (
            (() => {
              const savedAddresses = normalizeSavedAddresses(user?.savedAddresses);
              const hasSaved = savedAddresses.length > 0;
              const persistAddresses = (list: SavedAddress[]) => {
                if (!user) return;
                const normalized = normalizeSavedAddresses(list);
                const updatedUser = { ...user, savedAddresses: normalized };
                setUser(updatedUser);
                try {
                  localStorage.setItem("bgc_auth_user_v2", JSON.stringify(updatedUser));
                } catch {}
              };

              return (
                <div>
                  {hasSaved && (
                    <div style={{ marginBottom: showNewAddressForm ? 28 : 12 }}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "12px",
                          flexWrap: "wrap",
                        }}
                      >
                        <span className="eyebrow">
                          YOUR SAVED ADDRESS{savedAddresses.length > 1 ? "ES" : ""}
                        </span>
                        <button
                          type="button"
                          className="button button-outline"
                          style={{ minHeight: "36px", padding: "7px 14px", fontSize: "12px", gap: "8px" }}
                          onClick={() => setShowNewAddressForm((v) => !v)}
                        >
                          {showNewAddressForm ? "Cancel" : "+ Add new address"}
                        </button>
                      </div>
                      {savedAddresses.map((addr, idx) => {
                        const cardId = addr._id || String(idx);
                        const isBusy = addressActionId === cardId;
                        return (
                          <div
                            key={cardId}
                            style={{
                              padding: "14px 16px",
                              border: addr.isDefault ? "1.5px solid #202020" : "1px solid #e4ddd3",
                              borderRadius: "6px",
                              background: "#fff",
                              marginTop: "10px",
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "flex-start",
                              gap: "14px",
                              flexWrap: "wrap",
                            }}
                          >
                            <div>
                              <strong style={{ display: "inline-flex", alignItems: "center", gap: "8px", color: "#202020", fontSize: "13px" }}>
                                <span>{addr.recipientName}</span>
                                {addr.isDefault && (
                                  <span
                                    style={{
                                      fontSize: "11px",
                                      fontWeight: 600,
                                      background: "#ede6da",
                                      color: "#202020",
                                      padding: "2px 8px",
                                      borderRadius: "999px",
                                    }}
                                  >
                                    Default
                                  </span>
                                )}
                              </strong>
                              <p style={{ margin: "4px 0", fontSize: "12.5px", color: "#555047" }}>
                                {addr.street}, {addr.city}, {addr.state} - {addr.zip}
                              </p>
                              <span style={{ fontSize: "11.5px", color: "#77736e" }}>{addr.phone}</span>
                            </div>
                            <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                              {!addr.isDefault && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={async () => {
                                    if (!user?.email) return;
                                    setAddressActionId(cardId);
                                    try {
                                      if (addr._id) {
                                        const res = await api.setDefaultAddress(user.email, addr._id);
                                        const list = res?.data || res?.savedAddresses;
                                        if (Array.isArray(list)) {
                                          persistAddresses(list);
                                        } else {
                                          persistAddresses(
                                            savedAddresses.map((a, i) => ({ ...a, isDefault: i === idx })),
                                          );
                                        }
                                      } else {
                                        persistAddresses(
                                          savedAddresses.map((a, i) => ({ ...a, isDefault: i === idx })),
                                        );
                                      }
                                      setToast("Default address updated!");
                                    } catch (e: any) {
                                      setToast(e?.message || "Could not update default address");
                                    } finally {
                                      setAddressActionId(null);
                                    }
                                  }}
                                  style={{
                                    padding: "6px 10px",
                                    fontSize: "11.5px",
                                    borderRadius: "4px",
                                    border: "1px solid #dcd7ce",
                                    background: "#faf9f5",
                                    color: "#202020",
                                    cursor: "pointer",
                                  }}
                                >
                                  Set as default
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={async () => {
                                  if (!user?.email) return;
                                  setAddressActionId(cardId);
                                  try {
                                    if (addr._id) {
                                      const res = await api.deleteAddress(user.email, addr._id);
                                      const list = res?.data || res?.savedAddresses;
                                      if (Array.isArray(list)) {
                                        persistAddresses(list);
                                      } else {
                                        persistAddresses(savedAddresses.filter((_, i) => i !== idx));
                                      }
                                    } else {
                                      persistAddresses(savedAddresses.filter((_, i) => i !== idx));
                                    }
                                    setToast("Address removed");
                                  } catch (e: any) {
                                    setToast(e?.message || "Could not remove address");
                                  } finally {
                                    setAddressActionId(null);
                                  }
                                }}
                                style={{
                                  padding: "6px 10px",
                                  fontSize: "11.5px",
                                  borderRadius: "4px",
                                  border: "1px solid #e7d1cf",
                                  background: "#fff",
                                  color: "#9a342a",
                                  cursor: "pointer",
                                }}
                              >
                                Remove
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {(!hasSaved || showNewAddressForm) && (
                    <form
                      className="stack-form"
                      onSubmit={async (event) => {
                        event.preventDefault();
                        if (!user?.email) return;
                        const formEl = event.currentTarget;
                        const data = new FormData(formEl);
                        const makeDefault = hasSaved ? Boolean(data.get("makeDefault")) : true;
                        const newAddr: SavedAddress = {
                          recipientName: String(data.get("name")),
                          phone: String(data.get("phone")),
                          street: String(data.get("street")),
                          city: String(data.get("city")),
                          state: String(data.get("state") || "Assam"),
                          zip: String(data.get("zip")),
                          country: "India",
                          isDefault: makeDefault,
                        };
                        try {
                          const res = await api.addAddress(user.email, newAddr);
                          const returnedList = Array.isArray(res?.data)
                            ? res.data
                            : Array.isArray(res?.savedAddresses)
                              ? res.savedAddresses
                              : [
                                  ...savedAddresses.map((a) =>
                                    makeDefault ? { ...a, isDefault: false } : a,
                                  ),
                                  newAddr,
                                ];
                          persistAddresses(returnedList);
                          setAddressSaved(true);
                          setShowNewAddressForm(false);
                          formEl.reset();
                          setToast("Address saved successfully!");
                        } catch (e: any) {
                          setToast(e.message || "Could not save address");
                        }
                      }}
                    >
                      <h2>A place for lovely things.</h2>
                      <label>
                        Full name
                        <input
                          name="name"
                          defaultValue={user?.name || customer}
                          required
                          autoComplete="name"
                        />
                      </label>
                      <label>
                        Street address
                        <input name="street" required autoComplete="street-address" />
                      </label>
                      <div className="form-row">
                        <label>
                          City
                          <input
                            name="city"
                            defaultValue="North Lakhimpur"
                            required
                            autoComplete="address-level2"
                          />
                        </label>
                        <label>
                          PIN code
                          <input
                            name="zip"
                            pattern="[0-9]{6}"
                            inputMode="numeric"
                            defaultValue="787001"
                            required
                            autoComplete="postal-code"
                          />
                        </label>
                      </div>
                      <div className="form-row">
                        <label>
                          State
                          <input name="state" defaultValue="Assam" required autoComplete="address-level1" />
                        </label>
                        <label>
                          Phone number
                          <input
                            name="phone"
                            type="tel"
                            defaultValue={user?.phone || ""}
                            required
                            autoComplete="tel"
                          />
                        </label>
                      </div>
                      {hasSaved && (
                        <label
                          style={{
                            display: "flex",
                            flexDirection: "row",
                            alignItems: "center",
                            gap: "10px",
                            fontSize: "12.5px",
                            color: "#555047",
                            cursor: "pointer",
                          }}
                        >
                          <input
                            type="checkbox"
                            name="makeDefault"
                            style={{ width: "16px", height: "16px", accentColor: "#202020", cursor: "pointer" }}
                          />
                          <span>Set as my default delivery address</span>
                        </label>
                      )}
                      <button className="button button-dark" type="submit">
                        Save delivery address
                        <Icon name="arrow" size={17} />
                      </button>
                    </form>
                  )}
                </div>
              );
            })()
          ) : (
            <div className="stack-form">
              <h2>The little details.</h2>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "14px",
                  background: "#fcfbf8",
                  border: "1px solid #e4ddd3",
                  borderRadius: "6px",
                  padding: "18px 20px",
                }}
              >
                <div>
                  <span style={{ fontSize: "11px", color: "#77736e", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                    Full Name
                  </span>
                  <p style={{ margin: "3px 0 0", fontWeight: 500, color: "#202020", fontSize: "14px" }}>
                    {user?.name || customer || "Valued Customer"}
                  </p>
                </div>
                <div>
                  <span style={{ fontSize: "11px", color: "#77736e", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                    Email Address
                  </span>
                  <p style={{ margin: "3px 0 0", fontWeight: 500, color: "#202020", fontSize: "14px" }}>
                    {user?.email || "Not signed in"}
                  </p>
                </div>
                <div>
                  <span style={{ fontSize: "11px", color: "#77736e", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                    Phone Number
                  </span>
                  <p style={{ margin: "3px 0 0", fontWeight: 500, color: "#202020", fontSize: "14px" }}>
                    {user?.phone || "Not set"}
                  </p>
                </div>
                <div>
                  <span style={{ fontSize: "11px", color: "#77736e", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                    Member Tier
                  </span>
                  <p style={{ margin: "3px 0 0", fontWeight: 500, color: "#202020", fontSize: "14px" }}>
                    {user?.memberTier || "VIP Collector Club"}
                  </p>
                </div>
                <div>
                  <span style={{ fontSize: "11px", color: "#77736e", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                    Member Since
                  </span>
                  <p style={{ margin: "3px 0 0", fontWeight: 500, color: "#202020", fontSize: "14px" }}>
                    {user?.memberSince || "November 2026"}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </main>
  );

  const simplePage = (
    <main className="section simple-page">
      {page === "contact" ? (
        <>
          <div className="page-intro">
            <span className="eyebrow">LET’S MAKE A CONNECTION</span>
            <h1>A little hello.</h1>
            <p>Questions, ideas, or just a kind word. We’d love to hear from you.</p>
          </div>
          <div className="contact-layout">
            <div>
              <h2>
                Good conversations
                <br />
                start with hello.
              </h2>
              <p>
                For questions about our pieces, custom creations, or an existing order, drop us a
                note.
              </p>
              <a className="text-link" href="mailto:babygurlcrochet@gmail.com">
                babygurlcrochet@gmail.com
                <Icon name="arrow" size={17} />
              </a>
              <p className="small-note">
                Studio: North Lakhimpur, Assam 787001, India
                <br />
                Monday – Saturday · 9am – 7pm IST
                <br />
                We usually respond within 1 working day.
              </p>
            </div>
            <form
              className="stack-form"
              onSubmit={async (event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const data = new FormData(form);
                try {
                  const res = await api.sendContactMessage({
                    name: String(data.get("name") || "").trim(),
                    email: String(data.get("email") || "").trim(),
                    topic: String(data.get("topic") || "").trim(),
                    message: String(data.get("message") || "").trim(),
                  });
                  form.reset();
                  setToast(res.message || "Your message has been sent to babygurlcrochet@gmail.com!");
                } catch (err: any) {
                  setToast(err.message || "Could not send message right now.");
                }
              }}
            >
              <label>
                Your name
                <input name="name" required />
              </label>
              <label>
                Email address
                <input type="email" name="email" required />
              </label>
              <label>
                What’s on your mind?
                <select name="topic">
                  <option>A little question</option>
                  <option>My order</option>
                  <option>A custom creation</option>
                  <option>Collaborations</option>
                </select>
              </label>
              <label>
                Your message
                <textarea name="message" rows={5} required />
              </label>
              <button className="button button-dark" type="submit">
                Send your message
                <Icon name="arrow" size={17} />
              </button>
              <span className="small-note">Messages go directly to babygurlcrochet@gmail.com.</span>
            </form>
          </div>
        </>
      ) : page === "tracking" ? (
        <div className="tracking-form">
          <span className="eyebrow">GOOD THINGS ARE ON THEIR WAY</span>
          <h1>Follow your little joy.</h1>
          <p>Enter your order email (and optional order number) — we’ll send a 6-digit OTP to verify and unlock live tracking.</p>
          <form className="stack-form" onSubmit={handleTrackSubmit} autoComplete="off">
            <label>
              Order number (optional)
              <div
                style={{
                  display: "flex",
                  alignItems: "stretch",
                  width: "100%",
                  border: "1px solid #dcd7ce",
                  background: "transparent",
                  borderRadius: "3px",
                  overflow: "hidden",
                  minHeight: "43px",
                }}
              >
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    padding: "0 11px 0 13px",
                    background: "#f2ede4",
                    borderRight: "1px solid #dcd7ce",
                    color: "#202020",
                    fontSize: "12px",
                    fontWeight: 700,
                    letterSpacing: "0.02em",
                    userSelect: "none",
                    whiteSpace: "nowrap",
                    flexShrink: 0,
                  }}
                >
                  BGC-ORD-
                </span>
                <input
                  name="trackingOrderSuffix"
                  autoComplete="off"
                  inputMode="numeric"
                  maxLength={13}
                  placeholder="261208-51844"
                  disabled={trackOtpSent}
                  value={stripOrderPrefix(trackOrderNumber)}
                  onChange={(e) => {
                    setTrackOrderNumber(formatTrackingSuffix(e.target.value, trackOrderNumber));
                    setTrackOtpSent(false);
                    setTrackOtpInput("");
                    setTrackVerifiedEmail("");
                    setTracking(false);
                    setTrackedOrder(null);
                  }}
                  style={{
                    border: "none",
                    margin: 0,
                    padding: "11px 12px",
                    flex: 1,
                    minWidth: 0,
                    minHeight: "41px",
                    background: "transparent",
                    outline: "none",
                  }}
                />
              </div>
            </label>
            <label>
              Email address *
              <input
                type="email"
                name="trackingCustomerEmail"
                autoComplete="off"
                placeholder="e.g. you@example.com"
                disabled={trackOtpSent}
                required
                value={trackEmail}
                onChange={(e) => {
                  setTrackEmail(e.target.value);
                  setTrackOtpSent(false);
                  setTrackOtpInput("");
                  setTrackVerifiedEmail("");
                  setTracking(false);
                  setTrackedOrder(null);
                }}
              />
            </label>

            {trackOtpSent && (
              <>
                <div
                  style={{
                    padding: "12px 14px",
                    background: "#fbf9f5",
                    border: "1px solid #e4ddd3",
                    borderRadius: "6px",
                    fontSize: "12.5px",
                    color: "#555047",
                  }}
                >
                  6-digit verification code sent to <strong style={{ color: "#202020" }}>{trackEmail.trim().toLowerCase()}</strong>.
                </div>
                <label>
                  6-digit verification code (OTP)
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    autoComplete="one-time-code"
                    placeholder="Enter 6-digit OTP"
                    required
                    value={trackOtpInput}
                    onChange={(e) => setTrackOtpInput(e.target.value.replace(/[^0-9]/g, ""))}
                    style={{ letterSpacing: "4px", fontWeight: 600, textAlign: "center" }}
                  />
                </label>
              </>
            )}

            <button className="button button-dark" type="submit" disabled={trackingLoading}>
              {trackingLoading
                ? trackOtpSent
                  ? "Verifying OTP & locating order…"
                  : "Checking order & sending OTP…"
                : trackOtpSent
                  ? "Verify OTP & track order"
                  : "Send tracking OTP"}
              <Icon name="arrow" size={17} />
            </button>

            {trackOtpSent && (
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "8px",
                }}
              >
                <button
                  type="button"
                  className="switch-login"
                  style={{ fontSize: "12px" }}
                  onClick={() => {
                    setTrackOtpSent(false);
                    setTrackOtpInput("");
                    setTrackEmailFailed(null);
                    setTrackError("");
                  }}
                >
                  ← Change order or email
                </button>
                <button
                  type="button"
                  className="switch-login"
                  disabled={trackingLoading || trackOtpCooldown > 0}
                  style={{ fontSize: "12px" }}
                  onClick={async () => {
                    const cleanEmail = trackEmail.trim().toLowerCase();
                    const cleanOrderNo = formatFullOrderId(trackOrderNumber.trim());
                    setTrackError("");
                    setTrackEmailFailed(null);
                    try {
                      const res = await api.sendOtp({
                        email: cleanEmail,
                        purpose: "tracking",
                        orderId: cleanOrderNo,
                      });
                      setTrackOtpCooldown(30);
                      setToast(res.message || "A new tracking OTP has been sent!");
                    } catch (e: any) {
                      if (e?.emailFailed) {
                        setTrackEmailFailed({
                          message: e.message || "Unable to send email. Please contact the seller.",
                          sellerEmail: e.sellerEmail,
                        });
                      } else {
                        setTrackError(e.message || "Could not resend tracking OTP");
                      }
                    }
                  }}
                >
                  {trackOtpCooldown > 0 ? `Resend OTP in ${trackOtpCooldown}s` : "Resend tracking OTP"}
                </button>
              </div>
            )}
          </form>

          {trackEmailFailed ? (
            <div style={{ marginTop: "18px" }}>
              <SellerEmailErrorBox
                message={trackEmailFailed.message}
                sellerEmail={trackEmailFailed.sellerEmail}
                contextSubject={`Order Tracking OTP Issue${trackOrderNumber ? ` (#${formatFullOrderId(trackOrderNumber)})` : ""}`}
                contextBody={`Hello BabyyGurll Crochet,\n\nI was unable to receive my order tracking OTP for ${trackEmail}${trackOrderNumber ? ` (Order #${formatFullOrderId(trackOrderNumber)})` : ""}. Please help.\n`}
              />
            </div>
          ) : trackError ? (
            <div
              className="auth-error-message"
              role="alert"
              style={{ marginTop: "24px", textAlign: "left" }}
            >
              {trackError}
            </div>
          ) : null}

          {trackingLoading && (
            <div
              style={{
                marginTop: "32px",
                padding: "24px",
                background: "#f4f1ea",
                borderRadius: "8px",
                textAlign: "center",
              }}
            >
              <span className="eyebrow">SEARCHING THE ATELIER</span>
              <p style={{ marginTop: "8px", fontSize: "12.5px", color: "#66615b" }}>
                Connecting to live workshop and delivery partners…
              </p>
            </div>
          )}

          {tracking && trackedOrder && !trackingLoading && trackVerifiedEmail && doesOrderMatchEmail(trackedOrder, trackVerifiedEmail) && (() => {
            const trackedStatusMeta = getOrderStatusDisplay(trackedOrder);
            const rawTimeline =
              trackedOrder.timeline && trackedOrder.timeline.length > 0
                ? trackedOrder.timeline
                : [
                    { stage: "received", title: "Order Placed & Yarn Selected", completed: true, current: false, desc: "Order confirmed! Yarn assigned." },
                    { stage: "crafted", title: "Handmade Stitched with Love", completed: trackedOrder.statusStage >= 1, current: trackedOrder.statusStage === 1, desc: "Master crafter working on hooks." },
                    { stage: "packed", title: "Ribbon Wrapped & Sweet Scented", completed: trackedOrder.statusStage >= 2, current: trackedOrder.statusStage === 2, desc: "Carefully wrapped with satin ribbon." },
                    { stage: "shipped", title: "Departed Studio & In Transit", completed: trackedOrder.statusStage >= 3, current: trackedOrder.statusStage === 3, desc: "Waybill active with courier partner." },
                    { stage: "delivered", title: "Delivered to Doorstep", completed: trackedOrder.statusStage >= 4, current: trackedOrder.statusStage === 4, desc: "Artisan package at your destination." },
                  ];
            const displayTimeline = trackedStatusMeta.isCancelled
              ? rawTimeline.some((s: any) => s.stage === "cancelled")
                ? rawTimeline.map((s: any) => ({ ...s, current: s.stage === "cancelled" }))
                : [
                    ...rawTimeline.map((s: any) => ({ ...s, current: false })),
                    {
                      stage: "cancelled",
                      title: trackedStatusMeta.label,
                      time: trackedOrder.cancelledAt || formatIstDateTime(trackedOrder.updatedAt || trackedOrder.createdAt),
                      completed: true,
                      current: true,
                      desc: trackedOrder.cancelReason
                        ? `Cancellation confirmed: ${trackedOrder.cancelReason}`
                        : "This order has been cancelled.",
                    },
                  ]
              : rawTimeline;

            return (
            <div className="tracking-result">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px", flexWrap: "wrap" }}>
                <div>
                  <span className="eyebrow">LIVE WORKSHOP &amp; DISPATCH STATUS</span>
                  <h2 style={trackedStatusMeta.isCancelled ? { color: "#be123c" } : undefined}>
                    {trackedStatusMeta.label}
                  </h2>
                </div>
                {trackedStatusMeta.canCancel && (
                  <button
                    type="button"
                    onClick={() => {
                      setCancelModalOrder(trackedOrder);
                      setCancelReasonInput("");
                    }}
                    style={{
                      padding: "8px 14px",
                      fontSize: "12px",
                      fontWeight: 600,
                      borderRadius: "4px",
                      border: "1px solid #fecdd3",
                      background: "#fff1f2",
                      color: "#be123c",
                      cursor: "pointer",
                      marginTop: "6px",
                    }}
                  >
                    Cancel Order
                  </button>
                )}
              </div>

              {/* Order Metadata Box */}
              <div
                style={{
                  background: "#ffffff",
                  border: "1px solid #dfd8cd",
                  borderRadius: "8px",
                  padding: "16px 18px",
                  marginBottom: "24px",
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
                  gap: "14px",
                }}
              >
                <div>
                  <span style={{ fontSize: "10.5px", color: "#8c8479", textTransform: "uppercase", letterSpacing: "0.05em", display: "block" }}>
                    Order Number
                  </span>
                  <strong style={{ fontSize: "14px", color: "#202020", fontWeight: 700 }}>
                    #{trackedOrder.orderId}
                  </strong>
                </div>
                {(() => {
                  const shipLabels = getOrderShippingLabels(trackedOrder);
                  const hasAssignedEta = Boolean(
                    shipLabels.hasRealAwb &&
                      shipLabels.courier !== "Not assigned yet" &&
                      trackedOrder.estimatedDelivery,
                  );
                  return (
                    <>
                      <div>
                        <span style={{ fontSize: "10.5px", color: "#8c8479", textTransform: "uppercase", letterSpacing: "0.05em", display: "block" }}>
                          Courier &amp; AWB
                        </span>
                        <strong style={{ fontSize: "13px", color: shipLabels.courier === "Not assigned yet" ? "#8c8479" : "#202020", fontWeight: 600 }}>
                          {shipLabels.courier}
                        </strong>
                        <div style={{ fontSize: "11px", color: shipLabels.hasRealAwb ? "#202020" : "#8c8479", fontWeight: shipLabels.hasRealAwb ? 600 : 400, marginTop: "2px" }}>
                          AWB: {shipLabels.awb}
                        </div>
                      </div>
                      {hasAssignedEta && (
                        <div>
                          <span style={{ fontSize: "10.5px", color: "#8c8479", textTransform: "uppercase", letterSpacing: "0.05em", display: "block" }}>
                            Estimated Delivery
                          </span>
                          <strong style={{ fontSize: "13px", color: "#202020", fontWeight: 600 }}>
                            {trackedOrder.estimatedDelivery}
                          </strong>
                        </div>
                      )}
                    </>
                  );
                })()}
                <div>
                  <span style={{ fontSize: "10.5px", color: "#8c8479", textTransform: "uppercase", letterSpacing: "0.05em", display: "block" }}>
                    Payment &amp; Total
                  </span>
                  <strong style={{ fontSize: "13.5px", color: "#202020", fontWeight: 700 }}>
                    {money(trackedOrder.total)}
                  </strong>
                  <div style={{ fontSize: "11px", color: "#547352", fontWeight: 500 }}>
                    {trackedOrder.paymentMethod || "Online"} ({trackedOrder.paymentStatus || "Paid"})
                  </div>
                </div>
              </div>

              {/* Live Shiprocket Transit Hub Location & Scan Checkpoints (hidden for cancelled orders) */}
              {!trackedStatusMeta.isCancelled && (
                <ShiprocketTransitPanel order={trackedOrder} showHorizontalSteps={false} />
              )}

              {/* Live Timeline Stepper */}
              <div style={{ marginBottom: "24px" }}>
                {displayTimeline.map((step: any, index: number) => {
                  const isCancelledStep = step.stage === "cancelled";
                  const isDone = !isCancelledStep && (step.completed || index < trackedOrder.statusStage);
                  const isCurrent = step.current || (!trackedStatusMeta.isCancelled && index === trackedOrder.statusStage);
                  return (
                    <div
                      key={step.title || index}
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        gap: "14px",
                        padding: "12px 0",
                        borderBottom: index < displayTimeline.length - 1 ? "1px solid #e6e2d8" : "none",
                        color: isCancelledStep ? "#be123c" : isDone ? "#3e4f3c" : isCurrent ? "#202020" : "#999285",
                      }}
                    >
                      <span
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          width: "26px",
                          height: "26px",
                          borderRadius: "50%",
                          flexShrink: 0,
                          fontSize: "11px",
                          fontWeight: 600,
                          background: isCancelledStep ? "#be123c" : isDone ? "#4b6748" : isCurrent ? "#202020" : "transparent",
                          color: isCancelledStep || isDone || isCurrent ? "#ffffff" : "#999285",
                          border: isCancelledStep || isDone || isCurrent ? "none" : "1.5px solid #c9c0b1",
                          marginTop: "2px",
                        }}
                      >
                        {isCancelledStep ? <Icon name="close" size={13} /> : isDone ? <Icon name="check" size={13} /> : index + 1}
                      </span>
                      <div style={{ flex: 1 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: "6px" }}>
                          <strong style={{ fontSize: "13px", fontWeight: isCurrent ? 700 : 600 }}>
                            {step.title}
                          </strong>
                          {step.time && (
                            <span style={{ fontSize: "11px", color: isDone ? "#586d55" : "#888279" }}>
                              {formatOrderTimelineTime(step, trackedOrder)}
                            </span>
                          )}
                        </div>
                        {step.desc && (
                          <p style={{ margin: "4px 0 0", fontSize: "11.5px", lineHeight: "1.45", color: "#615c54" }}>
                            {step.desc}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Destination & Recipient Address */}
              {trackedOrder.shippingAddress && (
                <div
                  style={{
                    background: "#fdfcfa",
                    border: "1px solid #e4ddd3",
                    borderRadius: "6px",
                    padding: "14px 16px",
                    marginBottom: "20px",
                  }}
                >
                  <span style={{ fontSize: "10px", color: "#8c8479", textTransform: "uppercase", letterSpacing: "0.06em", display: "block", marginBottom: "4px" }}>
                    Delivery Destination
                  </span>
                  <strong style={{ fontSize: "13px", color: "#202020" }}>
                    {trackedOrder.shippingAddress.recipientName}
                  </strong>
                  <div style={{ fontSize: "12px", color: "#555047", marginTop: "2px", lineHeight: "1.4" }}>
                    {trackedOrder.shippingAddress.street}, {trackedOrder.shippingAddress.city},{" "}
                    {trackedOrder.shippingAddress.state} - {trackedOrder.shippingAddress.zip}
                  </div>
                  {trackedOrder.shippingAddress.phone && (
                    <div style={{ fontSize: "11.5px", color: "#77726b", marginTop: "3px" }}>
                      Phone: {trackedOrder.shippingAddress.phone}
                    </div>
                  )}
                </div>
              )}

              {/* Real Items Ordered with distinct Item Numbers */}
              {trackedOrder.items && trackedOrder.items.length > 0 && (
                <div style={{ marginBottom: "20px" }}>
                  <span style={{ fontSize: "10px", color: "#8c8479", textTransform: "uppercase", letterSpacing: "0.06em", display: "block", marginBottom: "8px" }}>
                    Ordered Pieces ({trackedOrder.items.length})
                  </span>
                  <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                    {trackedOrder.items.map((it: any, idx: number) => {
                      const itemNumberLabel = it.itemNumber || it.sku || `ITEM-${(idx + 1).toString().padStart(3, "0")}`;
                      return (
                        <div
                          key={it.id || idx}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "12px",
                            padding: "10px 12px",
                            background: "#ffffff",
                            border: "1px solid #e8e2d8",
                            borderRadius: "6px",
                          }}
                        >
                          <img
                            src={img(it.image)}
                            alt={it.name}
                            style={{ width: "48px", height: "48px", objectFit: "cover", borderRadius: "4px" }}
                          />
                          <div style={{ flex: 1 }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                              <strong style={{ fontSize: "12.5px", color: "#202020" }}>{it.name}</strong>
                              <span style={{ fontSize: "12.5px", fontWeight: 600, color: "#202020" }}>
                                {money(it.price * (it.quantity || 1))}
                              </span>
                            </div>
                            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", marginTop: "3px", fontSize: "11px", color: "#66615b" }}>
                              <span style={{ background: "#f2ece1", padding: "1px 6px", borderRadius: "3px", color: "#54493b", fontWeight: 600 }}>
                                Item No: {itemNumberLabel}
                              </span>
                              <span>Color: {it.color || "Default"}</span>
                              <span>Qty: {it.quantity || 1}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Other Orders for this Email (if any) */}
              {userMatchedOrders.length > 0 && (
                <div style={{ marginTop: "20px", padding: "12px 14px", background: "#f5f0e6", borderRadius: "6px" }}>
                  <span style={{ fontSize: "10.5px", color: "#776c5b", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em", display: "block", marginBottom: "8px" }}>
                    Other Orders Placed by You:
                  </span>
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                    {userMatchedOrders.map((ord: any) => (
                      <button
                        key={ord.orderId || ord._id}
                        type="button"
                        onClick={() => {
                          setTrackOrderNumber(ord.orderId);
                          setTrackedOrder(ord);
                        }}
                        style={{
                          background: "#ffffff",
                          border: "1px solid #d4cabb",
                          borderRadius: "4px",
                          padding: "5px 10px",
                          fontSize: "11.5px",
                          color: "#202020",
                          cursor: "pointer",
                          fontWeight: 500,
                        }}
                      >
                        #{ord.orderId} ({money(ord.total)})
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ marginTop: "22px", display: "flex", gap: "10px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={() => {
                    setTrackedOrder(null);
                    setTrackOrderNumber("");
                    setTrackError("");
                  }}
                  style={{
                    background: "transparent",
                    border: "1px solid #c9c0b1",
                    borderRadius: "4px",
                    padding: "8px 16px",
                    fontSize: "12px",
                    color: "#202020",
                    cursor: "pointer",
                  }}
                >
                  Track another order
                </button>
              </div>

              <p className="small-note" style={{ marginTop: "18px", color: "#777169" }}>
                Live atelier status • Handcrafted in North Lakhimpur, Assam. Wrapped with love.
              </p>
            </div>
            );
          })()}
        </div>
      ) : (
        <>
          <div className="page-intro">
            <span className="eyebrow">THE THOUGHTFUL DETAILS</span>
            <h1>A little peace of mind.</h1>
          </div>
          <div className="policy-layout">
            <nav className="account-tabs">
              {[
                "Shipping & delivery",
                "Returns & exchanges",
                "Care guide",
                "Privacy policy",
                "Terms & conditions",
              ].map((title) => (
                <button
                  className={policy === title ? "active" : ""}
                  key={title}
                  onClick={() => setPolicy(title)}
                >
                  {title}
                  <Icon name="arrow" size={15} />
                </button>
              ))}
            </nav>
            <article>
              <h2>{policy}</h2>
              {policy === "Shipping & delivery" ? (
                <>
                  <h3>Made slowly. Sent with care.</h3>
                  <p>
                    Every piece is handmade to order. Please allow 5–7 working days for your
                    creation to be crafted before dispatch. Custom commissions may take a little
                    longer.
                  </p>
                  <h3>Across India, from our Assam Studio.</h3>
                  <p>
                    Every order is packaged with love and dispatched directly from our atelier in
                    North Lakhimpur, Assam (PIN: 787001). Shipping charges are automatically calculated
                    based on delivery route distance and partner carrier options (Blue Dart, Delhivery,
                    Ekart). Complimentary shipping is available on all orders above ₹2,500.
                  </p>
                </>
              ) : policy === "Returns & exchanges" ? (
                <>
                  <h3>Thoughtfully made, just for you.</h3>
                  <p>
                    As each piece is handmade to order, we do not accept change-of-mind returns on
                    personalised or custom creations.
                  </p>
                  <h3>If something isn’t quite right.</h3>
                  <p>
                    Please contact us within 48 hours of delivery with your order number and
                    photographs if your piece arrives damaged or incorrect. We’ll work with you to
                    make things right.
                  </p>
                </>
              ) : policy === "Care guide" ? (
                <>
                  <h3>A little care goes a long way.</h3>
                  <p>
                    Spot clean your crochet pieces gently with cool water and mild soap. Avoid
                    wringing, bleach, and machine washing.
                  </p>
                  <h3>Keep your forever things, forever.</h3>
                  <p>
                    Air dry flat and store in a cool, dry place away from direct sunlight. Reshape
                    gently by hand when needed.
                  </p>
                </>
              ) : (
                <>
                  <h3>Your trust matters.</h3>
                  <p>
                    Every BabyyGurll piece is handmade with care in North Lakhimpur, Assam. All orders
                    are processed securely with verified payment gateways and delivered nationwide via
                    reliable surface and express courier networks.
                  </p>
                  <h3>A note on our handmade pieces.</h3>
                  <p>
                    Natural variations in colour, shape, and stitching are part of what makes every
                    handmade piece unique. Product photographs are editorial design references.
                  </p>
                </>
              )}
              {link("Still have a question? Say hello", () => navigate("contact"))}
            </article>
          </div>
        </>
      )}
    </main>
  );

  return (
    <>
      {storeSettings.announcementActive !== false && (
        <div className="announcement">
          <span>{storeSettings.announcementText || "Thoughtfully handmade. Beautifully yours."}</span>
          <span className="announcement-delivery">
            {storeSettings.announcementBadge || "Complimentary shipping on orders above ₹2,500"} <Icon name="arrow" size={13} />
          </span>
        </div>
      )}
      <header className={`header ${scrolled ? "scrolled" : ""}`}>
        <div className="header-inner">
          <button
            className="mobile-menu icon-button"
            aria-label="Open menu"
            onClick={() => setPanel("menu")}
          >
            <Icon name="menu" />
          </button>
          <button
            className="wordmark"
            onClick={() => navigate("home")}
            aria-label="BabyyGurll home"
          >
            BabyyGurll<span>THE CROCHET ATELIER</span>
          </button>
          <nav className="desktop-nav">
            <button className={page === "shop" ? "nav-active" : ""} onClick={() => shop()}>
              Shop
              <Icon name="chevron" size={12} />
            </button>
            <button
              onClick={() => {
                if (page !== "home") {
                  navigate("home");
                  window.setTimeout(
                    () =>
                      document
                        .getElementById("collections")
                        ?.scrollIntoView({ behavior: "smooth" }),
                    50,
                  );
                } else
                  document.getElementById("collections")?.scrollIntoView({ behavior: "smooth" });
              }}
            >
              Collections
            </button>
            {storeSettings.customOrdersEnabled !== false && (
              <button onClick={() => navigate("bouquet")}>Custom Orders</button>
            )}
            <button onClick={() => navigate("about")}>Our Story</button>
          </nav>
          <div className="header-actions">
            <button className="icon-button" aria-label="Search" onClick={() => setPanel("search")}>
              <Icon name="search" />
            </button>
            <button
              className="icon-button account-icon"
              aria-label="My account"
              onClick={() => (user ? navigate("account") : setPanel("account"))}
            >
              <Icon name="user" />
            </button>
            <button
              className="icon-button wishlist-icon"
              aria-label={`Wishlist, ${wishlist.length} saved pieces`}
              onClick={() => navigate("wishlist")}
            >
              <Icon name="heart" />
              {wishlist.length > 0 && <span className="icon-count">{wishlist.length}</span>}
            </button>
            <button
              className="icon-button bag-icon"
              aria-label={`Shopping bag, ${itemCount} items`}
              onClick={() => setPanel("bag")}
            >
              <Icon name="bag" />
              <span className="bag-count">{itemCount}</span>
            </button>
          </div>
        </div>
      </header>
      {page === "home" ? (
        <main>{home}</main>
      ) : page === "shop" ? (
        shopPage
      ) : page === "product" ? (
        productPage
      ) : page === "bouquet" || page === "commission" ? (
        studioPage
      ) : page === "about" ? (
        aboutPage
      ) : page === "cart" ? (
        <main className="section cart-page">
          <div className="page-intro">
            <span className="eyebrow">A FEW GOOD THINGS</span>
            <h1>Your shopping bag.</h1>
          </div>
          <div className="full-bag">
            <BagContents full />
          </div>
        </main>
      ) : page === "wishlist" ? (
        <main className="section wishlist-page">
          <div className="page-intro">
            <span className="eyebrow">A LITTLE LOVE, SAVED FOR LATER</span>
            <h1>Your forever favourites.</h1>
            <p>For the pieces you can’t stop thinking about.</p>
          </div>
          {wishlist.length ? (
            productGrid(products.filter((product) => wishlist.includes(product.id)))
          ) : (
            <div className="empty-state">
              <Icon name="heart" size={38} />
              <h2>Love at first stitch.</h2>
              <p>Tap the heart on a piece to keep it close.</p>
              <button className="button button-dark" onClick={() => shop()}>
                Find your favourites
                <Icon name="arrow" size={17} />
              </button>
            </div>
          )}
        </main>
      ) : page === "checkout" ? (
        checkoutPage
      ) : page === "account" ? (
        dashboard
      ) : (
        simplePage
      )}
      <footer className="footer">
        <div className="footer-main">
          <div className="footer-brand">
            <button className="wordmark" onClick={() => navigate("home")}>
              BabyyGurll<span>THE CROCHET ATELIER</span>
            </button>
            <p>
              Thoughtful things.
              <br />
              Made by hand. Kept by heart.
            </p>
            <a
              href={storeSettings.socialLinks?.instagram || storeSettings.instagramUrl || "https://instagram.com/babyygurll.in"}
              aria-label="Instagram"
              target="_blank"
              rel="noreferrer"
            >
              <Icon name="instagram" size={19} />
            </a>
          </div>
          <div className="footer-column">
            <h3>EXPLORE</h3>
            <button onClick={() => shop()}>All pieces</button>
            <button onClick={() => shop("Bestsellers")}>Bestsellers</button>
            <button onClick={() => shop("New arrivals")}>New arrivals</button>
            {storeSettings.customOrdersEnabled !== false && (
              <>
                <button onClick={() => navigate("bouquet")}>Bouquet Studio</button>
                <button onClick={() => navigate("commission")}>Custom commissions</button>
              </>
            )}
          </div>
          <div className="footer-column">
            <h3>HERE TO HELP</h3>
            <button onClick={() => navigate("contact")}>Contact us</button>
            <button onClick={() => navigate("tracking")}>Track your order</button>
            <button
              onClick={() => navigate("policies", { policyTitle: "Shipping & delivery" })}
            >
              Shipping & delivery
            </button>
            <button
              onClick={() => navigate("policies", { policyTitle: "Returns & exchanges" })}
            >
              Returns & exchanges
            </button>
            <button
              onClick={() => navigate("policies", { policyTitle: "Care guide" })}
            >
              Care guide
            </button>
          </div>
          <div className="footer-column footer-last">
            <h3>THE LITTLE DETAILS</h3>
            <button onClick={() => navigate("about")}>Our story</button>
            <button
              onClick={() => navigate("policies", { policyTitle: "Privacy policy" })}
            >
              Privacy policy
            </button>
            <button
              onClick={() => navigate("policies", { policyTitle: "Terms & conditions" })}
            >
              Terms & conditions
            </button>
            <button
              onClick={openAdminPortal}
              style={{
                fontSize: "10px",
                color: "var(--muted)",
                textAlign: "left",
                transition: "color 0.2s",
                background: "none",
                border: "none",
                padding: 0,
                cursor: "pointer",
              }}
            >
              Studio Admin Portal
            </button>
            <span>
              Handcrafted in India.
              <br />
              Made for everywhere.
            </span>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} BabyyGurll. All things, thoughtfully made.</span>
          <span>
            INDIA · INR ₹<span className="footer-dot" /> A slower kind of beautiful.
          </span>
        </div>
      </footer>
      {panel && (
        <div className="overlay" onClick={() => setPanel(null)}>
          <section
            className={`drawer ${panel === "search" ? "search-drawer" : ""}`}
            role="dialog"
            aria-modal="true"
            aria-label={
              panel === "bag"
                ? "Your shopping bag"
                : panel === "account"
                  ? "Account sign in"
                  : panel === "search"
                    ? "Search the collection"
                    : "Navigation menu"
            }
            onClick={(event) => event.stopPropagation()}
          >
            <div className="drawer-heading">
              <span>
                {panel === "bag"
                  ? `Your bag (${itemCount})`
                  : panel === "search"
                    ? "Find a little something."
                    : panel === "account"
                      ? "Your little world."
                      : "Explore our world."}
              </span>
              <button
                className="icon-button"
                aria-label="Close panel"
                onClick={() => setPanel(null)}
              >
                <Icon name="close" />
              </button>
            </div>
            {panel === "bag" ? (
              <BagContents />
            ) : panel === "account" ? (
              accountForm
            ) : panel === "search" ? (
              <div className="search-content">
                <div className="search-input">
                  <Icon name="search" />
                  <input
                    autoFocus
                    value={query}
                    placeholder="Search for your next forever thing…"
                    onChange={(event) => setQuery(event.target.value)}
                  />
                </div>
                <span className="eyebrow">
                  {query
                    ? `${products.filter((p) => `${p.name} ${p.category} ${p.subcategory || ""} ${p.description || ""}`.toLowerCase().includes(query.toLowerCase())).length} LITTLE DISCOVERIES`
                    : "A FEW FAVOURITES"}
                </span>
                <div className="search-results">
                  {products
                    .filter(
                      (p) =>
                        !query ||
                        `${p.name} ${p.sku || ""} ${p.category} ${p.subcategory || ""} ${p.description || ""}`
                          .toLowerCase()
                          .includes(query.toLowerCase()),
                    )
                    .map((product) => (
                      <a
                        key={product.id}
                        href={getProductUrl(product)}
                        onClick={(e) => {
                          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                          e.preventDefault();
                          showProduct(product);
                        }}
                      >
                        <img src={img(product.image)} alt={product.name} />
                        <div>
                          <span>{product.name}</span>
                          <p>
                            {money(product.price)}
                            {product.sku ? ` · ${product.sku}` : ""}
                          </p>
                        </div>
                        <Icon name="arrow" size={17} />
                      </a>
                    ))}
                </div>
              </div>
            ) : (
              <nav className="mobile-navigation" aria-label="Mobile navigation">
                {/* Search Quick Action */}
                <div style={{ marginBottom: "18px" }}>
                  <button
                    type="button"
                    onClick={() => setPanel("search")}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "10px",
                      width: "100%",
                      padding: "11px 14px",
                      background: "#f4f1eb",
                      border: "1px solid #e5dfd5",
                      borderRadius: "8px",
                      fontSize: "12.5px",
                      color: "#6b6459",
                      cursor: "pointer",
                      textAlign: "left",
                    }}
                  >
                    <Icon name="search" size={16} />
                    <span>Search for lovely crochet pieces…</span>
                  </button>
                </div>

                {/* Section 1: Collections & Boutique Pieces */}
                <div className="mobile-nav-section">
                  <span className="mobile-nav-eyebrow">COLLECTIONS &amp; PIECES</span>
                  <button
                    className="mobile-nav-link primary"
                    onClick={() => shop()}
                  >
                    <span>Shop All Pieces</span>
                    <Icon name="arrow" size={16} />
                  </button>
                  <div className="mobile-category-grid">
                    {categories.map((item) => (
                      <button
                        key={item.name}
                        className="mobile-cat-pill"
                        onClick={() => shop(item.name)}
                      >
                        {item.name}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mobile-nav-divider" />

                {/* Section 2: The Bespoke Studio */}
                <div className="mobile-nav-section">
                  <span className="mobile-nav-eyebrow">THE BESPOKE ATELIER</span>
                  {storeSettings.customOrdersEnabled !== false ? (
                    <>
                      <button className="mobile-nav-link" onClick={() => navigate("bouquet")}>
                        <span style={{ display: "flex", alignItems: "center", gap: "9px" }}>
                          <span>💐</span>
                          <span>The Bouquet Studio</span>
                        </span>
                        <Icon name="arrow" size={15} />
                      </button>
                      <button className="mobile-nav-link" onClick={() => navigate("commission")}>
                        <span style={{ display: "flex", alignItems: "center", gap: "9px" }}>
                          <span>🧶</span>
                          <span>Custom Commissions</span>
                        </span>
                        <Icon name="arrow" size={15} />
                      </button>
                    </>
                  ) : (
                    <div style={{ padding: "0.5rem 0", fontSize: "12px", color: "#8a7e72", fontStyle: "italic" }}>
                      ✦ Custom commissions currently paused
                    </div>
                  )}
                  <button className="mobile-nav-link" onClick={() => navigate("tracking")}>
                    <span style={{ display: "flex", alignItems: "center", gap: "9px" }}>
                      <span>📦</span>
                      <span>Track Your Package</span>
                    </span>
                    <Icon name="arrow" size={15} />
                  </button>
                  <button className="mobile-nav-link" onClick={() => navigate("about")}>
                    <span style={{ display: "flex", alignItems: "center", gap: "9px" }}>
                      <span>🌿</span>
                      <span>Our Story &amp; Heritage</span>
                    </span>
                    <Icon name="arrow" size={15} />
                  </button>
                </div>

                <div className="mobile-nav-divider" />

                {/* Section 3: Customer Account & Wishlist */}
                <div className="mobile-nav-section">
                  <span className="mobile-nav-eyebrow">YOUR ACCOUNT</span>
                  <button
                    className="mobile-nav-link"
                    onClick={() => (user ? navigate("account") : setPanel("account"))}
                  >
                    <span style={{ display: "flex", alignItems: "center", gap: "9px" }}>
                      <Icon name="user" size={16} />
                      <span>{user ? (user.name ? `Account (${user.name})` : "My Account") : "Sign in / Register"}</span>
                    </span>
                    <Icon name="arrow" size={15} />
                  </button>
                  <button className="mobile-nav-link" onClick={() => navigate("wishlist")}>
                    <span style={{ display: "flex", alignItems: "center", gap: "9px" }}>
                      <Icon name="heart" size={16} />
                      <span>Wishlist ({wishlist.length})</span>
                    </span>
                    <Icon name="arrow" size={15} />
                  </button>
                  {Boolean(user?.isAdmin) && (
                    <button
                      className="mobile-nav-link"
                      onClick={() => {
                        setPanel(null);
                        openAdminPortal();
                      }}
                      style={{ color: "#0F172A", fontWeight: 600 }}
                    >
                      <span style={{ display: "flex", alignItems: "center", gap: "9px" }}>
                        <span>⚙️</span>
                        <span>Studio Admin Portal</span>
                      </span>
                      <Icon name="arrow" size={15} />
                    </button>
                  )}
                </div>

                {/* Section 4: Assam Heritage Badge */}
                <div className="mobile-nav-footer-box">
                  <p className="mobile-studio-origin">
                    Handmade with love in North Lakhimpur, Assam 🇮🇳
                  </p>
                </div>
              </nav>
            )}
          </section>
        </div>
      )}
      {showAdminPanel && (
        <Suspense fallback={null}>
          <AdminPanel
            isOpen={showAdminPanel}
            onClose={() => {
              setShowAdminPanel(false);
              try {
                localStorage.removeItem("bgc_admin_open");
                sessionStorage.removeItem("bgc_admin_open");
              } catch {}
              if (
                window.location.hash === "#admin" ||
                window.location.hash === "#/admin" ||
                window.location.pathname === "/admin"
              ) {
                navigate("home", { replace: true });
              }
            }}
            onShowToast={(msg: string) => setToast(msg)}
        onProductCatalogUpdated={() => window.dispatchEvent(new Event("focus"))}
        onSettingsUpdated={fetchStoreSettings}
          />
        </Suspense>
      )}
      {cancelModalOrder && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 99998,
            background: "rgba(32, 32, 32, 0.48)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "18px",
          }}
        >
          <form
            onSubmit={handleConfirmCancelOrder}
            style={{
              width: "100%",
              maxWidth: "430px",
              background: "#faf9f5",
              border: "1px solid #dfd8cd",
              borderRadius: "8px",
              padding: "24px",
              boxShadow: "0 20px 50px rgba(0,0,0,0.18)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
              <strong style={{ fontSize: "15px", color: "#202020" }}>
                Cancel Order #{cancelModalOrder.orderId}
              </strong>
              <button
                type="button"
                onClick={() => setCancelModalOrder(null)}
                style={{ background: "none", border: "none", fontSize: "20px", cursor: "pointer", color: "#66615b" }}
                aria-label="Close cancel order dialog"
              >
                &times;
              </button>
            </div>
            <p style={{ fontSize: "12.5px", color: "#615c54", margin: "0 0 14px", lineHeight: 1.5 }}>
              Are you sure you want to cancel this order? Prepaid Razorpay orders automatically initiate a full refund back to your original payment method.
            </p>
            <label style={{ display: "block", fontSize: "11.5px", fontWeight: 600, color: "#202020", marginBottom: "6px" }}>
              Reason for cancellation (optional)
            </label>
            <textarea
              rows={3}
              placeholder="e.g. Ordered by mistake, need to update address..."
              value={cancelReasonInput}
              onChange={(e) => setCancelReasonInput(e.target.value)}
              style={{
                width: "100%",
                padding: "10px 12px",
                border: "1px solid #d5cec5",
                borderRadius: "4px",
                background: "#ffffff",
                fontSize: "12.5px",
                boxSizing: "border-box",
                marginBottom: "16px",
              }}
            />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <button
                type="button"
                onClick={() => setCancelModalOrder(null)}
                style={{
                  padding: "9px 14px",
                  borderRadius: "4px",
                  border: "1px solid #d5cec5",
                  background: "#ffffff",
                  color: "#202020",
                  fontSize: "12px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Keep Order
              </button>
              <button
                type="submit"
                disabled={Boolean(cancellingOrderId)}
                style={{
                  padding: "9px 16px",
                  borderRadius: "4px",
                  border: "none",
                  background: "#be123c",
                  color: "#ffffff",
                  fontSize: "12px",
                  fontWeight: 600,
                  cursor: cancellingOrderId ? "not-allowed" : "pointer",
                }}
              >
                {cancellingOrderId ? "Cancelling…" : "Confirm Cancellation"}
              </button>
            </div>
          </form>
        </div>
      )}
      {toast && (
        <div className="toast" role="status">
          <Icon name="check" size={17} />
          {toast}
          <button onClick={() => setToast("")} aria-label="Dismiss notification">
            <Icon name="close" size={15} />
          </button>
        </div>
      )}
    </>
  );
}
export default App;
