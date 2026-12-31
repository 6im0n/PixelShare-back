import { BadRequestException, HttpStatus, Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import { AuthService } from '../auth/auth.service';
import { InvitationsService } from '../invitations/invitations.service';
import { DrizzleService } from '../../providers/drizzle/drizzle.service';
import { users } from '../../providers/drizzle/schema/schema';
import { getOAuthProvider } from './oauth.registry';
import { OAuthError } from './oauth.error';
import type { OAuthProfile } from './oauth.types';

@Injectable()
export class OAuthService {
  constructor(
    private readonly config: ConfigService,
    private readonly drizzle: DrizzleService,
    private readonly auth: AuthService,
    private readonly invitations: InvitationsService,
  ) {}

  buildAuthorizationUrl(name: string): { url: string; state: string } {
    const provider = getOAuthProvider(name);
    const { clientId, redirectUri } = this.resolveCredentials(name);
    const state = randomBytes(16).toString('hex');
    const url = provider.authorizationUrl({ state, clientId, redirectUri });
    return { url, state };
  }

  async handleCallback(name: string, code: string, invitationCode?: string) {
    const provider = getOAuthProvider(name);
    const { clientId, clientSecret, redirectUri } = this.resolveCredentials(name);
    const profile = await provider.exchangeCode({ code, clientId, clientSecret, redirectUri });
    const user = await this.upsertUser(provider.name, profile, invitationCode);
    return this.auth.issue(user);
  }

  private async upsertUser(provider: string, profile: OAuthProfile, invitationCode?: string) {
    const existingOAuth = await this.drizzle.findUserByOAuth(provider, profile.providerId);
    if (existingOAuth) return existingOAuth;

    const existingEmail = await this.drizzle.findUserByEmail(profile.email);
    if (existingEmail) {
      throw new OAuthError(
        'account_exists',
        'an account already exists for this email — sign in with your password',
        HttpStatus.CONFLICT,
      );
    }

    if (!invitationCode) {
      throw new OAuthError(
        'invite_required',
        'invitation code required to register',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const email = profile.email.toLowerCase();

    return this.drizzle.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(users)
        .values({
          email,
          name: profile.name,
          role: 'client',
          oauthProvider: provider,
          oauthProviderId: profile.providerId,
          emailVerified: true,
        })
        .returning();
      if (!created) throw new InternalServerErrorException('create oauth user failed');
      const invited = await this.invitations
        .consume({ code: invitationCode, userId: created.id, email }, tx)
        .catch((err: unknown) => {
          if (err instanceof BadRequestException) throw new OAuthError('invite_invalid', err.message);
          throw err;
        });
      return { ...created, ...invited };
    });
  }

  private resolveCredentials(name: string) {
    const upper = name.toUpperCase();
    const clientId = this.config.get<string>(`${upper}_CLIENT_ID`);
    const clientSecret = this.config.get<string>(`${upper}_CLIENT_SECRET`);
    const redirectUri =
      this.config.get<string>(`${upper}_REDIRECT_URI`) ??
      `${this.config.get<string>('PUBLIC_URL') ?? ''}/api/oauth/${name}/callback`;
    if (!clientId || !clientSecret || !redirectUri) {
      throw new BadRequestException(`oauth provider ${name} is not configured`);
    }
    return { clientId, clientSecret, redirectUri };
  }
}
