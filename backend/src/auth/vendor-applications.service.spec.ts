import { ConflictException } from '@nestjs/common';
import { RoleMembre, StatutDemandeVendeur } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { VendorApplicationsService } from './vendor-applications.service';

describe('VendorApplicationsService', () => {
  it('does not partially approve an application when the user already owns a store', async () => {
    const transaction = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      membreMagasin: {
        count: jest.fn().mockResolvedValue(1),
        create: jest.fn(),
      },
      magasin: { create: jest.fn() },
      adresse: { create: jest.fn() },
      demandeVendeur: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'application-id',
          statut: StatutDemandeVendeur.EN_ATTENTE,
          nom_magasin: 'New Store',
          adresse_ligne_1: 'Test address',
          adresse_ville: 'Tunis',
          adresse_region: null,
          adresse_code_postal: null,
          utilisateur_id: 'existing-owner-id',
          utilisateur: {
            offre_vendeur_id: null,
            offre_vendeur_snapshot: null,
          },
        }),
        update: jest.fn(),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (tx: typeof transaction) => unknown) =>
        callback(transaction),
      ),
    } as unknown as PrismaService;
    const service = new VendorApplicationsService(prisma);

    await expect(
      service.review('moderator-id', 'application-id', {
        status: 'APPROVED',
        reason: 'Reviewed',
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(transaction.membreMagasin.count).toHaveBeenCalledWith({
      where: {
        utilisateur_id: 'existing-owner-id',
        role: RoleMembre.PROPRIETAIRE,
      },
    });
    expect(transaction.magasin.create).not.toHaveBeenCalled();
    expect(transaction.adresse.create).not.toHaveBeenCalled();
    expect(transaction.membreMagasin.create).not.toHaveBeenCalled();
    expect(transaction.demandeVendeur.update).not.toHaveBeenCalled();
  });
});
