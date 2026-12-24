import { createClerkClient, verifyToken } from '@clerk/backend';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  isClerkAPIResponseError,
  TokenVerificationErrorReason,
} from '@clerk/backend/errors';

function isTokenVerificationError(
  error: unknown,
): error is { reason: TokenVerificationErrorReason } {
  if (
    typeof error !== 'object' ||
    error === null ||
    !('reason' in error) ||
    typeof error.reason !== 'string'
  ) {
    return false;
  }
  return Object.values(TokenVerificationErrorReason).some(
    (reason) => reason === error.reason,
  );
}

export interface ClerkProfile {
  clerkUserId: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  imageUrl: string | null;
}

@Injectable()
export class ClerkIdentityService {
  private clerkClient: ReturnType<typeof createClerkClient> | null = null;

  async createEmployeeIdentity(input: {
    email: string;
    password: string;
    firstName: string;
    lastName: string;
  }): Promise<{ clerkUserId: string }> {
    try {
      const user = await this.getClient().users.createUser({
        emailAddress: [input.email],
        password: input.password,
        firstName: input.firstName,
        lastName: input.lastName,
      });
      return { clerkUserId: user.id };
    } catch (error) {
      if (
        isClerkAPIResponseError(error) &&
        (error.status === 409 ||
          error.errors.some((item) =>
            ['form_identifier_exists', 'email_address_exists'].includes(
              item.code,
            ),
          ))
      ) {
        throw new ConflictException(
          'Cette adresse a déjà un compte. Utilisez une autre adresse e-mail.',
        );
      }
      if (isClerkAPIResponseError(error)) {
        if (error.status === 422) {
          throw new BadRequestException(
            'Le mot de passe temporaire a été refusé. Choisissez-en un autre.',
          );
        }
        throw new ServiceUnavailableException(
          'Le compte de connexion n’a pas pu être créé. Vérifiez les informations saisies.',
        );
      }
      throw error;
    }
  }

  async deleteIdentity(clerkUserId: string): Promise<void> {
    await this.getClient().users.deleteUser(clerkUserId);
  }

  async resetEmployeePassword(
    clerkUserId: string,
    password: string,
  ): Promise<void> {
    try {
      await this.getClient().users.updateUser(clerkUserId, {
        password,
        signOutOfOtherSessions: true,
      });
    } catch (error) {
      if (isClerkAPIResponseError(error)) {
        if (error.status === 404) {
          throw new UnauthorizedException(
            'Le compte de connexion de ce collaborateur est indisponible.',
          );
        }
        if (error.status === 422) {
          throw new BadRequestException(
            'Le nouveau mot de passe temporaire a été refusé.',
          );
        }
        throw new ServiceUnavailableException(
          'Le mot de passe du collaborateur n’a pas pu être réinitialisé.',
        );
      }
      throw error;
    }
  }

  async changeEmployeePassword(
    clerkUserId: string,
    password: string,
  ): Promise<void> {
    try {
      await this.getClient().users.updateUser(clerkUserId, { password });
    } catch (error) {
      if (isClerkAPIResponseError(error)) {
        if (error.status === 404) {
          throw new UnauthorizedException(
            'Le compte de connexion est indisponible.',
          );
        }
        if (error.status === 422) {
          throw new BadRequestException(
            'Le nouveau mot de passe a été refusé.',
          );
        }
        throw new ServiceUnavailableException(
          'Le mot de passe du compte de connexion n’a pas pu être modifié.',
        );
      }
      throw error;
    }
  }

  isConfigured(): boolean {
    return Boolean(
      process.env.CLERK_SECRET_KEY &&
        process.env.CLERK_AUTHORIZED_PARTIES?.split(',').some((party) =>
          party.trim(),
        ),
    );
  }

