function stripHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function renderConfirmationHtml(confirmUrl: string) {
  return `
    <div style="background:#211C25;padding:32px 20px;font-family:IBM Plex Mono, Menlo, monospace;color:#f7f1ec;">
      <div style="max-width:640px;margin:0 auto;border:1px solid rgba(247,241,236,0.12);padding:28px;border-radius:24px;background:rgba(255,255,255,0.03);">
        <p style="margin:0 0 12px;color:#a89e96;letter-spacing:0.12em;text-transform:uppercase;font-size:12px;">t3-in-your-inbox</p>
        <h1 style="margin:0 0 18px;font-size:24px;line-height:1.2;">Confirm your subscription</h1>
        <p style="margin:0 0 24px;line-height:1.7;color:#f1e9df;">Reply to this email or click below to confirm and receive the latest Theo digest.</p>
        <a href="${stripHtml(confirmUrl)}" style="display:inline-block;padding:12px 24px;background:rgba(239,225,194,0.2);color:#f7f1ec;text-decoration:none;border-radius:6px;font-size:14px;">Confirm & get latest digest</a>
        <p style="margin:24px 0 0;font-size:12px;color:#a89e96;">Cya nerds.</p>
      </div>
    </div>
  `;
}

export function renderDigestHtml(input: {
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
    ? `<h3 style="margin:22px 0 8px;font-size:14px;letter-spacing:0.08em;text-transform:uppercase;color:#a89e96;">Theo's jokes</h3><ul style="margin:0 0 18px;padding-left:18px;">${input.jokes.map((joke) => `<li style="margin:0 0 8px;">${stripHtml(joke)}</li>`).join("")}</ul>`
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
          ${input.keyPoints.map((point) => `<li style="margin:0 0 8px;">${stripHtml(point)}</li>`).join("")}
        </ul>
        ${jokesLine}
        <p style="margin:20px 0 0;color:#f1e9df;">Cya nerds.</p>
      </div>
    </div>
  `;
}

export function renderDigestText(input: {
  title: string;
  videoUrl: string;
  coffeeBreakSummary: string;
  keyPoints: string[];
  jokes: string[];
  sponsor?: { name: string; url?: string; pitch: string } | null;
}) {
  const sponsor = input.sponsor
    ? `Sponsor: ${input.sponsor.name}${input.sponsor.url ? ` (${input.sponsor.url})` : ""}\n${input.sponsor.pitch}\n\n`
    : "";
  const jokes = input.jokes.length ? `Theo's jokes:\n${input.jokes.map((j) => `- ${j}`).join("\n")}\n\n` : "";
  return `${input.title}\n${input.videoUrl}\n\n${sponsor}5 minute coffee break:\n${input.coffeeBreakSummary}\n\nWhat mattered:\n${input.keyPoints.map((p) => `- ${p}`).join("\n")}\n\n${jokes}Cya nerds.`;
}
