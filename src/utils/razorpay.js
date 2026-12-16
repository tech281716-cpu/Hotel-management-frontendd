import { api as defaultApi } from '../services/api';

/**
 * Formats Razorpay error codes, descriptions, and gateway events into clear,
 * actionable, user-friendly messages for hotel staff and guests.
 */
export function formatRazorpayErrorMessage(err) {
  if (!err) return 'Payment was declined or cancelled.';
  const desc = typeof err === 'string' ? err : (err.description || err.message || '');
  const code = (err.code || '').toUpperCase();
  const reason = (err.reason || '').toLowerCase();
  const source = (err.source || '').toLowerCase();
  const step = (err.step || '').toLowerCase();
  const lowerDesc = desc.toLowerCase();

  // 1. International card restrictions
  if (
    lowerDesc.includes('international card') ||
    (lowerDesc.includes('international') && lowerDesc.includes('not supported')) ||
    reason.includes('international')
  ) {
    return 'International cards are not enabled for this merchant account. Please use a domestic Visa, Mastercard, or RuPay card, or request International Payments activation in your Razorpay Dashboard.';
  }

  // 2. Card not supported / network restriction
  if (
    lowerDesc.includes('card is not supported') ||
    lowerDesc.includes('unsupported card') ||
    lowerDesc.includes('card not supported')
  ) {
    return 'This card is not supported. Please use a valid domestic Visa, Mastercard, or RuPay card.';
  }

  // 3. Bank decline / insufficient funds
  if (
    source === 'bank' ||
    (lowerDesc.includes('bank') && (lowerDesc.includes('declined') || lowerDesc.includes('reject'))) ||
    lowerDesc.includes('insufficient funds') ||
    lowerDesc.includes('limit exceeded')
  ) {
    return 'Payment declined by issuing bank. Please check your card balance or try a different card.';
  }

  // 4. Authentication / 3D Secure / OTP failures
  if (
    step === 'payment_authentication' ||
    lowerDesc.includes('authentication failed') ||
    lowerDesc.includes('otp') ||
    lowerDesc.includes('3d secure') ||
    lowerDesc.includes('verification failed')
  ) {
    return 'Payment authentication failed. Please check your OTP or 3D Secure verification.';
  }

  // 5. User dismissed or cancelled
  if (
    reason.includes('cancelled') ||
    lowerDesc.includes('closed') ||
    lowerDesc.includes('dismissed') ||
    lowerDesc.includes('cancelled by user')
  ) {
    return 'Payment window was closed by the user.';
  }

  // 6. Gateway / network errors
  if (
    (source === 'gateway' && lowerDesc.includes('unavailable')) ||
    code === 'GATEWAY_ERROR' ||
    (lowerDesc.includes('gateway') && lowerDesc.includes('error'))
  ) {
    return 'Payment gateway temporarily unavailable. Please retry in a few moments.';
  }

  // 7. Signature verification / server verification error
  if (
    lowerDesc.includes('verification failed') ||
    lowerDesc.includes('signature mismatch')
  ) {
    return 'Payment could not be verified by the server. Please contact the front desk with your payment reference.';
  }

  return desc || 'Payment processing failed. Please try again with a valid card or UPI.';
}

/**
 * StayFlow Centralized Razorpay Payment Gateway Utility
 * Loads the official Razorpay Checkout SDK and provides shared payment helpers
 * across all modules (Front Desk, Restaurant POS, Finance, Reservations, Amenities).
 */

export function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') {
      resolve(false);
      return;
    }
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const existingScript = document.getElementById('razorpay-checkout-script');
    if (existingScript) {
      existingScript.addEventListener('load', () => resolve(true));
      existingScript.addEventListener('error', () => resolve(false));
      return;
    }

    const script = document.createElement('script');
    script.id = 'razorpay-checkout-script';
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => {
      console.warn('Failed to load Razorpay Checkout script from CDN.');
      resolve(false);
    };
    document.body.appendChild(script);
  });
}

/**
 * Shared Razorpay Checkout Launcher
 * Opens the official Razorpay Checkout dialog and handles success/failure/dismissal.
 */
export async function openRazorpayCheckout({
  keyId,
  orderId,
  amount, // in INR or paise
  amountInPaise, // optional explicit paise directly matching backend order
  currency = 'INR',
  name = 'StayFlow Hotel Management',
  description = 'Online Payment Settlement',
  prefill = {},
  notes = {},
  onSuccess,
  onFailure,
  onDismiss,
}) {
  const loaded = await loadRazorpayScript();
  if (!loaded || !window.Razorpay) {
    throw new Error('Unable to load Razorpay payment gateway SDK. Please check your internet connection.');
  }

  // Exactly-once paise calculation:
  // If amountInPaise is provided explicitly from the order, use it directly (never multiply again!).
  // Otherwise, convert INR to paise.
  let finalAmountInPaise;
  if (amountInPaise != null && Number(amountInPaise) > 0) {
    finalAmountInPaise = Math.round(Number(amountInPaise));
  } else if (amount != null && Number(amount) > 0) {
    finalAmountInPaise = Math.round(Number(amount) * 100);
  } else {
    finalAmountInPaise = 0;
  }

  const options = {
    key: keyId || (typeof import.meta !== 'undefined' && import.meta.env?.VITE_RAZORPAY_KEY_ID) || 'rzp_test_TuSiQCckBRS6yM',
    amount: finalAmountInPaise,
    currency: currency || 'INR',
    name: name || 'StayFlow Hotel Management',
    description: description || 'Payment Settlement (Visa, Mastercard, RuPay, UPI)',
    order_id: orderId,
    prefill: {
      name: prefill.name || '',
      email: prefill.email || '',
      contact: prefill.contact || prefill.phone || '',
    },
    notes: notes || {},
    theme: {
      color: '#0F172A',
    },
    retry: {
      enabled: true,
      max_count: 3,
    },
    send_sms_hash: true,
    handler: function (response) {
      // response: { razorpay_payment_id, razorpay_order_id, razorpay_signature }
      if (onSuccess) {
        onSuccess(response);
      }
    },
    modal: {
      confirm_close: true,
      ondismiss: function () {
        if (onDismiss) {
          onDismiss();
        }
      },
    },
  };

  const rzp = new window.Razorpay(options);

  rzp.on('payment.failed', function (response) {
    if (onFailure) {
      onFailure(response);
    }
  });

  rzp.open();
  return rzp;
}

