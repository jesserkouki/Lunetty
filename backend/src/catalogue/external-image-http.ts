import {
  GatewayTimeoutException,
  ServiceUnavailableException,
} from '@nestjs/common';

const REQUEST_TIMEOUT_MS = 6000;
const RESPONSE_LIMIT_BYTES = 2 * 1024 * 1024;

export async function fetchProviderJson(
  url: URL,
  providerName: string,
  headers: Record<string, string> = {},
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { Accept: 'application/json', ...headers },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    if (isTimeoutError(error)) {
      throw new GatewayTimeoutException(`La recherche d’images ${providerName} a expiré.`);
    }
    throw new ServiceUnavailableException(
      `La recherche d’images ${providerName} est indisponible.`,
    );
  }

  if (response.status === 429) {
    throw new ServiceUnavailableException(
      `La recherche d’images ${providerName} est limitée par le quota.`,
    );
  }
  if (!response.ok) {
    throw new ServiceUnavailableException(
      `La recherche d’images ${providerName} a renvoyé une erreur.`,
    );
  }

  let body: string;
  try {
    body = await response.text();
  } catch (error) {
    if (isTimeoutError(error)) {
      throw new GatewayTimeoutException(`La recherche d’images ${providerName} a expiré.`);
    }
    throw new ServiceUnavailableException(
      `La recherche d’images ${providerName} a renvoyé une réponse invalide.`,
    );
  }
  if (Buffer.byteLength(body, 'utf8') > RESPONSE_LIMIT_BYTES) {
    throw new ServiceUnavailableException(
      `La réponse de la recherche d’images ${providerName} dépasse la taille maximale autorisée.`,
    );
  }

  try {
    return JSON.parse(body) as unknown;
  } catch {
    throw new ServiceUnavailableException(
      `La recherche d’images ${providerName} a renvoyé un JSON invalide.`,
    );
  }
}

function isTimeoutError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === 'TimeoutError' || error.name === 'AbortError')
  );
}
