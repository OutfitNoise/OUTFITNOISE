import { SHARED_SCREEN } from "@/lib/domain/share";

/**
 * Only a phone without a running service worker gets here. The photos are not read: they belong to this device until the
 * person saves them. The screen then says that nothing arrived.
 */
const open = () => new Response(null, { status: 303, headers: { location: SHARED_SCREEN } });
export { open as GET, open as POST };
