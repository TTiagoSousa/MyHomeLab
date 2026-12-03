import { BadRequestException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConnectedAccount } from 'src/generated/prisma/client/client';
import { GOOGLE_OAUTH_STATE_AUDIENCE } from 'src/auth/token-audience';
import {
  buildGoogleAgentConsentUrl,
  googleAgentConfigured,
} from '../google/google-oauth.client';

/**
 * O consentimento do MCP do Gmail desta conta, com o cliente de agente. O state leva a
 * conta: o callback é o mesmo das outras ligações Google e volta à página dela.
 */
export function buildGmailMcpAuthUrl(
  account: ConnectedAccount,
  stateJwt: JwtService,
): string {
  if (!googleAgentConfigured()) {
    throw new BadRequestException(
      'Falta o cliente OAuth de agente (GOOGLE_AGENT_CLIENT_ID e GOOGLE_AGENT_CLIENT_SECRET no .env).',
    );
  }
  const state = stateJwt.sign(
    { userId: account.userId, kind: 'gmail-mcp', accountId: account.id },
    { expiresIn: '10m', audience: GOOGLE_OAUTH_STATE_AUDIENCE },
  );
  return buildGoogleAgentConsentUrl(state, account.emailAddress);
}
