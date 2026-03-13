import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { api, internal } from "./_generated/api";

const http = httpRouter();

http.route({
  path: "/confirm",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const url = new URL(request.url);
    const token = url.searchParams.get("token");
    const siteOrigin = process.env.SITE_ORIGIN ?? "http://localhost:4321";

    if (!token) {
      return Response.redirect(`${siteOrigin}/?error=missing_token`, 302);
    }

    try {
      const { email } = await ctx.runMutation(api.subscribers.confirmByToken, { token });
      const digest = await ctx.runQuery(api.digests.getLatest, {});

      if (digest) {
        const payload = {
          title: digest.title,
          videoUrl: digest.videoUrl,
          coffeeBreakSummary: digest.coffeeBreakSummary,
          keyPoints: digest.keyPoints,
          jokes: digest.jokes,
          sponsor: digest.sponsorName
            ? {
                name: digest.sponsorName,
                url: digest.sponsorUrl,
                pitch: digest.sponsorPitch ?? "",
              }
            : undefined,
        };
        await ctx.runAction(internal.confirm.sendDigestToEmail, {
          digestId: digest._id,
          email,
          payload,
        });
      }

      return Response.redirect(`${siteOrigin}/?confirmed=1`, 302);
    } catch (error) {
      return Response.redirect(`${siteOrigin}/?error=invalid_token`, 302);
    }
  }),
});

export default http;
