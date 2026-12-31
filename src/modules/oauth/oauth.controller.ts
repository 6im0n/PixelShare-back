import {
  BadRequestException,
  Controller,
  Get,
  HttpStatus,
  Logger,
  Param,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import { timingSafeEqual } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { Public } from '../../shared/public.decorator';
import { OAuthError } from './oauth.error';
import { listOAuthProviders } from './oauth.registry';
import { OAuthService } from './oauth.service';

const STATE_COOKIE = 'oauth_state';
const INVITATION_COOKIE = 'oauth_invitation';
const INVITATION_CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/;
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

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

@ApiTags('oauth')
@Controller('oauth')
export class OAuthController {
  private readonly logger = new Logger(OAuthController.name);

  constructor(
    private readonly oauth: OAuthService,
    private readonly config: ConfigService,
  ) {}

  @Public()
  @Get('providers')
  list() {
    return { providers: listOAuthProviders() };
  }

  @Public()
  @Get(':provider/start')
  async start(
    @Param('provider') provider: string,
    @Query('invitation') invitation: string | undefined,
    @Res({ passthrough: true }) res: FastifyReply,
  ) {
    try {
      const { url, state } = this.oauth.buildAuthorizationUrl(provider);
      const isProd = process.env.NODE_ENV === 'production';
      const cookieOpts = {
        httpOnly: true,
        sameSite: 'lax' as const,
        secure: isProd,
        signed: true,
        path: '/',
        maxAge: 600,
      };
      res.setCookie(STATE_COOKIE, state, cookieOpts);
      if (invitation) {
        const code = invitation.toUpperCase();
        if (!INVITATION_CODE_RE.test(code)) {
          throw new OAuthError('invite_invalid', 'invalid invitation code');
        }
        res.setCookie(INVITATION_COOKIE, code, cookieOpts);
      } else {
        res.clearCookie(INVITATION_COOKIE, { path: '/' });
      }
      res.redirect(url, 302);
    } catch (err) {
      this.redirectError(res, err);
    }
  }

  @Public()
  @Get(':provider/callback')
  async callback(
    @Param('provider') provider: string,
    @Query('code') code: string,
    @Query('state') state: string,
    @Query('error') providerError: string | undefined,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) res: FastifyReply,
  ) {
    const frontendUrl = this.frontendUrl();
    let tokens: Awaited<ReturnType<OAuthService['handleCallback']>>;
    try {
      const invitationCode = this.readCallbackCookies(req, res, state, providerError);
      if (!code) throw new OAuthError('failed', 'missing code');
      tokens = await this.oauth.handleCallback(provider, code, invitationCode);
    } catch (err) {
      this.redirectError(res, err);
      return;
    }

    if (!frontendUrl) return tokens;
    const params = new URLSearchParams({
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresIn: String(tokens.expiresIn),
    });
    res.redirect(`${frontendUrl}#${params.toString()}`, 302);
  }

  /** Clears both one-time cookies, checks the state and returns the invitation code, if any. */
  private readCallbackCookies(
    req: FastifyRequest,
    res: FastifyReply,
    state: string | undefined,
    providerError: string | undefined,
  ): string | undefined {
    const read = (name: string) => {
      const signed = req.cookies?.[name];
      const unsigned = signed ? req.unsignCookie(signed) : null;
      return unsigned?.valid ? unsigned.value : null;
    };
    const expectedState = read(STATE_COOKIE);
    const invitation = (read(INVITATION_COOKIE) ?? '').toUpperCase();
    res.clearCookie(STATE_COOKIE, { path: '/' });
    res.clearCookie(INVITATION_COOKIE, { path: '/' });

    if (providerError === 'access_denied') {
      throw new OAuthError('cancelled', 'sign-in cancelled at the provider');
    }
    if (providerError) throw new OAuthError('failed', 'provider returned an error');
    if (!state || !expectedState || !safeEqual(expectedState, state)) {
      throw new OAuthError('expired', 'invalid oauth state', HttpStatus.FORBIDDEN);
    }
    return INVITATION_CODE_RE.test(invitation) ? invitation : undefined;
  }

  private frontendUrl(): string | undefined {
    const url = this.config.get<string>('FRONTEND_OAUTH_REDIRECT');
    if (url && !isAllowedRedirect(url)) {
      throw new BadRequestException('FRONTEND_OAUTH_REDIRECT origin not allowed');
    }
    return url || undefined;
  }

  /**
   * The browser is on the API origin here, so an exception would show raw JSON.
   * Only the code reaches the URL: messages can contain the provider's response.
   */
  private redirectError(res: FastifyReply, err: unknown): void {
    const frontendUrl = this.frontendUrl();
    if (!frontendUrl) throw err;
    const code = err instanceof OAuthError ? err.code : 'failed';
    const detail = err instanceof Error ? err.message : String(err);
    if (code === 'failed') this.logger.error(`oauth sign-in failed: ${detail}`);
    else this.logger.warn(`oauth sign-in refused: ${code}`);
    res.redirect(`${frontendUrl}#${new URLSearchParams({ error: code }).toString()}`, 302);
  }
}
