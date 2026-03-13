"use node";

import OpenAI from "openai";
import { zodResponseFormat } from "openai/helpers/zod";
import Parser from "rss-parser";
import { Resend } from "resend";
import { YoutubeTranscript } from "youtube-transcript";
import { v } from "convex/values";
import { z } from "zod";

import { api, internal } from "./_generated/api";
import { action, internalAction } from "./_generated/server";

const THEO_CHANNEL_ID = process.env.THEO_CHANNEL_ID ?? "UCbRP3c757lWg9M-U7TyEkXA";
const THEO_CHANNEL_HANDLE_URL = "https://www.youtube.com/@t3dotgg/videos";
const DEFAULT_CHANNEL_URL = "https://www.youtube.com/@t3dotgg";
const DEFAULT_FROM_EMAIL = "hello@payping.space";

const sponsorSchema = z.object({
  name: z.string().min(1),
  url: z.string().optional().nullable(),
  pitch: z.string().min(1),
});

const digestSchema = z.object({
  title: z.string().min(1),
  coffeeBreakSummary: z.string().min(120),
  keyPoints: z.array(z.string()).min(4).max(7),
  jokes: z.array(z.string()).max(5),
  sponsor: sponsorSchema.optional().nullable(),
});

type TranscriptPayload = {
  videoId: string;
  title?: string;
  videoUrl?: string;
  publishedAt?: number;
  transcript: string;
  transcriptSource: "youtube" | "sample" | "manual";
  deliverEmails?: boolean;
};

type ChannelVideo = {
  videoId: string;
  title: string;
  videoUrl: string;
  publishedAt: number;
};

const parser = new Parser({
  customFields: {
    item: ["yt:videoId"],
  },
});

function requireEnv(name: string) {
  const value = process.env[name];

  if (!value) {
    throw new Error(`${name} is missing.`);
  }

  return value;
}

function createOpenAIClient() {
  return new OpenAI({
    apiKey: requireEnv("OPENAI_API_KEY"),
  });
}

function createResendClient() {
  return new Resend(requireEnv("RESEND_API_KEY"));
}

function normalizeTranscript(transcript: string) {
  return transcript.replace(/\s+/g, " ").trim();
}

function countWords(transcript: string) {
  return transcript.split(/\s+/).filter(Boolean).length;
}

function normalizeUrl(url?: string | null) {
  if (!url) {
    return undefined;
  }

  if (url.startsWith("http://") || url.startsWith("https://")) {
    return url;
  }

  return `https://${url}`;
}

function stripHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function buildDigest(
  client: OpenAI,
  transcript: string,
  title?: string,
  videoUrl?: string,
) {
  const completion = await client.chat.completions.parse({
    model: "gpt-5-mini",
    reasoning_effort: "low",
    max_completion_tokens: 900,
    messages: [
      {
        role: "system",
        content:
          "You turn Theo Browne transcripts into punchy email digests. The summary must fit a five minute coffee break while still preserving the important ideas. Mention the sponsor and link if known. Keep the voice crisp, useful, and compact. Capture Theo's jokes separately. Never write the sign-off because the system appends it later.",
      },
      {
        role: "user",
        content: `Video title: ${title ?? "Infer the best title from the transcript if needed"}
Video URL: ${videoUrl ?? DEFAULT_CHANNEL_URL}

Transcript:
${transcript}`,
      },
    ],
    response_format: zodResponseFormat(digestSchema, "theo_digest"),
  });

  const parsed = completion.choices[0]?.message.parsed;

  if (!parsed) {
    throw new Error("OpenAI did not return a digest.");
  }

  return {
    ...parsed,
    sponsor: parsed.sponsor
      ? {
          ...parsed.sponsor,
          url: normalizeUrl(parsed.sponsor.url ?? undefined),
        }
      : null,
  };
}

async function fetchTranscriptForVideo(videoId: string) {
  const entries = await YoutubeTranscript.fetchTranscript(videoId);
  return normalizeTranscript(entries.map((entry) => entry.text).join(" "));
}

