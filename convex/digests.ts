import { internalMutation, query } from "./_generated/server";
import { v } from "convex/values";

export const listRecent = query({
  args: {
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    return ctx.db
      .query("digests")
      .withIndex("by_published_at")
      .order("desc")
      .take(args.limit ?? 5);
  },
});

export const getLatest = query({
  args: {},
  handler: async (ctx) => {
    return ctx.db
      .query("digests")
      .withIndex("by_published_at")
      .order("desc")
      .first();
  },
});

export const getByVideoId = query({
  args: {
    videoId: v.string(),
  },
  handler: async (ctx, args) => {
    return ctx.db
      .query("digests")
      .withIndex("by_video_id", (query) => query.eq("videoId", args.videoId))
      .unique();
  },
});

export const upsertDigest = internalMutation({
  args: {
    videoId: v.string(),
    title: v.string(),
    videoUrl: v.string(),
    publishedAt: v.number(),
    transcriptSource: v.union(v.literal("youtube"), v.literal("sample"), v.literal("manual")),
    coffeeBreakSummary: v.string(),
    keyPoints: v.array(v.string()),
    jokes: v.array(v.string()),
    sponsorName: v.optional(v.string()),
    sponsorUrl: v.optional(v.string()),
    sponsorPitch: v.optional(v.string()),
    transcriptWordCount: v.number(),
    processedAt: v.number(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("digests")
      .withIndex("by_video_id", (query) => query.eq("videoId", args.videoId))
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, args);
      return existing._id;
    }

    return ctx.db.insert("digests", args);
  },
});

export const listDeliveryEmailsForDigest = query({
  args: {
    digestId: v.id("digests"),
  },
  handler: async (ctx, args) => {
    const deliveries = await ctx.db
      .query("deliveries")
      .withIndex("by_digest_email", (query) => query.eq("digestId", args.digestId))
      .collect();

    return deliveries.map((delivery) => delivery.email);
  },
});

export const recordDelivery = internalMutation({
  args: {
    digestId: v.id("digests"),
    email: v.string(),
    status: v.union(v.literal("sent"), v.literal("failed")),
    resendId: v.optional(v.string()),
    error: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("deliveries")
      .withIndex("by_digest_email", (query) =>
        query.eq("digestId", args.digestId).eq("email", args.email),
      )
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, {
        ...args,
        sentAt: Date.now(),
      });

      return existing._id;
    }

    return ctx.db.insert("deliveries", {
      ...args,
      sentAt: Date.now(),
    });
  },
});
