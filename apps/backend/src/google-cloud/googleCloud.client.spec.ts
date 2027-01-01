import { createVerify, generateKeyPairSync } from 'crypto';
import {
  googleCloudMcpTools,
  googleCloudToken,
  GOOGLE_CLOUD_MCPS,
  knownGoogleCloudMcps,
  parseServiceAccount,
} from './googleCloud.client';

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

const keyJson = JSON.stringify({
  type: 'service_account',
  project_id: 'demo-project',
  private_key_id: 'k1',
  private_key: pem,
  client_email: 'agente@demo-project.iam.gserviceaccount.com',
  token_uri: 'https://oauth2.googleapis.com/token',
});

afterEach(() => jest.restoreAllMocks());

describe('Google Cloud', () => {
  it('lê só chaves de conta de serviço', () => {
    expect(parseServiceAccount(keyJson).project_id).toBe('demo-project');
    expect(() => parseServiceAccount('não')).toThrow('não é JSON');
    expect(() =>
      parseServiceAccount(JSON.stringify({ type: 'authorized_user' })),
    ).toThrow('conta de serviço');
  });

  it('assina o JWT com a chave e guarda o token', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(
        new Response(
          JSON.stringify({ access_token: 'ya29.x', expires_in: 3600 }),
        ),
      );
    const key = parseServiceAccount(keyJson);
    expect(await googleCloudToken(key)).toBe('ya29.x');
    expect(await googleCloudToken(key)).toBe('ya29.x');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = new URLSearchParams(
      (fetchMock.mock.calls[0][1] as RequestInit).body as URLSearchParams,
    );
    const [header, claims, signature] = body.get('assertion')!.split('.');
    const verifier = createVerify('RSA-SHA256');
    verifier.update(`${header}.${claims}`);
    expect(
      verifier.verify(publicKey, Buffer.from(signature, 'base64url')),
    ).toBe(true);
    const payload = JSON.parse(Buffer.from(claims, 'base64url').toString()) as {
      iss: string;
      scope: string;
    };
    expect(payload.iss).toBe(key.client_email);
    expect(payload.scope).toBe(
      'https://www.googleapis.com/auth/cloud-platform',
    );
  });

  it('lista as ferramentas com o projeto no cabeçalho', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(
        new Response(
          'event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{"tools":[{"name":"list_services","annotations":{"readOnlyHint":true}},{"name":"deploy"}]}}\n',
        ),
      );
    const tools = await googleCloudMcpTools(GOOGLE_CLOUD_MCPS[2], 't', 'p1');
    expect(tools).toEqual([
      { name: 'list_services', readOnly: true },
      { name: 'deploy', readOnly: false },
    ]);
    const headers = (fetchMock.mock.calls[0][1] as RequestInit)
      .headers as Record<string, string>;
    expect(headers['x-goog-user-project']).toBe('p1');
    expect(headers['Mcp-Method']).toBe('tools/list');
  });

  it('só guarda MCP do catálogo', () => {
    expect(knownGoogleCloudMcps(['logging', 'x', 'cloudcli'])).toEqual([
      'cloudcli',
      'logging',
    ]);
  });
});
