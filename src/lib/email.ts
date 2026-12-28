import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import nodemailer from "nodemailer";
import { getDictionary, resolveLocale } from "@/i18n";
import type { Dictionary } from "@/i18n/en";
import { isDemo } from "@/lib/demo";
import { getServerEnv, LOCAL_HOSTS } from "@/lib/env";

/** Every kind of email with a subject and a body in the language files. */
export type EmailKind = {
  [K in keyof Dictionary["emails"]]: K extends `${infer Kind}Subject`
    ? `${Kind}Body` extends keyof Dictionary["emails"]
      ? Kind
      : never
    : never;
}[keyof Dictionary["emails"]];

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
}

export interface StoredLocalEmail {
  id: string;
  to: string;
  from: string;
  subject: string;
  text: string;
  sentAt: string;
}

const INBOX_DIR = process.env.LOCAL_INBOX_DIR ?? path.join(process.cwd(), ".local-inbox");

export function getLocalInboxDir(): string {
  return INBOX_DIR;
}

/**
 * Sends a plain-text email via SMTP or writes to the local test inbox directory.
 * Never log message contents or recipient emails to stdout.
 */
export async function sendEmail(message: OutgoingEmail): Promise<{ id: string }> {
  const env = getServerEnv();
  const id = crypto.randomUUID();
  // The line at the top of every page says so.
  if (isDemo) return { id };

  if (env.EMAIL_TRANSPORT === "file") {
    fs.mkdirSync(/* turbopackIgnore: true */ INBOX_DIR, { recursive: true });
    const record: StoredLocalEmail = {
      id,
      to: message.to,
      from: env.EMAIL_FROM,
      subject: message.subject,
      text: message.text,
      sentAt: new Date().toISOString(),
    };
    const filePath = path.join(/* turbopackIgnore: true */ INBOX_DIR, `${Date.now()}-${id}.json`);
    fs.writeFileSync(filePath, JSON.stringify(record, null, 2), "utf8");
    return { id };
  }

  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    // These emails carry sign-in codes. Without this, a server that offers no encryption gets them in plain text.
    requireTLS: !LOCAL_HOSTS.includes(env.SMTP_HOST),
    ...(env.SMTP_USER && env.SMTP_PASS
      ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } }
      : {}),
  });

  await transport.sendMail({
    from: env.EMAIL_FROM,
    to: message.to,
    subject: message.subject,
    text: message.text,
  });

  return { id };
}

/** One short message with a link to each person, in their own language. Nothing about the record goes in it. */
export async function sendLinks(
  people: ReadonlyArray<{ email: string; language: string }>,
  kind: EmailKind,
  path: string
): Promise<void> {
  const link = `${getServerEnv().APP_ORIGIN}${path}`;
  const results = await Promise.allSettled(
    people.map((person) => {
      const text: Dictionary["emails"] = getDictionary(resolveLocale(person.language)).emails;
      return sendEmail({
        to: person.email,
        subject: text[`${kind}Subject`],
        text: `${text[`${kind}Body`]}\n\n${link}`,
      });
    })
  );
  if (results.some((result) => result.status === "rejected")) throw new Error("An email did not go out");
}

export function readLocalInbox(most = 100): StoredLocalEmail[] {
  if (!fs.existsSync(/* turbopackIgnore: true */ INBOX_DIR)) return [];
  const files = fs
    .readdirSync(/* turbopackIgnore: true */ INBOX_DIR)
    .filter((file) => file.endsWith(".json"))
    .sort()
    .reverse();

  const items: StoredLocalEmail[] = [];
  for (const file of files.slice(0, most)) {
    const raw = fs.readFileSync(path.join(/* turbopackIgnore: true */ INBOX_DIR, file), "utf8");
    const parsed = JSON.parse(raw) as StoredLocalEmail;
    items.push(parsed);
  }
  return items;
}

/** True when the message certainly never reached a mail server, so sending it again cannot make a second copy. */
export function neverLeft(err: unknown): boolean {
  const { code, syscall } = err as { code?: string; syscall?: string };
  return code === "EDNS" || code === "EAUTH" || code === "EENVELOPE" || code === "ETLS" || syscall === "connect";
}