  async verifySessionToken(token: string): Promise<string> {
    const secretKey = process.env.CLERK_SECRET_KEY;
    const authorizedParties = process.env.CLERK_AUTHORIZED_PARTIES?.split(',')
      .map((party) => party.trim())
      .filter(Boolean);

    if (!secretKey || !authorizedParties?.length) {
      throw new InternalServerErrorException(
        'CLERK_SECRET_KEY et CLERK_AUTHORIZED_PARTIES doivent être configurées.',
      );
    }

    let result: Awaited<ReturnType<typeof verifyToken>>;
    try {
      result = await verifyToken(token, { secretKey, authorizedParties });
    } catch (error) {
      if (!isTokenVerificationError(error)) {
        throw error;
      }
      if (error.reason === TokenVerificationErrorReason.InvalidSecretKey) {
        throw new InternalServerErrorException('CLERK_SECRET_KEY est invalide.');
      }
      if (
        error.reason ===
          TokenVerificationErrorReason.RemoteJWKFailedToLoad ||
        error.reason === TokenVerificationErrorReason.RemoteJWKMissing ||
        error.reason === TokenVerificationErrorReason.JWKFailedToResolve
      ) {
        throw new ServiceUnavailableException(
          'Impossible de vérifier la session Clerk pour le moment.',
        );
      }
      throw new UnauthorizedException('Le jeton de session Clerk est invalide ou a expiré.');
    }
    const errors =
      'errors' in result && Array.isArray(result.errors)
        ? result.errors
        : [];
    if (errors.length) {
      if (
        errors.some(
          (error: unknown) =>
            typeof error === 'object' &&
            error !== null &&
            'reason' in error &&
            error.reason === TokenVerificationErrorReason.InvalidSecretKey,
        )
      ) {
        throw new InternalServerErrorException(
          'CLERK_SECRET_KEY est invalide.',
        );
      }
      const unavailable = errors.some((error: unknown) => {
        if (typeof error !== 'object' || error === null || !('reason' in error)) {
          return false;
        }
        return (
          error.reason === TokenVerificationErrorReason.RemoteJWKFailedToLoad ||
          error.reason === TokenVerificationErrorReason.RemoteJWKMissing ||
          error.reason === TokenVerificationErrorReason.JWKFailedToResolve
        );
      });
      if (unavailable) {
        throw new ServiceUnavailableException(
          'Impossible de vérifier la session Clerk pour le moment.',
        );
      }
      throw new UnauthorizedException('Le jeton de session Clerk est invalide ou a expiré.');
    }
    if (!result.sub) {
      throw new UnauthorizedException('La session Clerk ne contient aucune identité utilisateur.');
    }
    return result.sub;
  }

  async getVerifiedProfile(clerkUserId: string): Promise<ClerkProfile> {
    try {
      const user = await this.getClient().users.getUser(clerkUserId);
      if (user.banned || user.locked) {
        throw new ForbiddenException('Ce compte Clerk est indisponible.');
      }

      const email = user.emailAddresses.find(
        (address) => address.id === user.primaryEmailAddressId,
      );
      if (!email || email.verification?.status !== 'verified') {
        throw new ForbiddenException(
          'Une adresse e-mail principale vérifiée est obligatoire.',
        );
      }

      return {
        clerkUserId: user.id,
        email: email.emailAddress,
        firstName: user.firstName,
        lastName: user.lastName,
        imageUrl: user.hasImage ? user.imageUrl : null,
      };
    } catch (error) {
      if (isClerkAPIResponseError(error) && error.status === 404) {
        throw new UnauthorizedException('L’utilisateur Clerk n’existe plus.');
      }
      throw error;
    }
  }

  private getClient(): ReturnType<typeof createClerkClient> {
    const secretKey = process.env.CLERK_SECRET_KEY;
    if (!secretKey) {
      throw new InternalServerErrorException(
        'CLERK_SECRET_KEY doit être configurée.',
      );
    }
    this.clerkClient ??= createClerkClient({ secretKey });
    return this.clerkClient;
  }
}