function parsePublishedAt(value?: string) {
  if (!value) {
    return Date.now();
  }

  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp) ? Date.now() : timestamp;
}

function dedupeVideos(videos: ChannelVideo[]) {
  const seen = new Set<string>();

  return videos.filter((video) => {
    if (seen.has(video.videoId)) {
      return false;
    }

    seen.add(video.videoId);
    return true;
  });
}

async function fetchFromRss(): Promise<ChannelVideo[]> {
  const response = await fetch(
    `https://www.youtube.com/feeds/videos.xml?channel_id=${THEO_CHANNEL_ID}`,
    {
      headers: {
        Accept: "application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
        "User-Agent": "t3-in-your-inbox/1.0",
      },
    },
  );

  if (!response.ok) {
    throw new Error(`RSS feed returned ${response.status}.`);
  }

  const xml = await response.text();
  const feed = await parser.parseString(xml);

  return dedupeVideos(
    (feed.items ?? []).map((item) => {
      const fallbackId = item.id?.split(":").at(-1) ?? "";

      return {
        videoId: String((item as Record<string, string>)["yt:videoId"] ?? fallbackId),
        title: item.title ?? "Theo upload",
        videoUrl: item.link ?? `${DEFAULT_CHANNEL_URL}`,
        publishedAt: parsePublishedAt(item.pubDate),
      };
    }),
  ).filter((item) => item.videoId);
}

function extractHtmlVideos(html: string) {
  const regex =
    /"videoId":"([^"]+)".{0,1800}?"title":\{"runs":\[\{"text":"([^"]+)"\}\].{0,1800}?"publishedTimeText":\{"simpleText":"([^"]+)"/gs;
  const videos: ChannelVideo[] = [];

  for (const match of html.matchAll(regex)) {
    const [, videoId, rawTitle] = match;

    videos.push({
      videoId,
      title: rawTitle.replace(/\\u0026/g, "&"),
      videoUrl: `https://www.youtube.com/watch?v=${videoId}`,
      publishedAt: Date.now(),
    });
  }

  return dedupeVideos(videos);
}

async function fetchFromHtml(): Promise<ChannelVideo[]> {
  const response = await fetch(THEO_CHANNEL_HANDLE_URL, {
    headers: {
      "User-Agent": "t3-in-your-inbox/1.0",
    },
  });

  if (!response.ok) {
    throw new Error(`Channel page returned ${response.status}.`);
  }

  const html = await response.text();
  const videos = extractHtmlVideos(html);

  if (videos.length === 0) {
    throw new Error("Could not parse Theo's videos page.");
  }

  return videos;
}

async function fetchLatestTheoVideos() {
  try {
    const rssVideos = await fetchFromRss();

    if (rssVideos.length > 0) {
      return rssVideos;
    }
  } catch (error) {
    console.warn("RSS fetch failed, falling back to HTML", error);
  }

  return fetchFromHtml();
}

