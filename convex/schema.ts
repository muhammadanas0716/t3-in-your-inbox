import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  subscribers: defineTable({
    email: v.string(),
    createdAt: v.number(),
    confirmed: v.optional(v.boolean()),
  }).index("by_email", ["email"]),

  confirmations: defineTable({
    email: v.string(),
    token: v.string(),
    createdAt: v.number(),
  }).index("by_token", ["token"]).index("by_email", ["email"]),

  digests: defineTable({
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
  })
    .index("by_video_id", ["videoId"])
    .index("by_published_at", ["publishedAt"]),

  deliveries: defineTable({
    digestId: v.id("digests"),
    email: v.string(),
    status: v.union(v.literal("sent"), v.literal("failed")),
    resendId: v.optional(v.string()),
    error: v.optional(v.string()),
    sentAt: v.number(),
  }).index("by_digest_email", ["digestId", "email"]),
});
