import { addressPolicy, type AddressPolicy } from "@/lib/ai/address-policy";

/** Lets tests reach the mock provider on loopback, which production code can never be configured to do. */
export const openPolicy: AddressPolicy = { ...addressPolicy([]), isReleased: () => true, permits: () => true };