function renderEmailHtml(input: {
  title: string;
  videoUrl: string;
  coffeeBreakSummary: string;
  keyPoints: string[];
  jokes: string[];
  sponsor?: {
    name: string;
    url?: string;
    pitch: string;
  } | null;
}) {
  const sponsorLine = input.sponsor
    ? `<p style="margin:0 0 18px;color:#f1e9df;">Sponsor: <strong>${stripHtml(input.sponsor.name)}</strong>${
        input.sponsor.url
          ? ` · <a href="${stripHtml(input.sponsor.url)}" style="color:#f1e9df;">${stripHtml(
              input.sponsor.url,
            )}</a>`
          : ""
      }<br />${stripHtml(input.sponsor.pitch)}</p>`
    : "";

  const jokesLine = input.jokes.length
    ? `<h3 style="margin:22px 0 8px;font-size:14px;letter-spacing:0.08em;text-transform:uppercase;color:#a89e96;">Theo's jokes</h3><ul style="margin:0 0 18px;padding-left:18px;">${input.jokes
        .map((joke) => `<li style="margin:0 0 8px;">${stripHtml(joke)}</li>`)
        .join("")}</ul>`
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
        <ul style="margin:0 0 18px;padding-left:18px;">
          ${input.keyPoints
            .map((point) => `<li style="margin:0 0 8px;">${stripHtml(point)}</li>`)
            .join("")}
        </ul>
        ${jokesLine}
        <p style="margin:20px 0 0;color:#f1e9df;">Cya nerds.</p>
      </div>
    </div>
  `;
}

function renderEmailText(input: {
  title: string;
  videoUrl: string;
  coffeeBreakSummary: string;
  keyPoints: string[];
  jokes: string[];
  sponsor?: {
    name: string;
    url?: string;
    pitch: string;
  } | null;
}) {
  const sponsor = input.sponsor
    ? `Sponsor: ${input.sponsor.name}${
        input.sponsor.url ? ` (${input.sponsor.url})` : ""
      }\n${input.sponsor.pitch}\n\n`
    : "";

  const jokes = input.jokes.length
    ? `Theo's jokes:\n${input.jokes.map((joke) => `- ${joke}`).join("\n")}\n\n`
    : "";

  return `${input.title}\n${input.videoUrl}\n\n${sponsor}5 minute coffee break:\n${
    input.coffeeBreakSummary
  }\n\nWhat mattered:\n${input.keyPoints.map((point) => `- ${point}`).join("\n")}\n\n${jokes}Cya nerds.`;
}

async function sendDigestEmails(
  ctx: any,
  digestId: any,
  emailPayload: {
    title: string;
    videoUrl: string;
    coffeeBreakSummary: string;
    keyPoints: string[];
    jokes: string[];
    sponsor?: {
      name: string;
      url?: string;
      pitch: string;
    } | null;
  },
) {
  const subscribers = await ctx.runQuery(api.subscribers.listForDelivery, {});

  if (subscribers.length === 0) {
    return 0;
  }

  const resend = createResendClient();
  const from = process.env.RESEND_FROM_EMAIL ?? DEFAULT_FROM_EMAIL;
  const deliveredEmails = new Set(
    await ctx.runQuery(api.digests.listDeliveryEmailsForDigest, {
      digestId,
    }),
  );

  let sent = 0;

  for (const subscriber of subscribers) {
    if (deliveredEmails.has(subscriber.email)) {
      continue;
    }

    try {
      const response = await resend.emails.send({
        from,
        to: subscriber.email,
        subject: `${emailPayload.title} · Theo in five minutes`,
        html: renderEmailHtml(emailPayload),
        text: renderEmailText(emailPayload),
      });

      if (response.error) {
        throw new Error(response.error.message);
      }

      await ctx.runMutation(internal.digests.recordDelivery, {
        digestId,
        email: subscriber.email,
        status: "sent",
        resendId: response.data?.id,
      });

      sent += 1;
    } catch (error) {
      await ctx.runMutation(internal.digests.recordDelivery, {
        digestId,
        email: subscriber.email,
        status: "failed",
        error: error instanceof Error ? error.message : "Unknown Resend error.",
      });
    }
  }

  return sent;
}

