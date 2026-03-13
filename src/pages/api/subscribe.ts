import type { APIRoute } from "astro";
import { ConvexHttpClient } from "convex/browser";
import { Resend } from "resend";

import { api } from "../../../convex/_generated/api";
import { renderConfirmationHtml } from "../../lib/email";

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  const convexUrl = import.meta.env.PUBLIC_CONVEX_URL ?? import.meta.env.CONVEX_URL;
  const resendKey = import.meta.env.RESEND_API_KEY ?? process.env.RESEND_API_KEY;
  const fromEmail = import.meta.env.RESEND_FROM_EMAIL ?? process.env.RESEND_FROM_EMAIL ?? "hello@payping.space";

  if (!convexUrl) {
    return new Response(
      JSON.stringify({ error: "PUBLIC_CONVEX_URL or CONVEX_URL is missing." }),
      { status: 503, headers: { "Content-Type": "application/json" } },
    );
  }

  let email = "";

  try {
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const body = await request.json();
      email = String(body.email ?? "");
    } else {
      const body = await request.formData();
      email = String(body.get("email") ?? "");
    }

    const client = new ConvexHttpClient(convexUrl);
    const result = await client.mutation(api.subscribers.subscribe, { email });

    if (result.needsConfirmation && result.token && result.email && resendKey) {
      const convexUrl = import.meta.env.PUBLIC_CONVEX_URL ?? process.env.PUBLIC_CONVEX_URL ?? "";
      const convexSiteUrl = convexUrl.replace(".convex.cloud", ".convex.site").replace(".cloud", ".site");
      const confirmUrl = convexSiteUrl ? `${convexSiteUrl}/confirm?token=${result.token}` : `${new URL(request.url).origin}/api/confirm?token=${result.token}`;
      const resend = new Resend(resendKey);
      await resend.emails.send({
        from: fromEmail,
        to: result.email,
        subject: "Confirm your subscription · t3-in-your-inbox",
        html: renderConfirmationHtml(confirmUrl),
      });
    }

    const message = result.needsConfirmation
      ? "Check your inbox for a confirmation email. Reply to it to start receiving updates."
      : "You're already on the list.";
    return new Response(
      JSON.stringify({ ok: true, message, needsConfirmation: result.needsConfirmation }),
      { headers: { "Content-Type": "application/json" } },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not subscribe.";
    return new Response(JSON.stringify({ error: message }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }
};
