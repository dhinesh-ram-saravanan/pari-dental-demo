import { fill, fmtD, inr } from '../core/format.js';
import { bal } from '../features/billing/balance.js';
// On a phone, wa.me opens the WhatsApp app. On a desk PC, wa.me stops on a "Continue to chat" page and loses the chat
// if WhatsApp Web asks to log in, so the PC goes straight to WhatsApp Web's own address, which opens the chat.
const onPhone = () => typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
export const waUrl = (number, msg) => {
  const n = '91' + String(number || '').replace(/\D/g, '').slice(-10), t = encodeURIComponent(msg);
  return onPhone() ? `https://wa.me/${n}?text=${t}` : `https://web.whatsapp.com/send?phone=${n}&text=${t}`;
};
export const waLink = (p, msg) => waUrl(p.mobile, msg);
// WhatsApp Web always opens in the same tab: a second tab makes it say "WhatsApp is open in another window".
export const linkTarget = (href) => (/whatsapp\.com|wa\.me/.test(href) ? { target: 'pari-whatsapp' } : /^https?:/.test(href) ? { target: '_blank', rel: 'noopener noreferrer' } : {});
// Contact actions for a ⋯ menu; none when the patient has no mobile on file (old imported records).
export const contactItems = (p, msg, again = '') => (p.mobile
  ? [{ label: 'WhatsApp' + again, href: waLink(p, msg) }, { label: 'Call' + again, href: 'tel:+91' + p.mobile }]
  : p.office ? [{ label: `Call office phone ${p.office}`, href: 'tel:' + p.office }] : []);
export const remind = (db, p, date, reason, time) => fill(db.clinic.template, { name: p.name, clinic: db.clinic.name, reason: reason || 'check-up', date: fmtD(date) + (time ? ' at ' + time : ''), phone: db.clinic.phone });
export const dueMsg = (db, p) => `Hello ${p.name}, a balance of ${inr(bal(db, p.id))} is pending at ${db.clinic.name}. You can pay at your next visit. Thank you.`;