async function processTranscript(ctx: any, payload: TranscriptPayload) {
  const existing = await ctx.runQuery(api.digests.getByVideoId, {
    videoId: payload.videoId,
  });

  if (existing) {
    return {
      status: "skipped",
      digestId: existing._id,
    };
  }

  const transcript = normalizeTranscript(payload.transcript);
  const openai = createOpenAIClient();
  const digest = await buildDigest(openai, transcript, payload.title, payload.videoUrl);
  const digestId = await ctx.runMutation(internal.digests.upsertDigest, {
    videoId: payload.videoId,
    title: digest.title,
    videoUrl: payload.videoUrl ?? `${DEFAULT_CHANNEL_URL}`,
    publishedAt: payload.publishedAt ?? Date.now(),
    transcriptSource: payload.transcriptSource,
    coffeeBreakSummary: digest.coffeeBreakSummary,
    keyPoints: digest.keyPoints,
    jokes: digest.jokes,
    sponsorName: digest.sponsor?.name,
    sponsorUrl: digest.sponsor?.url ?? undefined,
    sponsorPitch: digest.sponsor?.pitch,
    transcriptWordCount: countWords(transcript),
    processedAt: Date.now(),
  });

  let deliveries = 0;

  if (payload.deliverEmails !== false) {
    deliveries = await sendDigestEmails(ctx, digestId, {
      title: digest.title,
      videoUrl: payload.videoUrl ?? `${DEFAULT_CHANNEL_URL}`,
      coffeeBreakSummary: digest.coffeeBreakSummary,
      keyPoints: digest.keyPoints,
      jokes: digest.jokes,
      sponsor: digest.sponsor
        ? {
            name: digest.sponsor.name,
            url: digest.sponsor.url ?? undefined,
            pitch: digest.sponsor.pitch,
          }
        : null,
    });
  }

  return {
    status: "processed",
    digestId,
    deliveries,
  };
}

export const processTranscriptJob = internalAction({
  args: {
    videoId: v.string(),
    transcript: v.string(),
    title: v.optional(v.string()),
    videoUrl: v.optional(v.string()),
    publishedAt: v.optional(v.number()),
    transcriptSource: v.union(v.literal("youtube"), v.literal("sample"), v.literal("manual")),
    deliverEmails: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    return processTranscript(ctx, {
      videoId: args.videoId,
      title: args.title,
      videoUrl: args.videoUrl ?? DEFAULT_CHANNEL_URL,
      publishedAt: args.publishedAt,
      transcript: args.transcript,
      transcriptSource: args.transcriptSource,
      deliverEmails: args.deliverEmails,
    });
  },
});

export const ingestSampleTranscript = action({
  args: {
    sourceId: v.string(),
    transcript: v.string(),
    title: v.optional(v.string()),
    videoUrl: v.optional(v.string()),
    publishedAt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.runQuery(api.digests.getByVideoId, {
      videoId: args.sourceId,
    });

    if (existing) {
      return {
        status: "skipped",
        digestId: existing._id,
      };
    }

    await ctx.scheduler.runAfter(0, internal.theoWorkflow.processTranscriptJob, {
      videoId: args.sourceId,
      title: args.title,
      videoUrl: args.videoUrl ?? DEFAULT_CHANNEL_URL,
      publishedAt: args.publishedAt,
      transcript: args.transcript,
      transcriptSource: "sample",
      deliverEmails: false,
    });

    return {
      status: "queued",
      videoId: args.sourceId,
    };
  },
});

export const pollTheoChannel = action({
  args: {},
  handler: async (ctx) => {
    const videos = await fetchLatestTheoVideos();
    const latestVideos = videos.slice(0, 3);
    const results = [];

    for (const video of latestVideos) {
      const existing = await ctx.runQuery(api.digests.getByVideoId, {
        videoId: video.videoId,
      });

      if (existing) {
        results.push({
          status: "skipped",
          videoId: video.videoId,
          digestId: existing._id,
        });
        continue;
      }

      try {
        const transcript = await fetchTranscriptForVideo(video.videoId);
        await ctx.scheduler.runAfter(0, internal.theoWorkflow.processTranscriptJob, {
          videoId: video.videoId,
          title: video.title,
          videoUrl: video.videoUrl,
          publishedAt: video.publishedAt,
          transcript,
          transcriptSource: "youtube",
          deliverEmails: true,
        });

        results.push({
          status: "queued",
          videoId: video.videoId,
        });
      } catch (error) {
        results.push({
          status: "failed",
          videoId: video.videoId,
          error: error instanceof Error ? error.message : "Unknown transcript error.",
        });
      }
    }

    return {
      checked: latestVideos.length,
      results,
    };
  },
});
