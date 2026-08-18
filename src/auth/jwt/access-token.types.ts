export type AccessTokenPayload = {
  sub: string;
};

export type AuthUserDto = {
  id: string;
  email: string;
  displayName: string;
  timezone: string;
};

export type AuthTokensResponse = {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  user: AuthUserDto;
};
