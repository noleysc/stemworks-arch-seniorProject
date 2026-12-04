import nodemailer from "nodemailer";
import { toBuffer } from "qrcode";

type GmailMessage = {
  senderName: string;
  to: string[];
  subject: string;
  text: string;
  replyTo?: string;
  headers?: Record<string, string>;
  icalEvent?: { method: string; content: string };
  ticketCode?: string;
};

export async function sendViaGmail(config: { from: string; appPassword: string }, message: GmailMessage) {
  const transport = nodemailer.createTransport({
    host: "smtp.gmail.com", port: 465, secure: true,
    auth: { user: config.from, pass: config.appPassword },
    dnsTimeout: 5_000, connectionTimeout: 5_000, greetingTimeout: 5_000, socketTimeout: 8_000,
    disableFileAccess: true, disableUrlAccess: true,
  });
  const result = await transport.sendMail({
    from: { name: message.senderName, address: config.from },
    to: message.to.map((address) => ({ name: "", address })),
    replyTo: message.replyTo ? { name: "", address: message.replyTo } : undefined,
    subject: message.subject, text: message.text, headers: message.headers, icalEvent: message.icalEvent,
    attachments: message.ticketCode ? [{
      filename: "ticket-qr.png", content: await toBuffer(message.ticketCode, { width: 280 }), contentType: "image/png",
    }] : undefined,
  });
  if (result.accepted.length !== message.to.length) throw new Error("SMTP recipient not accepted");
  return result.messageId;
}
