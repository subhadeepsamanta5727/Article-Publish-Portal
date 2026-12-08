import { useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import logo from "../assets/rmp-logo.png";
import api, { errorMessage } from "./api";
import { createOrder, verifyPayment } from "../services/paymentService";

const RAZORPAY_SCRIPT_URL = "https://checkout.razorpay.com/v1/checkout.js";
const PENDING_CHECKOUT_KEY = "seo_pending_checkout";

export const savePendingCheckout = (checkoutState) => {
  if (!checkoutState?.articleIds?.length) return;
  try {
    sessionStorage.setItem(PENDING_CHECKOUT_KEY, JSON.stringify(checkoutState));
  } catch {
    // Ignore storage quota/privacy-mode errors.
  }
};

export const loadPendingCheckout = () => {
  try {
    const raw = sessionStorage.getItem(PENDING_CHECKOUT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const clearPendingCheckout = () => {
  try {
    sessionStorage.removeItem(PENDING_CHECKOUT_KEY);
  } catch {
    // Ignore storage errors.
  }
};

/**
 * Dynamically loads the Razorpay Checkout script once, removing failed script
 * tags so subsequent payment attempts can retry cleanly.
 */
export const loadRazorpay = () =>
  new Promise((resolve) => {
    if (window.Razorpay) return resolve(true);
    const script = document.createElement("script");
    script.src = RAZORPAY_SCRIPT_URL;
    script.onload = () => resolve(true);
    script.onerror = () => {
      script.remove();
      resolve(false);
    };
    document.body.appendChild(script);
  });

const getCheckoutLogoUrl = () => {
  const { protocol, origin } = window.location;
  // External HTTPS checkout iframes cannot fetch plain HTTP localhost assets.
  if (protocol === "https:") {
    return new URL(logo, origin).href;
  }
  return undefined;
};

const buildCallbackUrl = ({ successPath, failurePath }) => {
  const apiBase = api.defaults.baseURL.replace(/\/$/, "");
  const callbackUrl = new URL(`${apiBase}/payments/callback`, window.location.origin);
  callbackUrl.searchParams.set("clientOrigin", window.location.origin);
  callbackUrl.searchParams.set("successPath", successPath || "/articles/drafts");
  callbackUrl.searchParams.set("failurePath", failurePath || window.location.pathname);
  return callbackUrl.toString();
};

/**
 * Handles redirect feedback parameters set by POST /api/payments/callback.
 */
export const usePaymentCallbackToast = (onSuccess) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const onSuccessRef = useRef(onSuccess);

  useEffect(() => {
    onSuccessRef.current = onSuccess;
  }, [onSuccess]);

  useEffect(() => {
    const paymentStatus = searchParams.get("payment_status");
    if (!paymentStatus) return;

    const paymentError = searchParams.get("payment_error");
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete("payment_status");
    nextParams.delete("payment_error");
    setSearchParams(nextParams, { replace: true });

    if (paymentStatus === "success") {
      clearPendingCheckout();
      toast.success("Payment successful!");
      onSuccessRef.current?.();
    } else if (paymentStatus === "failed") {
      toast.error(paymentError || "Payment failed. Please try again.");
    }
  }, [searchParams, setSearchParams]);
};

/**
 * Creates a backend Razorpay order and launches Razorpay Checkout using
 * in-tab redirect mode so browser popup blockers do not stall Netbanking/3DS.
 */
export const startRazorpayCheckout = async ({
  articleIds,
  description,
  user,
  successPath,
  failurePath,
  onVerified,
}) => {
  if (!(await loadRazorpay())) {
    throw new Error("Payment window failed to load. Please try again.");
  }

  const order = (await createOrder(articleIds)).data;
  if (!order?.keyId || !order?.orderId) {
    throw new Error("Payment order could not be created. Please try again.");
  }

  const logoUrl = getCheckoutLogoUrl();
  const callbackUrl = buildCallbackUrl({ successPath, failurePath });

  const rzp = new window.Razorpay({
    key: order.keyId,
    amount: order.amount,
    currency: order.currency,
    name: "ReleaseMYPR",
    ...(logoUrl ? { image: logoUrl } : {}),
    description:
      description ||
      `Payment for ${order.totalArticles} article${order.totalArticles === 1 ? "" : "s"}`,
    order_id: order.orderId,
    redirect: true,
    callback_url: callbackUrl,
    ...(user
      ? {
          prefill: {
            ...(user.name ? { name: user.name } : {}),
            ...(user.email ? { email: user.email } : {}),
            ...(user.phone ? { contact: user.phone } : {}),
          },
        }
      : {}),
    handler: async (payment) => {
      try {
        await verifyPayment({
          razorpayOrderId: payment.razorpay_order_id,
          razorpayPaymentId: payment.razorpay_payment_id,
          razorpaySignature: payment.razorpay_signature,
        });
        clearPendingCheckout();
        await onVerified?.();
      } catch (error) {
        toast.error(
          errorMessage(error) || "Payment verification failed. Please contact support.",
        );
      }
    },
    modal: {
      ondismiss: () => {
        toast("Payment window closed before completion.");
      },
    },
    theme: { color: "#2563eb" },
  });

  rzp.on("payment.failed", (response) => {
    const reason =
      response?.error?.description ||
      response?.error?.reason ||
      "Payment failed. Please try again.";
    toast.error(reason);
  });

  rzp.open();
};
