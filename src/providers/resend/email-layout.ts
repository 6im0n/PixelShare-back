import type { Language } from '../../shared/types';

export type Email = { subject: string; html: string };

const COMMON = {
  en: { hello: 'Hi', copyLink: 'Or copy this link:' },
  fr: { hello: 'Bonjour', copyLink: 'Ou copiez ce lien :' },
} satisfies Record<Language, unknown>;

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeUrl(value: string): string {
  try {
    const u = new URL(value);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '#';
    return escapeHtml(u.toString());
  } catch {
    return '#';
  }
}

/** `bodyHtml` and `extraHtml` are inserted as is: escape every user value in them first. */
export function renderEmail(opts: {
  language: Language;
  subject: string;
  name: string;
  bodyHtml: string;
  button: string;
  link: string;
  extraHtml?: string;
  note?: string;
}): Email {
  const text = COMMON[opts.language];
  const link = safeUrl(opts.link);
  const html = `<!DOCTYPE html>
<html lang="${opts.language}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(opts.subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:Inter,Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:40px 16px;">
    <tr><td align="center">
      <table width="100%" style="max-width:520px;background:#ffffff;border-radius:12px;padding:40px 36px;box-shadow:0 1px 4px rgba(0,0,0,.08);" cellpadding="0" cellspacing="0">
        <tr><td style="padding-bottom:24px;border-bottom:1px solid #e4e4e7;">
          <span style="font-size:20px;font-weight:800;letter-spacing:-.02em;color:#18181b;">PixelShare</span>
        </td></tr>
        <tr><td style="padding-top:28px;padding-bottom:8px;">
          <p style="margin:0;font-size:15px;color:#3f3f46;">${text.hello} <strong>${escapeHtml(opts.name)}</strong>,</p>
        </td></tr>
        <tr><td style="padding-bottom:28px;">
          <p style="margin:0;font-size:15px;color:#52525b;line-height:1.6;">${opts.bodyHtml}</p>
        </td></tr>
        <tr><td style="padding-bottom:28px;" align="center">
          <a href="${link}" style="display:inline-block;background:#6366f1;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;padding:12px 32px;border-radius:8px;">${escapeHtml(opts.button)}</a>
        </td></tr>
        ${opts.extraHtml ?? ''}
        ${opts.note ? `<tr><td style="padding-bottom:20px;"><p style="margin:0;font-size:13px;color:#a1a1aa;line-height:1.6;">${escapeHtml(opts.note)}</p></td></tr>` : ''}
        <tr><td style="padding-top:20px;border-top:1px solid #e4e4e7;">
          <p style="margin:0;font-size:12px;color:#a1a1aa;">${text.copyLink} ${link}</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
  return { subject: opts.subject, html };
}
