export const indianPincode = /^[1-9][0-9]{5}$/;
export const invalidPincodeMessage = 'Please enter a valid 6-digit Indian pincode.';
export const FREE_SHIPPING_THRESHOLD = 499;
export const STANDARD_SHIPPING_FEE = 49;

export function getShippingFee(subtotal) {
  return subtotal >= FREE_SHIPPING_THRESHOLD || subtotal === 0 ? 0 : STANDARD_SHIPPING_FEE;
}

const unavailableMessage = 'Delivery is unavailable for this pincode';
const verificationMessage = 'Unable to verify pincode right now. Please try again.';
const verificationFailure = { available: false, retryable: true, message: verificationMessage };

export const expressHubDistricts = ['Indore', 'Patna'];
export const expressDeliveryWindow = '1–2 days';
export const standardDeliveryWindow = '3–5 business days';
const expressDistricts = new Set(expressHubDistricts.map((district) => district.toLowerCase()));

const express = {
  eta: `Express Delivery in ${expressDeliveryWindow} (COD Available)`,
  headerLabel: `Delivery in ${expressDeliveryWindow}`,
  badge: 'Express Hub',
  expressAvailable: true,
};
const standard = {
  eta: `Standard Delivery in ${standardDeliveryWindow} (COD & Online Payment Available)`,
  headerLabel: `Delivery in ${standardDeliveryWindow}`,
  badge: 'Standard Delivery',
  expressAvailable: false,
};

export function getDeliveryEstimate(district) {
  return expressDistricts.has(district.trim().toLowerCase()) ? express : standard;
}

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
    const offices = result?.PostOffice;
    if (result?.Status === 'Error' &&
        result.Message?.trim().toLowerCase() === 'no records found' &&
        (offices == null || (Array.isArray(offices) && offices.length === 0))) {
      return { available: false, message: unavailableMessage };
    }

    if (result?.Status !== 'Success' || !Array.isArray(offices)) return verificationFailure;

    for (const office of offices) {
      const district = typeof office?.District === 'string' ? office.District.trim() : '';
      const state = typeof office?.State === 'string' ? office.State.trim() : '';
      if (district && state) {
        return { available: true, pincode, city: district, district, state, codAvailable: true, ...getDeliveryEstimate(district) };
      }
    }
    return verificationFailure;
  } catch {
    return verificationFailure;
  }
}
