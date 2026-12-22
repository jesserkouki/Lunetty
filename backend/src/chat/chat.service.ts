import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { PrismaService } from '../prisma/prisma.service';

type ChatUploadFile = {
  buffer: Buffer;
  mimetype: string;
  size: number;
  originalname: string;
};

@Injectable()
export class ChatService {
  constructor(private readonly prisma: PrismaService) {}

  async getOrCreateForOrder(userId: string, orderId: string) {
    const order = await this.prisma.commande.findFirst({
      where: { id: orderId, utilisateur_id: userId },
      select: {
        id: true,
        magasin_id: true,
        utilisateur_id: true,
        conversation: { select: { id: true } },
      },
    });
    if (!order) throw new NotFoundException('Commande introuvable.');
    if (order.conversation) return this.getConversation(userId, order.conversation.id);

    const owner = await this.prisma.membreMagasin.findFirst({
      where: { magasin_id: order.magasin_id, role: 'PROPRIETAIRE', statut: 'ACTIVE' },
      select: { utilisateur_id: true },
    });
    if (!owner) throw new NotFoundException('Aucun vendeur propriétaire trouvé pour cette boutique.');

    await this.prisma.conversation.create({
      data: {
        commande_id: order.id,
        magasin_id: order.magasin_id,
        client_id: userId,
        vendeur_id: owner.utilisateur_id,
        messages: {
          create: {
            auteur_id: owner.utilisateur_id,
            contenu: 'Bonjour ! Posez-nous vos questions sur votre commande. Nous répondons généralement sous 24 h.',
          },
        },
      },
    });
    const created = await this.prisma.conversation.findUniqueOrThrow({
      where: { commande_id: order.id },
      select: { id: true },
    });
    return this.getConversation(userId, created.id);
  }

  async listForUser(userId: string) {
    const conversations = await this.prisma.conversation.findMany({
      where: { OR: [{ client_id: userId }, { vendeur_id: userId }] },
      orderBy: { modifie_le: 'desc' },
      include: {
        commande: { select: { id: true, numero_commande: true, statut: true, total_general: true } },
        magasin: { select: { id: true, nom: true } },
        messages: { orderBy: { cree_le: 'desc' }, take: 1, select: { contenu: true, cree_le: true } },
        client: { select: { id: true, prenom: true, nom: true } },
      },
    });
    return Promise.all(
      conversations.map(async (conversation) => {
        const isClient = conversation.client_id === userId;
        const readAt = isClient
          ? conversation.client_lu_le
          : conversation.vendeur_lu_le;
        const unreadCount = await this.prisma.messageConversation.count({
          where: {
            conversation_id: conversation.id,
            auteur_id: { not: userId },
            ...(readAt ? { cree_le: { gt: readAt } } : {}),
          },
        });
        return { ...conversation, unreadCount };
      }),
    );
  }

  async markRead(userId: string, conversationId: string) {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, OR: [{ client_id: userId }, { vendeur_id: userId }] },
      select: { id: true, client_id: true, vendeur_id: true },
    });
    if (!conversation) throw new ForbiddenException('Discussion introuvable ou inaccessible.');
    const now = new Date();
    await this.prisma.conversation.update({
      where: { id: conversation.id },
      data:
        conversation.client_id === userId
          ? { client_lu_le: now }
          : { vendeur_lu_le: now },
    });
    return { success: true };
  }

  async getConversation(userId: string, conversationId: string) {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, OR: [{ client_id: userId }, { vendeur_id: userId }] },
      include: {
        commande: { select: { id: true, numero_commande: true, statut: true, total_general: true } },
        magasin: { select: { id: true, nom: true } },
        client: { select: { id: true, prenom: true, nom: true } },
        vendeur: { select: { id: true, prenom: true, nom: true } },
        messages: {
          orderBy: { cree_le: 'asc' },
          include: {
            auteur: { select: { id: true, prenom: true, nom: true } },
            pieces_jointes: true,
          },
        },
      },
    });
    if (!conversation) throw new ForbiddenException('Discussion introuvable ou inaccessible.');
    return conversation;
  }

  async sendMessage(userId: string, conversationId: string, contenu?: string) {
    const text = contenu?.trim();
    if (!text) throw new BadRequestException('Un message ne peut pas être vide.');
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, OR: [{ client_id: userId }, { vendeur_id: userId }] },
      select: { id: true, statut: true },
    });
    if (!conversation) throw new ForbiddenException('Discussion introuvable ou inaccessible.');
    if (conversation.statut === 'FERME') throw new ForbiddenException('Cette discussion est terminée.');
    const message = await this.prisma.messageConversation.create({
      data: { conversation_id: conversation.id, auteur_id: userId, contenu: text },
      include: {
        auteur: { select: { id: true, prenom: true, nom: true } },
        pieces_jointes: true,
      },
    });
    await this.prisma.conversation.update({
      where: { id: conversation.id },
      data: { modifie_le: new Date() },
    });
    return message;
  }

  async sendAttachment(
    userId: string,
    conversationId: string,
    file: ChatUploadFile,
  ) {
    const allowed = ['image/jpeg', 'image/png', 'application/pdf'];
    if (!allowed.includes(file.mimetype) || file.size > 5 * 1024 * 1024) {
      throw new BadRequestException(
        'Format non accepté ou fichier trop lourd. Utilisez un JPG, PNG ou PDF de 5 Mo maximum.',
      );
    }
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, OR: [{ client_id: userId }, { vendeur_id: userId }] },
      select: { id: true, statut: true },
    });
    if (!conversation) throw new ForbiddenException('Discussion introuvable ou inaccessible.');
    if (conversation.statut === 'FERME') throw new ForbiddenException('Cette discussion est terminée.');

    const directory = resolve(process.cwd(), 'uploads', 'chat', conversation.id);
    await mkdir(directory, { recursive: true });
    const filename = `${randomUUID()}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    await writeFile(resolve(directory, filename), file.buffer, { flag: 'wx' });
    const message = await this.prisma.messageConversation.create({
      data: {
        conversation_id: conversation.id,
        auteur_id: userId,
        pieces_jointes: {
          create: {
            nom_fichier: file.originalname,
            type_mime: file.mimetype,
            taille: file.size,
            chemin_stockage: `/uploads/chat/${conversation.id}/${filename}`,
          },
        },
      },
      include: { auteur: { select: { id: true, prenom: true, nom: true } }, pieces_jointes: true },
    });
    await this.prisma.conversation.update({
      where: { id: conversation.id },
      data: { modifie_le: new Date() },
    });
    return message;
  }
}
