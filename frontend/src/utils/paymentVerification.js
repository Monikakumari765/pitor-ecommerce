const retryDelays = [1000, 2500];
const retryableStatuses = new Set([408, 429, 500, 502, 503, 504]);

function canRetryVerification(error) {
  if (error.code === 'ERR_CANCELED') return false;
  const response = error.response;
  if (!response) return Boolean(error.request);
  if (retryableStatuses.has(response.status)) return true;
  return response.status === 409 && (
    response.data?.code === 'PAYMENT_CAPTURE_PENDING' ||
    response.data?.error === 'Razorpay is still confirming your payment. Retry verification.'
  );
}

export async function retryPaymentVerification(verify, wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))) {
  for (const delay of retryDelays) {
    try {
      return await verify();
    } catch (error) {
      if (!canRetryVerification(error)) throw error;
    }
    await wait(delay);
  }
  return verify();
}
