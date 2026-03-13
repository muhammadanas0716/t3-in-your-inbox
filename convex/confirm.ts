"use node";

import { Resend } from "resend";
import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";

const DEFAULT_FROM_EMAIL = "hello@payping.space";

function stripHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderDigestHtml(input: {
  title: string;
  videoUrl: string;
  coffeeBreakSummary: string;
  keyPoints: string[];
  jokes: string[];
  sponsor?: { name: string; url?: string; pitch: string } | null;
}) {
  const sponsorLine = input.sponsor
    ? `<p style="margin:0 0 18px;color:#f1e9df;">Sponsor: <strong>${stripHtml(input.sponsor.name)}</strong>${input.sponsor.url ? ` · <a href="${stripHtml(input.sponsor.url)}" style="color:#f1e9df;">${stripHtml(input.sponsor.url)}</a>` : ""}<br />${stripHtml(input.sponsor.pitch)}</p>`
    : "";
  const jokesLine = input.jokes.length
    ? `<h3 style="margin:22px 0 8px;font-size:14px;letter-spacing:0.08em;text-transform:uppercase;color:#a89e96;">Theo's jokes</h3><ul style="margin:0 0 18px;padding-left:18px;">${input.jokes.map((j) => `<li style="margin:0 0 8px;">${stripHtml(j)}</li>`).join("")}</ul>`
    : "";
  return `
    <div style="background:#211C25;padding:32px 20px;font-family:IBM Plex Mono, Menlo, monospace;color:#f7f1ec;">
      <div style="max-width:640px;margin:0 auto;border:1px solid rgba(247,241,236,0.12);padding:28px;border-radius:24px;background:rgba(255,255,255,0.03);">
        <p style="margin:0 0 12px;color:#a89e96;letter-spacing:0.12em;text-transform:uppercase;font-size:12px;">t3-in-your-inbox</p>
        <h1 style="margin:0 0 10px;font-size:28px;line-height:1.15;">${stripHtml(input.title)}</h1>
        <p style="margin:0 0 18px;"><a href="${stripHtml(input.videoUrl)}" style="color:#f1e9df;">Watch on YouTube</a></p>
        ${sponsorLine}
        <h2 style="margin:0 0 10px;font-size:14px;letter-spacing:0.08em;text-transform:uppercase;color:#a89e96;">5 minute coffee break</h2>
        <p style="margin:0 0 18px;line-height:1.8;color:#f1e9df;">${stripHtml(input.coffeeBreakSummary)}</p>
        <h3 style="margin:22px 0 8px;font-size:14px;letter-spacing:0.08em;text-transform:uppercase;color:#a89e96;">What mattered</h3>
        <ul style="margin:0 0 18px;padding-left:18px;">${input.keyPoints.map((p) => `<li style="margin:0 0 8px;">${stripHtml(p)}</li>`).join("")}</ul>
        ${jokesLine}
        <p style="margin:20px 0 0;color:#f1e9df;">Cya nerds.</p>
      </div>
    </div>
  `;
}

function renderDigestText(input: {
  title: string;
  videoUrl: string;
  coffeeBreakSummary: string;
  keyPoints: string[];
  jokes: string[];
  sponsor?: { name: string; url?: string; pitch: string } | null;
}) {
  const sponsor = input.sponsor ? `Sponsor: ${input.sponsor.name}${input.sponsor.url ? ` (${input.sponsor.url})` : ""}\n${input.sponsor.pitch}\n\n` : "";
  const jokes = input.jokes.length ? `Theo's jokes:\n${input.jokes.map((j) => `- ${j}`).join("\n")}\n\n` : "";
  return `${input.title}\n${input.videoUrl}\n\n${sponsor}5 minute coffee break:\n${input.coffeeBreakSummary}\n\nWhat mattered:\n${input.keyPoints.map((p) => `- ${p}`).join("\n")}\n\n${jokes}Cya nerds.`;
}

export const sendDigestToEmail = internalAction({
  args: {
    digestId: v.id("digests"),
    email: v.string(),
    payload: v.object({
      title: v.string(),
      videoUrl: v.string(),
      coffeeBreakSummary: v.string(),
      keyPoints: v.array(v.string()),
      jokes: v.array(v.string()),
      sponsor: v.optional(
        v.object({
          name: v.string(),
          url: v.optional(v.string()),
          pitch: v.string(),
        }),
      ),
    }),
  },
  handler: async (ctx, args) => {
    const resend = new Resend(process.env.RESEND_API_KEY!);
    const from = process.env.RESEND_FROM_EMAIL ?? DEFAULT_FROM_EMAIL;
    const sponsor = args.payload.sponsor ? { name: args.payload.sponsor.name, url: args.payload.sponsor.url, pitch: args.payload.sponsor.pitch } : null;

    try {
      const response = await resend.emails.send({
        from,
        to: args.email,
        subject: `${args.payload.title} · Theo in five minutes`,
        html: renderDigestHtml({ ...args.payload, sponsor }),
        text: renderDigestText({ ...args.payload, sponsor }),
      });

      if (response.error) throw new Error(response.error.message);

      await ctx.runMutation(internal.digests.recordDelivery, {
        digestId: args.digestId,
        email: args.email,
        status: "sent",
        resendId: response.data?.id,
      });
      return { ok: true };
    } catch (error) {
      await ctx.runMutation(internal.digests.recordDelivery, {
        digestId: args.digestId,
        email: args.email,
        status: "failed",
        error: error instanceof Error ? error.message : "Unknown error",
      });
      throw error;
    }
  },
});
