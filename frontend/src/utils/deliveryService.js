export const indianPincode = /^[1-9][0-9]{5}$/;
export const invalidPincodeMessage = 'Please enter a valid 6-digit Indian pincode.';
export const FREE_SHIPPING_THRESHOLD = 499;
export const STANDARD_SHIPPING_FEE = 49;

export function getShippingFee(subtotal) {
  return subtotal >= FREE_SHIPPING_THRESHOLD || subtotal === 0 ? 0 : STANDARD_SHIPPING_FEE;
}

const unavailableMessage = 'Delivery is unavailable for this pincode.';
const verificationMessage = 'Unable to verify pincode right now. Please try again.';
const verificationFailure = { available: false, retryable: true, message: verificationMessage };

const expressDistricts = new Set(['indore', 'patna']);
const metroDistricts = new Set([
  'new delhi', 'central delhi', 'south delhi', 'mumbai', 'mumbai suburban',
  'bengaluru', 'bangalore', 'hyderabad', 'kolkata', 'pune', 'chennai',
]);

const express = {
  eta: 'Express Delivery in 1–2 days',
  headerLabel: 'Delivery in 1–2 days',
  badge: 'Express Hub',
  expressAvailable: true,
};
const fast = {
  eta: 'Fast Delivery in 2–3 days',
  headerLabel: 'Delivery in 2–3 days',
  badge: 'Fast Delivery',
  expressAvailable: false,
};
const standard = {
  eta: 'Standard Delivery in 4–6 business days',
  headerLabel: 'Delivery in 4–6 days',
  badge: 'Standard Delivery',
  expressAvailable: false,
};

export async function checkDelivery(pincode, signal) {
  if (typeof pincode !== 'string' || !indianPincode.test(pincode)) {
    return { available: false, message: invalidPincodeMessage };
  }

  try {
    const timeout = AbortSignal.timeout(8000);
    const response = await fetch(`https://api.postalpincode.in/pincode/${pincode}`, {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (!response.ok) return verificationFailure;

    const data = await response.json();
    const result = data?.[0];
    if (result?.Status === 'Error') return { available: false, message: unavailableMessage };

    if (result?.Status !== 'Success' || !Array.isArray(result.PostOffice) || !result.PostOffice.length) {
      return verificationFailure;
    }

    const office = result.PostOffice[0];
    const district = typeof office?.District === 'string' ? office.District.trim() : '';
    const state = typeof office?.State === 'string' ? office.State.trim() : '';
    if (!district || !state) return verificationFailure;

    const name = district.toLowerCase();
    const tier = expressDistricts.has(name) ? express : metroDistricts.has(name) ? fast : standard;
    return { available: true, pincode, city: district, district, state, codAvailable: true, ...tier };
  } catch {
    return verificationFailure;
  }
}
