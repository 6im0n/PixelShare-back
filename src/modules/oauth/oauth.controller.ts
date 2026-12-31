import {
  Controller,
  Get,
  HttpStatus,
  Param,
  Query,
  Req,
  Res,
  UseFilters,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import { timingSafeEqual } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { Public } from '../../shared/public.decorator';
import { OAuthRedirectFilter, oauthFrontendUrl } from './oauth-redirect.filter';
import { OAuthError } from './oauth.error';
import { listOAuthProviders } from './oauth.registry';
import { OAuthService } from './oauth.service';

const STATE_COOKIE = 'oauth_state';
const INVITATION_COOKIE = 'oauth_invitation';
const INVITATION_CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/;

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

@ApiTags('oauth')
@Controller('oauth')
export class OAuthController {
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
  @UseFilters(OAuthRedirectFilter)
  @Get(':provider/start')
  async start(
    @Param('provider') provider: string,
    @Query('invitation') invitation: string | undefined,
    @Res({ passthrough: true }) res: FastifyReply,
  ) {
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
  }

  @Public()
  @UseFilters(OAuthRedirectFilter)
  @Get(':provider/callback')
  async callback(
    @Param('provider') provider: string,
    @Query('code') code: string,
    @Query('state') state: string,
    @Query('error') providerError: string | undefined,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) res: FastifyReply,
  ) {
    const frontendUrl = oauthFrontendUrl(this.config);
    const invitationCode = this.readCallbackCookies(req, res, state, providerError);
    if (!code) throw new OAuthError('failed', 'missing code');
    const tokens = await this.oauth.handleCallback(provider, code, invitationCode);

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
}
