import { StatutSignalementProduit, StatutUtilisateur } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AdminService } from './admin.service';

describe('AdminService', () => {
  it('records a moderation audit event in the same transaction', async () => {
    const tx = {
      avisProduit: {
        update: jest.fn().mockResolvedValue({ id: 'review-id', statut: 'PUBLIE' }),
      },
    };
    const prisma = {
      avisProduit: {
        findUnique: jest.fn().mockResolvedValue({ id: 'review-id', statut: 'PENDING' }),
      },
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const audit = { record: jest.fn().mockResolvedValue({ id: 'audit-id' }) };
    const service = new AdminService(
      prisma as unknown as PrismaService,
      audit as never,
    );

    await service.moderateProductReview('admin-id', 'review-id', 'PUBLIE');

    expect(tx.avisProduit.update).toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        actorId: 'admin-id',
        action: 'review.moderated',
        entityType: 'product_review',
        entityId: 'review-id',
        before: { status: 'PENDING' },
        after: { status: 'PUBLIE' },
      }),
    );
  });

  it('updates and audits a product report status in one transaction', async () => {
    const tx = {
      signalementProduit: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'report-id',
          statut: 'PENDING',
        }),
        update: jest.fn().mockResolvedValue({
          id: 'report-id',
          statut: 'IN_REVIEW',
        }),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const audit = { record: jest.fn().mockResolvedValue({ id: 'audit-id' }) };
    const service = new AdminService(
      prisma as unknown as PrismaService,
      audit as never,
    );

    await service.updateProductReportStatus('admin-id', 'report-id', {
      status: StatutSignalementProduit.IN_REVIEW,
      reason: 'Examen en cours',
      response: 'Nous examinons votre signalement.',
    });

    expect(tx.signalementProduit.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'report-id' },
        data: expect.objectContaining({
          statut: 'IN_REVIEW',
          resolution_note: 'Examen en cours',
          reponse_publique: 'Nous examinons votre signalement.',
          modere_par_id: 'admin-id',
        }),
      }),
    );
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        action: 'product_report.status_changed',
        before: { status: 'PENDING' },
        after: { status: 'IN_REVIEW' },
      }),
    );
  });

  it('saves and audits a public response without exposing internal notes', async () => {
    const tx = {
      signalementProduit: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'report-id',
          reponse_publique: null,
        }),
        update: jest.fn().mockResolvedValue({
          id: 'report-id',
          reponse_publique: 'Votre signalement a été traité.',
        }),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const audit = { record: jest.fn().mockResolvedValue({ id: 'audit-id' }) };
    const service = new AdminService(
      prisma as unknown as PrismaService,
      audit as never,
    );

    await service.updateProductReportResponse('admin-id', 'report-id', {
      reason: 'Réponse validée',
      response: 'Votre signalement a été traité.',
    });

    expect(tx.signalementProduit.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          reponse_publique: 'Votre signalement a été traité.',
        }),
      }),
    );
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        action: 'product_report.response_updated',
      }),
    );
  });

  it('unpublishes a reported stock item and resolves its report atomically', async () => {
    const tx = {
      signalementProduit: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'report-id',
          cible: 'STOCK',
          produit_id: null,
          stock_id: 'stock-id',
          produit_vitrine_id: null,
        }),
        update: jest.fn().mockResolvedValue({
          id: 'report-id',
          statut: 'RESOLVED',
        }),
      },
      stock: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const audit = { record: jest.fn().mockResolvedValue({ id: 'audit-id' }) };
    const service = new AdminService(
      prisma as unknown as PrismaService,
      audit as never,
    );

    await service.removeReportedProduct(
      'admin-id',
      'report-id',
      'Annonce non conforme',
    );

    expect(tx.stock.updateMany).toHaveBeenCalledWith({
      where: { id: 'stock-id' },
      data: { est_publie: false },
    });
    expect(tx.signalementProduit.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'report-id' },
        data: expect.objectContaining({ statut: 'RESOLVED' }),
      }),
    );
  });

  it('suspends the responsible user and resolves the associated report atomically', async () => {
    const tx = {
      signalementProduit: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'report-id',
          cible: 'STOREFRONT',
          produit_vitrine: {
            cree_par: { id: 'seller-id' },
          },
        }),
        update: jest.fn().mockResolvedValue({
          id: 'report-id',
          statut: 'RESOLVED',
        }),
      },
      utilisateur: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'seller-id',
          statut: 'ACTIVE',
          role: 'CLIENT',
        }),
        update: jest.fn().mockResolvedValue({
          id: 'seller-id',
          statut: 'SUSPENDU',
        }),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    const audit = { record: jest.fn().mockResolvedValue({ id: 'audit-id' }) };
    const service = new AdminService(
      prisma as unknown as PrismaService,
      audit as never,
    );

    await service.updateReportedUserStatus(
      'admin-id',
      'report-id',
      StatutUtilisateur.SUSPENDU,
      'Signalement confirmé',
    );

    expect(tx.utilisateur.update).toHaveBeenCalledWith({
      where: { id: 'seller-id' },
      data: { statut: 'SUSPENDU' },
      select: { id: true, statut: true },
    });
    expect(tx.signalementProduit.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ statut: 'RESOLVED' }),
      }),
    );
    expect(audit.record).toHaveBeenCalledTimes(2);
  });
});
