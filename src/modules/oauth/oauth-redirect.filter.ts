import { type ArgumentsHost, BadRequestException, Catch, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BaseExceptionFilter } from '@nestjs/core';
import { ThrottlerException } from '@nestjs/throttler';
import type { FastifyReply } from 'fastify';
import { OAuthError, type OAuthErrorCode } from './oauth.error';

const DEV_FRONTEND_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:3001',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:3001',
];

function allowedRedirectOrigins(): Set<string> {
  const env = (process.env.CORS_ORIGIN ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const isProd = process.env.NODE_ENV === 'production';
  return new Set(isProd ? env : [...env, ...DEV_FRONTEND_ORIGINS]);
}

function isAllowedRedirect(url: string): boolean {
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    return allowedRedirectOrigins().has(u.origin);
  } catch {
    return false;
  }
}

/** Where to send the browser after OAuth, or undefined when not configured. */
export function oauthFrontendUrl(config: ConfigService): string | undefined {
  const url = config.get<string>('FRONTEND_OAUTH_REDIRECT');
  if (url && !isAllowedRedirect(url)) {
    throw new BadRequestException('FRONTEND_OAUTH_REDIRECT origin not allowed');
  }
  return url || undefined;
}

function errorCode(err: unknown): OAuthErrorCode {
  if (err instanceof OAuthError) return err.code;
  if (err instanceof ThrottlerException) return 'too_many';
  return 'failed';
}

/**
 * The browser is on the API origin during OAuth, so an exception would show raw JSON.
 * A filter also covers guards, such as the rate limiter, which run before the handler.
 * Only the code reaches the URL: messages can contain the provider's response.
 */
@Catch()
export class OAuthRedirectFilter extends BaseExceptionFilter {
  private readonly log = new Logger(OAuthRedirectFilter.name);

  constructor(private readonly config: ConfigService) {
    super();
  }

  override catch(err: unknown, host: ArgumentsHost): void {
    let frontendUrl: string | undefined;
    try {
      frontendUrl = oauthFrontendUrl(this.config);
    } catch (configError) {
      return super.catch(configError, host);
    }
    if (!frontendUrl) return super.catch(err, host);

    const code = errorCode(err);
    const detail = err instanceof Error ? err.message : String(err);
    if (code === 'failed') this.log.error(`oauth sign-in failed: ${detail}`);
    else this.log.warn(`oauth sign-in refused: ${code}`);
    const res = host.switchToHttp().getResponse<FastifyReply>();
    res.redirect(`${frontendUrl}#${new URLSearchParams({ error: code }).toString()}`, 302);
  }
}
