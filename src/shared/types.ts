export type UserRole = 'admin' | 'photographer' | 'client';

export const LANGUAGES = ['en', 'fr'] as const;
export type Language = (typeof LANGUAGES)[number];

export type JwtPayload = {
  sub: string;
  role: UserRole;
  type: 'access' | 'refresh';
};

export type AuthUser = {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  language: Language;
};
