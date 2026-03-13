import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function randomToken() {
  return crypto.randomUUID().replace(/-/g, "");
}

export const subscribe = mutation({
  args: {
    email: v.string(),
  },
  handler: async (ctx, args) => {
    const email = normalizeEmail(args.email);

    if (!isValidEmail(email)) {
      throw new Error("Please enter a valid email address.");
    }

    const existing = await ctx.db
      .query("subscribers")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();

    if (existing?.confirmed) {
      return { subscriberId: existing._id, needsConfirmation: false };
    }

    const token = randomToken();

    if (existing) {
      const old = await ctx.db
        .query("confirmations")
        .withIndex("by_email", (q) => q.eq("email", email))
        .collect();
      for (const r of old) await ctx.db.delete(r._id);
      await ctx.db.insert("confirmations", { email, token, createdAt: Date.now() });
      return { subscriberId: existing._id, needsConfirmation: true, token, email };
    }

    const subscriberId = await ctx.db.insert("subscribers", {
      email,
      createdAt: Date.now(),
      confirmed: false,
    });
    await ctx.db.insert("confirmations", { email, token, createdAt: Date.now() });
    return { subscriberId, needsConfirmation: true, token, email };
  },
});

export const confirmByToken = mutation({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query("confirmations")
      .withIndex("by_token", (q) => q.eq("token", args.token))
      .unique();

    if (!row) {
      throw new Error("Invalid or expired confirmation link.");
    }

    const subscriber = await ctx.db
      .query("subscribers")
      .withIndex("by_email", (q) => q.eq("email", row.email))
      .unique();

    if (!subscriber) {
      throw new Error("Subscriber not found.");
    }

    await ctx.db.patch(subscriber._id, { confirmed: true });
    await ctx.db.delete(row._id);

    const others = await ctx.db
      .query("confirmations")
      .withIndex("by_email", (q) => q.eq("email", row.email))
      .collect();
    for (const r of others) await ctx.db.delete(r._id);

    return { email: row.email };
  },
});

export const listForDelivery = query({
  args: {},
  handler: async (ctx) => {
    return ctx.db
      .query("subscribers")
      .filter((q) => q.neq(q.field("confirmed"), false))
      .collect();
  },
});
