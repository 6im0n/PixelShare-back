import type { Language } from '../../shared/types';
import { escapeHtml, renderEmail, type Email } from './email-layout';

type Base = { language: Language; name: string; link: string };

const strong = (value: string) => `<strong>${escapeHtml(value)}</strong>`;

const IGNORE_NOTE = {
  en: "If you didn't request this, you can safely ignore this email.",
  fr: "Si vous n'êtes pas à l'origine de cette demande, vous pouvez ignorer cet e-mail.",
} satisfies Record<Language, string>;

export function passwordResetEmail(opts: Base): Email {
  const text = {
    en: {
      subject: 'Reset your PixelShare password',
      bodyHtml:
        'We received a request to reset your password. Click the button below to set a new one. This link expires in 1 hour.',
      button: 'Reset password',
      note: "If you didn't request this, you can safely ignore this email. Your password won't change.",
    },
    fr: {
      subject: 'Réinitialisez votre mot de passe PixelShare',
      bodyHtml:
        'Nous avons reçu une demande de réinitialisation de votre mot de passe. Cliquez sur le bouton ci-dessous pour en définir un nouveau. Ce lien expire dans 1 heure.',
      button: 'Réinitialiser le mot de passe',
      note: "Si vous n'êtes pas à l'origine de cette demande, vous pouvez ignorer cet e-mail. Votre mot de passe ne changera pas.",
    },
  }[opts.language];
  return renderEmail({ ...opts, ...text });
}

export function verifyEmail(opts: Base): Email {
  const text = {
    en: {
      subject: 'Verify your PixelShare email',
      bodyHtml: 'Please verify your email address to complete your PixelShare registration.',
      button: 'Verify email address',
    },
    fr: {
      subject: 'Vérifiez votre e-mail PixelShare',
      bodyHtml: 'Veuillez vérifier votre adresse e-mail pour terminer votre inscription sur PixelShare.',
      button: "Vérifier l'adresse e-mail",
    },
  }[opts.language];
  return renderEmail({ ...opts, ...text, note: IGNORE_NOTE[opts.language] });
}

export function emailChangeEmail(opts: Base): Email {
  const text = {
    en: {
      subject: 'Confirm your new PixelShare email',
      bodyHtml:
        'You requested an email address change on PixelShare. Click below to confirm your new address.',
      button: 'Confirm new address',
    },
    fr: {
      subject: 'Confirmez votre nouvel e-mail PixelShare',
      bodyHtml:
        "Vous avez demandé à changer d'adresse e-mail sur PixelShare. Cliquez ci-dessous pour confirmer votre nouvelle adresse.",
      button: 'Confirmer la nouvelle adresse',
    },
  }[opts.language];
  return renderEmail({ ...opts, ...text, note: IGNORE_NOTE[opts.language] });
}

export function adminWelcomeEmail(opts: Base): Email {
  const text = {
    en: {
      subject: 'Welcome to PixelShare — admin account created',
      bodyHtml: 'Your PixelShare admin account has been created. You can now sign in.',
      button: 'Sign in',
    },
    fr: {
      subject: 'Bienvenue sur PixelShare — compte administrateur créé',
      bodyHtml:
        'Votre compte administrateur PixelShare a été créé. Vous pouvez maintenant vous connecter.',
      button: 'Se connecter',
    },
  }[opts.language];
  return renderEmail({ ...opts, ...text });
}

export function photographerSelectionEmail(
  opts: Base & { photographerName: string; libraryName: string },
): Email {
  const photographer = strong(opts.photographerName);
  const library = strong(opts.libraryName);
  const text = {
    en: {
      subject: `${opts.photographerName} sent you a new selection in ${opts.libraryName}`,
      bodyHtml: `${photographer} sent you a new photo selection in ${library}. Open the library to browse, rate, and pick your favorites.`,
      button: 'Open library',
    },
    fr: {
      subject: `${opts.photographerName} vous a envoyé une nouvelle sélection dans ${opts.libraryName}`,
      bodyHtml: `${photographer} vous a envoyé une nouvelle sélection de photos dans ${library}. Ouvrez la galerie pour parcourir, noter et choisir vos préférées.`,
      button: 'Ouvrir la galerie',
    },
  }[opts.language];
  return renderEmail({ ...opts, ...text });
}

export function clientSelectionEmail(
  opts: Base & {
    clientName: string;
    libraryName: string;
    selectedCount: number;
    totalCount: number;
  },
): Email {
  const client = strong(opts.clientName);
  const library = strong(opts.libraryName);
  const count = `${opts.selectedCount}/${opts.totalCount}`;
  const text = {
    en: {
      subject: `${opts.clientName} selected ${count} photos in ${opts.libraryName}`,
      bodyHtml: `${client} submitted their selection in ${library}: <strong>${count}</strong> photos selected.`,
      button: 'Review selection',
    },
    fr: {
      subject: `${opts.clientName} a sélectionné ${count} photos dans ${opts.libraryName}`,
      bodyHtml: `${client} a envoyé sa sélection dans ${library} : <strong>${count}</strong> photos sélectionnées.`,
      button: 'Voir la sélection',
    },
  }[opts.language];
  return renderEmail({ ...opts, ...text });
}

export function invitationEmail(
  opts: Base & { inviterName: string; asPhotographer: boolean; code: string },
): Email {
  const inviter = strong(opts.inviterName);
  const text = {
    en: {
      subject: `${opts.inviterName} invited you to PixelShare`,
      bodyHtml: `${inviter} invited you to join PixelShare${opts.asPhotographer ? ' as a photographer' : ''}. Click the button below to create your account.`,
      button: 'Create my account',
      codeLabel: 'Your invitation code',
      note: "This invitation is single-use and expires in 7 days. If you didn't expect this, you can ignore the email.",
    },
    fr: {
      subject: `${opts.inviterName} vous invite sur PixelShare`,
      bodyHtml: `${inviter} vous invite à rejoindre PixelShare${opts.asPhotographer ? ' en tant que photographe' : ''}. Cliquez sur le bouton ci-dessous pour créer votre compte.`,
      button: 'Créer mon compte',
      codeLabel: "Votre code d'invitation",
      note: "Cette invitation est à usage unique et expire dans 7 jours. Si vous ne l'attendiez pas, vous pouvez ignorer cet e-mail.",
    },
  }[opts.language];
  const extraHtml = `<tr><td style="padding-bottom:24px;" align="center">
          <p style="margin:0 0 4px 0;font-size:12px;color:#a1a1aa;text-transform:uppercase;letter-spacing:.08em;">${escapeHtml(text.codeLabel)}</p>
          <p style="margin:0;font-size:22px;font-weight:700;letter-spacing:.18em;color:#18181b;font-family:'SFMono-Regular',Menlo,Consolas,monospace;">${escapeHtml(opts.code)}</p>
        </td></tr>`;
  return renderEmail({ ...opts, ...text, extraHtml });
}