/**
 * End-to-end Centralized Payment Processor
 * 1. Calls backend create-order API
 * 2. Launches Razorpay Checkout modal
 * 3. Verifies payment signature on backend
 * 4. Calls onSuccess / onError / onDismiss callbacks
 */
export async function executeRazorpayPayment({
  api = defaultApi, // api service function from '../services/api'
  orderEndpoint = '/api/payments/razorpay/create-order',
  verifyEndpoint = '/api/payments/razorpay/verify',
  failedEndpoint = '/api/payments/razorpay/failed',
  orderPayload = {},
  name = 'StayFlow Hotel Management',
  description = 'Payment Settlement',
  prefill = {},
  onSuccess,
  onError,
  onDismiss,
}) {
  try {
    // 1. Create Order via backend
    const orderRes = await api(orderEndpoint, {
      method: 'POST',
      body: JSON.stringify(orderPayload),
    });

    if (!orderRes || !orderRes.order_id) {
      throw new Error(orderRes?.detail || 'Failed to create Razorpay payment order on backend.');
    }

    const { order_id, amount, amount_inr, key_id, currency } = orderRes;

    // Resolve INR and Paise amounts safely
    const resolvedInr = amount_inr != null 
      ? Number(amount_inr) 
      : (amount ? Number(amount) / 100 : Number(orderPayload.amount || 0));
    const resolvedPaise = amount != null && Number(amount) > 0 
      ? Math.round(Number(amount)) 
      : Math.round(resolvedInr * 100);

    // 2. Open Checkout Modal
    await openRazorpayCheckout({
      keyId: key_id,
      orderId: order_id,
      amount: resolvedInr,
      amountInPaise: resolvedPaise,
      currency: currency || 'INR',
      name: name || orderRes.hotel_name || 'StayFlow Hotel Management',
      description: description || `Payment Settlement (Visa, Mastercard, RuPay, UPI)`,
      prefill: {
        name: prefill.name || orderRes.guest_name || '',
        email: prefill.email || orderRes.guest_email || '',
        contact: prefill.contact || prefill.phone || orderRes.guest_phone || '',
      },
      notes: orderPayload.notes || {},
      onSuccess: async (response) => {
        try {
          // 3. Verify signature via backend
          const verifyPayload = {
            razorpay_order_id: response.razorpay_order_id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature,
            booking_reference: orderPayload.booking_reference,
            record_id: orderPayload.record_id,
            module: orderPayload.module,
            hotel: orderPayload.hotel,
            ...(orderPayload.extraVerifyPayload || {}),
          };

          const verifyRes = await api(verifyEndpoint, {
            method: 'POST',
            body: JSON.stringify(verifyPayload),
          });

          if (onSuccess) {
            onSuccess(verifyRes, response);
          }
        } catch (vErr) {
          const formattedErr = formatRazorpayErrorMessage(vErr);
          if (onError) {
            onError(new Error(`Payment verification failed: ${formattedErr}`));
          }
        }
      },
      onFailure: (resp) => {
        const formattedError = formatRazorpayErrorMessage(resp?.error);
        if (failedEndpoint) {
          api(failedEndpoint, {
            method: 'POST',
            body: JSON.stringify({
              razorpay_order_id: order_id,
              error_code: resp?.error?.code,
              error_description: formattedError,
              error_source: resp?.error?.source,
              error_step: resp?.error?.step,
              error_reason: resp?.error?.reason,
            }),
          }).catch(() => {});
        }
        if (onError) {
          const err = new Error(formattedError);
          err.rawError = resp?.error;
          err.code = resp?.error?.code;
          onError(err);
        }
      },
      onDismiss: () => {
        if (failedEndpoint) {
          api(failedEndpoint, {
            method: 'POST',
            body: JSON.stringify({
              razorpay_order_id: order_id,
              error_description: 'Checkout window was closed by user',
            }),
          }).catch(() => {});
        }
        if (onDismiss) {
          onDismiss();
        }
      },
    });
  } catch (err) {
    const formattedErr = formatRazorpayErrorMessage(err);
    if (onError) {
      onError(new Error(formattedErr));
    } else {
      throw err;
    }
  }
}
