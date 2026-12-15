import { accountError, accountJson, requireSameOrigin } from "@/lib/auth/account-response";
import { readSessionFromRequest } from "@/lib/auth/session";
import { saveVendorProfile, vendorProfileInput } from "@/lib/auth/vendor-profiles";

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    await saveVendorProfile(readSessionFromRequest(request), vendorProfileInput.parse(await request.json()));
    return accountJson({ ok: true });
  } catch (error) {
    return accountError(error);
  }
}
