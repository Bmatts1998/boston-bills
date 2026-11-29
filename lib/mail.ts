import { randomInt } from "node:crypto";

export type OutboundMail = {
  to: string;
  subject: string;
  text: string;
};

type TestMessage = OutboundMail & { code?: string };

const testInbox: TestMessage[] = [];

export function mailConfigured(): boolean {
  if (process.env.MAIL_TEST_INBOX === "1") return true;
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS &&
      process.env.MAIL_FROM?.trim(),
  );
}

export function mailFrom(): string {
  return process.env.MAIL_FROM?.trim() || "bills@localhost";
}

export function takeTestInbox(): TestMessage[] {
  return testInbox.splice(0, testInbox.length);
}

export function peekTestInbox(): TestMessage[] {
  return [...testInbox];
}

export function lastTestCode(email: string, subjectIncludes?: string): string {
  const match = [...testInbox]
    .reverse()
    .find(
      (item) =>
        item.to.toLowerCase() === email.toLowerCase() &&
        item.code &&
        (!subjectIncludes || item.subject.includes(subjectIncludes)),
    );
  if (!match?.code) throw new Error("No test email code found.");
  return match.code;
}

export async function sendMail(message: OutboundMail & { code?: string }): Promise<void> {
  if (process.env.MAIL_TEST_INBOX === "1") {
    testInbox.push({ ...message });
    return;
  }
  if (!mailConfigured()) {
    throw new Error("Email sending isn’t set up yet.");
  }
  const nodemailer = (await import("nodemailer")).default;
  const port = Number(process.env.SMTP_PORT || "587");
  const secure =
    process.env.SMTP_SECURE === "true" || process.env.SMTP_SECURE === "1" || port === 465;
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
  await transporter.sendMail({
    from: mailFrom(),
    to: message.to,
    subject: message.subject,
    text: message.text,
  });
}

export function generateEmailCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return "your email";
  const visible = local.slice(0, 1);
  return `${visible}***@${domain}`;
}
