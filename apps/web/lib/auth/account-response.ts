import { z } from "zod";
import { AccountError } from "./accounts";

export function requireSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host") ?? new URL(request.url).host;
  if (request.headers.get("sec-fetch-site") === "cross-site" || (origin && new URL(origin).host !== host)) {
    throw new AccountError("Send changes from the Stemworks app.", 403);
  }
}

export function accountJson(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export function accountError(error: unknown) {
  if (error instanceof AccountError) return accountJson({ error: error.message }, error.status);
  if (error instanceof z.ZodError || error instanceof SyntaxError) return accountJson({ error: "Check the information you entered." }, 400);
  return accountJson({ error: "The account service is temporarily unavailable." }, 503);
}
