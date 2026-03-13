import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { ConvexHttpClient } from "convex/browser";
import dotenv from "dotenv";

import { api } from "../convex/_generated/api.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "..");
const transcriptsDir = path.resolve(projectRoot, "..", "transcripts");

dotenv.config({
  path: path.join(projectRoot, ".env.local"),
});

const convexUrl = process.env.PUBLIC_CONVEX_URL ?? process.env.CONVEX_URL;

if (!convexUrl) {
  throw new Error("PUBLIC_CONVEX_URL or CONVEX_URL is missing. Add one to .env.local before seeding.");
}

const client = new ConvexHttpClient(convexUrl);

const entries = (await fs.readdir(transcriptsDir))
  .filter((fileName) => fileName.endsWith(".txt"))
  .sort();

const expectedVideoIds = entries.map((fileName) => `sample-${fileName.replace(".txt", "")}`);

for (const [index, fileName] of entries.entries()) {
  const transcript = await fs.readFile(path.join(transcriptsDir, fileName), "utf8");

  const result = await client.action(api.theoWorkflow.ingestSampleTranscript, {
    sourceId: `sample-${fileName.replace(".txt", "")}`,
    title: `Theo sample ${index + 1}`,
    videoUrl: "https://www.youtube.com/@t3dotgg",
    publishedAt: Date.now() - index * 86_400_000,
    transcript,
  });

  console.log(fileName, result.status);
}

const deadline = Date.now() + 10 * 60 * 1000;

while (Date.now() < deadline) {
  const digests = await client.query(api.digests.listRecent, {
    limit: 20,
  });
  const seen = new Set(digests.map((digest) => digest.videoId));
  const completed = expectedVideoIds.filter((videoId) => seen.has(videoId));

  if (completed.length === expectedVideoIds.length) {
    console.log(`All ${completed.length} sample digests are stored.`);
    process.exit(0);
  }

  console.log(`Waiting for digests: ${completed.length}/${expectedVideoIds.length}`);
  await new Promise((resolve) => setTimeout(resolve, 5000));
}

throw new Error("Timed out waiting for sample digests to finish processing.");
