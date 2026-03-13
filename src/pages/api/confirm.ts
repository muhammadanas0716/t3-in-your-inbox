import type { APIRoute } from "astro";

export const prerender = false;

export const GET: APIRoute = async ({ request, redirect }) => {
  const url = new URL(request.url);
  const token = url.searchParams.get("token");

  if (!token) {
    return redirect("/?error=missing_token", 302);
  }

  const convexUrl = import.meta.env.PUBLIC_CONVEX_URL ?? process.env.PUBLIC_CONVEX_URL ?? "";
  const convexSiteUrl = convexUrl.replace(".convex.cloud", ".convex.site").replace(".cloud", ".site");

  if (convexSiteUrl) {
    return redirect(`${convexSiteUrl}/confirm?token=${token}`, 302);
  }

  return redirect("/?error=config", 302);
};
