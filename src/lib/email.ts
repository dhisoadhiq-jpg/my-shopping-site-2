import 'server-only';
import { env } from '@/lib/env';
import { money, dateTime, REJECT_REASONS } from '@/lib/format';
import { orderLink } from '@/lib/order-access';

// Emails go through Resend's HTTP API. Without an API key (development)
// they are printed to the terminal instead.

type Email = { to: string | string[]; subject: string; text: string; html: string };

export async function sendEmail({ to, subject, text, html }: Email): Promise<void> {
  const recipients = (Array.isArray(to) ? to : [to]).filter(Boolean);
  if (recipients.length === 0) return;
  if (!env.resendApiKey) {
    console.info(`\n[email] To: ${recipients.join(', ')}\n[email] Subject: ${subject}\n${text}\n`);
    return;
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.resendApiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.emailFrom, to: recipients, subject, text, html }),
      cache: 'no-store',
    });
    if (!res.ok) console.error('Email failed', res.status, await res.text());
  } catch (e) {
    // Email problems must never break an order; they are logged instead.
    console.error('Email failed', e);
  }
}

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function layout(title: string, paragraphs: string[], cta?: { label: string; url: string }) {
  const body = paragraphs.map((p) => `<p style="margin:0 0 14px">${p}</p>`).join('');
  const button = cta
    ? `<p style="margin:20px 0"><a href="${esc(cta.url)}" style="background:#0f766e;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none;display:inline-block">${esc(cta.label)}</a></p>`
    : '';
  return `<!doctype html><html><body style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#1f2937;background:#f8fafc;padding:24px">
<div style="max-width:560px;margin:auto;background:#fff;border-radius:12px;padding:28px">
<h1 style="font-size:20px;margin:0 0 16px">${esc(title)}</h1>${body}${button}
<p style="color:#6b7280;font-size:12px;margin-top:28px">Fihaara · This email was sent about your order.</p></div></body></html>`;
}

export type OrderForEmail = {
  id: string;
  order_number: string;
  customer_name: string;
  email: string;
  total: number;
  payment_due_at: string;
  reject_reason?: string | null;
  reject_note?: string | null;
};

export type BankAccount = { bank_name: string; account_name: string; account_number: string };

export async function emailOrderPlaced(order: OrderForEmail, banks: BankAccount[]) {
  const link = orderLink(order.order_number, order.id);
  const bankLines = banks.map((b) => `${b.bank_name} · ${b.account_name} · ${b.account_number}`);
  const text = [
    `Hi ${order.customer_name},`,
    `Thank you for your order ${order.order_number}. Total to pay: ${money(order.total)}.`,
    `Please transfer to one of these accounts and use ${order.order_number} as the reference:`,
    ...bankLines,
    `Then upload your bank slip before ${dateTime(order.payment_due_at)}: ${link}`,
    'Orders without a slip by then are cancelled automatically.',
  ].join('\n\n');
  await sendEmail({
    to: order.email,
    subject: `Order ${order.order_number}: please pay ${money(order.total)}`,
    text,
    html: layout(
      `Thank you for your order ${order.order_number}`,
      [
        `Hi ${esc(order.customer_name)}, your total is <strong>${esc(money(order.total))}</strong>.`,
        `Transfer to one of these accounts and use <strong>${esc(order.order_number)}</strong> as the reference:`,
        bankLines.map(esc).join('<br>'),
        `Upload your bank slip before <strong>${esc(dateTime(order.payment_due_at))}</strong>. Orders without a slip by then are cancelled automatically.`,
      ],
      { label: 'Upload bank slip', url: link },
    ),
  });
}

export async function emailSlipReceived(order: OrderForEmail) {
  const link = orderLink(order.order_number, order.id);
  await sendEmail({
    to: order.email,
    subject: `Order ${order.order_number}: slip received`,
    text: `Hi ${order.customer_name},\n\nWe received your bank slip for ${order.order_number}. We will confirm your payment soon.\n\n${link}`,
    html: layout(`We received your slip`, [`Hi ${esc(order.customer_name)}, we will check your payment for ${esc(order.order_number)} and let you know.`], {
      label: 'View order',
      url: link,
    }),
  });
  if (env.orderAlertEmails.length) {
    const adminUrl = `${env.siteUrl}/admin/orders/${order.id}`;
    await sendEmail({
      to: env.orderAlertEmails,
      subject: `Slip uploaded: ${order.order_number} (${money(order.total)})`,
      text: `A bank slip was uploaded for ${order.order_number}. Review it: ${adminUrl}`,
      html: layout(`Slip uploaded for ${order.order_number}`, [`Total ${esc(money(order.total))}.`], { label: 'Review order', url: adminUrl }),
    });
  }
}

export async function emailStatusChange(order: OrderForEmail, status: string, note?: string | null) {
  const link = orderLink(order.order_number, order.id);
  const name = esc(order.customer_name);
  let subject = '';
  let title = '';
  let lines: string[] = [];
  switch (status) {
    case 'approved':
      subject = `Order ${order.order_number}: payment confirmed`;
      title = 'Payment confirmed';
      lines = [`Hi ${name}, we confirmed your payment for ${esc(order.order_number)} and are preparing your delivery.`];
      break;
    case 'delivered':
      subject = `Order ${order.order_number}: delivered`;
      title = 'Your order was delivered';
      lines = [`Hi ${name}, your order ${esc(order.order_number)} has been delivered. Thank you for shopping with us.`];
      break;
    case 'pending':
      subject = `Order ${order.order_number}: please upload a new slip`;
      title = 'We need a new bank slip';
      lines = [
        `Hi ${name}, we could not confirm your payment for ${esc(order.order_number)}.`,
        note ? `Note from our team: ${esc(note)}` : '',
        `Please upload a new slip before ${esc(dateTime(order.payment_due_at))}.`,
      ].filter(Boolean);
      break;
    case 'rejected': {
      const reason = REJECT_REASONS[order.reject_reason ?? ''] ?? 'Cancelled';
      subject = `Order ${order.order_number}: cancelled`;
      title = 'Your order was cancelled';
      lines = [
        `Hi ${name}, your order ${esc(order.order_number)} was cancelled.`,
        `Reason: ${esc(reason)}.`,
        order.reject_note ? `Note: ${esc(order.reject_note)}` : '',
        'If you think this is a mistake, reply to this email.',
      ].filter(Boolean);
      break;
    }
    default:
      return;
  }
  await sendEmail({
    to: order.email,
    subject,
    text: lines.map((l) => l.replace(/<[^>]+>/g, '')).join('\n\n') + `\n\n${link}`,
    html: layout(title, lines, { label: 'View order', url: link }),
  });
}

export async function emailPaymentReminder(order: OrderForEmail) {
  const link = orderLink(order.order_number, order.id);
  await sendEmail({
    to: order.email,
    subject: `Reminder: upload your slip for ${order.order_number}`,
    text: `Hi ${order.customer_name},\n\nPlease pay ${money(order.total)} and upload your bank slip before ${dateTime(order.payment_due_at)}, or the order will be cancelled.\n\n${link}`,
    html: layout(
      'Reminder: your order is waiting for payment',
      [`Please pay <strong>${esc(money(order.total))}</strong> and upload your slip before <strong>${esc(dateTime(order.payment_due_at))}</strong>.`],
      { label: 'Upload bank slip', url: link },
    ),
  });
}
