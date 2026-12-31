import { HttpException, HttpStatus } from '@nestjs/common';

/** Sent to the frontend in the callback URL. Keep in sync with `auth.oauthErrors` in PixelShare-web. */
export type OAuthErrorCode =
  | 'account_exists'
  | 'invite_required'
  | 'invite_invalid'
  | 'cancelled'
  | 'expired'
  | 'too_many'
  | 'failed';

export class OAuthError extends HttpException {
  constructor(
    readonly code: OAuthErrorCode,
    message: string,
    status: HttpStatus = HttpStatus.BAD_REQUEST,
  ) {
    super(message, status);
  }
}
