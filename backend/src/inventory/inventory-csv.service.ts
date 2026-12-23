import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AgeMontureStock,
  ConceptionVerreStock,
  Prisma,
  PublicCible,
  TraitementVerreStock,
  TypeArticleStock,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { StoreAuthorizationService } from '../common/guards/store-authorization.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateStockDto } from './dto/create-stock.dto';
import { InventoryQueryDto } from './dto/inventory-query.dto';
import { InventoryService, isValidSellingPrice, validateStockItem } from './inventory.service';
import { StockService } from './stock.service';
import {
  buildMontureSearchText,
  parseReferenceMonture,
} from './monture-identity';

const csvHeaders = [
  'stock_id',
  'emplacement_id',
  'type_article',
  'marque_reference',
  'conception_verre',
  'traitement_verre',
  'puissance_droite',
  'puissance_gauche',
  'age_monture',
  'public_cible',
  'taille_monture',
  'quantite_disponible',
  'quantite_reservee',
  'seuil_reapprovisionnement',
  'prix_vente',
  'prix_achat',
  'unite_stock',
  'contenance_boite',
  'port_lentilles',
];

const csvStockSelect = {
  id: true,
  emplacement_id: true,
  type_article: true,
  unite_stock: true,
  contenance_boite: true,
  port_lentilles: true,
  marque_reference: true,
  conception_verre: true,
  traitement_verre: true,
  puissance_droite: true,
  puissance_gauche: true,
  age_monture: true,
  public_cible: true,
  taille_monture: true,
  quantite_disponible: true,
  quantite_reservee: true,
  seuil_reapprovisionnement: true,
  prix_vente: true,
  prix_achat: true,
} satisfies Prisma.StockSelect;

@Injectable()
export class InventoryCsvService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storeAuthorization: StoreAuthorizationService,
    private readonly audit: AuditService,
    private readonly inventory: InventoryService,
    private readonly stock: StockService,
  ) {}

  async exportCsv(userId: string, storeId: string, filters: InventoryQueryDto) {
    await this.storeAuthorization.requirePermission(userId, storeId, 'inventory.view');
    const records: Record<string, unknown>[] = [];
    let page = 1;
    let totalPages = 1;
    while (page <= totalPages) {
      const query = Object.assign(new InventoryQueryDto(), filters, {
        page,
        limit: 100,
      });
      const result = await this.inventory.list(userId, storeId, query);
      records.push(...(result.data as Record<string, unknown>[]));
      totalPages = result.meta.totalPages;
      page += 1;
    }

    return [
      csvHeaders.join(','),
      ...records.map((record) =>
        csvHeaders
          .map((header) => csvEscape(this.valueForExport(record, header)))
          .join(','),
      ),
    ].join('\r\n');
  }

  async importCsv(userId: string, storeId: string, csv: string) {
    await this.storeAuthorization.requirePermission(userId, storeId, 'inventory.create');
    await this.storeAuthorization.requirePermission(userId, storeId, 'inventory.update');
    await this.storeAuthorization.requirePermission(userId, storeId, 'inventory.adjust_stock');
    const rows = parseCsv(csv);
    if (rows.length === 0) throw new BadRequestException('Le fichier CSV ne contient aucune ligne.');
    if (rows.length > 1000) {
      throw new BadRequestException('Un import ne peut pas dépasser 1000 lignes.');
    }
    const [header, ...dataRows] = rows;
    if (new Set(header).size !== header.length || !csvHeaders.every((name) => header.includes(name))) {
      throw new BadRequestException(`Le fichier doit contenir les colonnes : ${csvHeaders.join(', ')}.`);
    }

    const records = dataRows.map((values, index) => {
      if (values.length !== header.length) {
        throw new BadRequestException(`La ligne ${index + 2} ne contient pas le nombre de colonnes attendu.`);
      }
      return {
        rowNumber: index + 2,
        values: Object.fromEntries(header.map((name, column) => [name, values[column].trim()])),
      };
    });

    return this.prisma.$transaction(async (tx) => {
      let created = 0;
      let updated = 0;
      for (const { rowNumber, values } of records) {
        const quantity = parseNonNegativeInteger(values.quantite_disponible, 'quantite_disponible', rowNumber);
        const threshold = parseNonNegativeInteger(
          values.seuil_reapprovisionnement,
          'seuil_reapprovisionnement',
          rowNumber,
        );
        const salePrice = values.prix_vente;
        if (!isValidSellingPrice(salePrice)) {
          throw new BadRequestException(`Le prix de vente de la ligne ${rowNumber} est invalide.`);
        }
        const purchasePrice = values.prix_achat
          ? parseUnitCost(values.prix_achat, rowNumber)
          : undefined;

        if (values.stock_id) {
          await tx.$queryRaw`
            SELECT stocks."id"
            FROM "stocks" AS stocks
            INNER JOIN "emplacements_stock" AS locations
              ON locations."id" = stocks."location_id"
            WHERE stocks."id" = ${values.stock_id}::uuid
              AND locations."magasin_id" = ${storeId}::uuid
            FOR UPDATE OF stocks
          `;
          const current = await tx.stock.findFirst({
            where: {
              id: values.stock_id,
              location: { magasin_id: storeId },
            },
            select: csvStockSelect,
          });
          if (!current) {
            throw new NotFoundException(`Le stock de la ligne ${rowNumber} n’existe pas dans cette boutique.`);
          }
          if (current.emplacement_id !== values.emplacement_id) {
            throw new BadRequestException(`La ligne ${rowNumber} ne peut pas déplacer un stock; utilisez le transfert.`);
          }
          if (
            values.type_article &&
            values.type_article !== current.type_article
          ) {
            throw new BadRequestException(`Le type d’article de la ligne ${rowNumber} ne peut pas être modifié.`);
          }
          if (
            values.marque_reference &&
            values.marque_reference !== current.marque_reference
          ) {
            throw new BadRequestException(`La référence de la ligne ${rowNumber} ne peut pas être modifiée par CSV.`);
          }
          if (
            purchasePrice !== undefined &&
            (current.prix_achat === null ||
              !current.prix_achat.equals(purchasePrice)) &&
            quantity <= current.quantite_disponible
          ) {
            throw new BadRequestException(
              `Le coût d’achat de la ligne ${rowNumber} se modifie via une réception.`,
            );
          }
          if (
            values.quantite_reservee &&
            parseNonNegativeInteger(
              values.quantite_reservee,
              'quantite_reservee',
              rowNumber,
            ) !== current.quantite_reservee
          ) {
            throw new ConflictException(
              `La quantité réservée a changé depuis l’export (ligne ${rowNumber}); réexportez le fichier.`,
            );
          }

          await tx.stock.updateMany({
            where: { id: current.id, location: { magasin_id: storeId } },
            data: {
              prix_vente: new Prisma.Decimal(salePrice),
              seuil_reapprovisionnement: threshold,
            },
          });
          await this.stock.synchroniserQuantiteDansTransaction(tx, {
            userId,
            storeId,
            stockId: current.id,
            newQuantity: quantity,
            unitCost: purchasePrice,
            reference: `CSV-${rowNumber}`,
            note: `Import CSV ligne ${rowNumber}`,
          });
          await this.audit.record(tx, {
            storeId,
            actorId: userId,
            action: 'inventory.stock_csv_updated',
            entityType: 'stock',
            entityId: current.id,
            description: `Stock mis à jour par import CSV (ligne ${rowNumber})`,
            before: {
              sellingPrice: current.prix_vente?.toString() ?? null,
              reorderThreshold: current.seuil_reapprovisionnement,
            },
            after: {
              sellingPrice: salePrice,
              reorderThreshold: threshold,
            },
          });
          updated += 1;
          continue;
        }

        const input = this.createDto(values, quantity, threshold, salePrice, purchasePrice, rowNumber);
        validateStockItem(input);
        const location = await tx.emplacementMagasin.findFirst({
          where: {
            id: input.emplacement_id,
            magasin_id: storeId,
            est_actif: true,
          },
          select: { id: true },
        });
        if (!location) {
          throw new NotFoundException(`L’emplacement de la ligne ${rowNumber} est inactif ou n’appartient pas à cette boutique.`);
        }
        const initialPurchasePrice =
          quantity === 0 && purchasePrice !== undefined
            ? new Prisma.Decimal(purchasePrice)
            : null;
        const parsedReference =
          input.type_article === TypeArticleStock.MONTURE
            ? parseReferenceMonture(input.marque_reference ?? '')
            : null;
        const reference = parsedReference?.reference ?? null;
        const codeCouleur = parsedReference?.codeCouleur ?? null;
        const calibre = parsedReference?.calibre ?? null;
        const pont = parsedReference?.pont ?? null;
        const branche = parsedReference?.branche ?? null;
        const stockRow = await tx.stock.create({
          data: {
            emplacement_id: input.emplacement_id,
            type_article: input.type_article,
            conception_verre: input.conception_verre,
            traitement_verre: input.traitement_verre,
            puissance_droite: input.puissance_droite,
            puissance_gauche: input.puissance_gauche,
            marque_reference: input.marque_reference?.trim() || null,
            reference,
            code_couleur: codeCouleur,
            calibre_mm: calibre,
            pont_mm: pont,
            branche_mm: branche,
            recherche_normalisee: buildMontureSearchText([
              reference,
              codeCouleur,
              calibre,
              pont,
              branche,
              input.taille_monture,
              input.marque_reference,
            ]),
            age_monture: input.age_monture,
            public_cible: input.public_cible,
            taille_monture: input.taille_monture?.trim() || null,
            seuil_reapprovisionnement: threshold,
            prix_vente: new Prisma.Decimal(salePrice),
            prix_achat: initialPurchasePrice,
          },
          select: { id: true },
        });
        if (quantity > 0) {
          await this.stock.recevoirDansTransaction(tx, {
            userId,
            storeId,
            stockId: stockRow.id,
            quantity,
            unitCost: purchasePrice,
            reference: `CSV-${rowNumber}`,
            note: `Stock initial importé (ligne ${rowNumber})`,
          });
        }
        await this.audit.record(tx, {
          storeId,
          actorId: userId,
          action: 'inventory.stock_csv_created',
          entityType: 'stock',
          entityId: stockRow.id,
          description: `Stock créé par import CSV (ligne ${rowNumber})`,
          before: {},
          after: {
            quantityOnHand: quantity,
            reorderThreshold: threshold,
            sellingPrice: salePrice,
            purchasePrice: purchasePrice ?? null,
          },
        });
        created += 1;
      }
      return { created, updated };
    });
  }

  private valueForExport(record: Record<string, unknown>, header: string) {
    if (header === 'stock_id') return record.id;
    if (header === 'quantite_reservee') return record.quantite_reservee;
    return record[header] ?? '';
  }

  private createDto(
    values: Record<string, string>,
    quantity: number,
    threshold: number,
    salePrice: string,
    purchasePrice: string | undefined,
    rowNumber: number,
  ) {
    const type = values.type_article as TypeArticleStock;
    if (!Object.values(TypeArticleStock).includes(type)) {
      throw new BadRequestException(`Le type d’article de la ligne ${rowNumber} est invalide.`);
    }
    const input = Object.assign(new CreateStockDto(), {
      emplacement_id: values.emplacement_id,
      type_article: type,
      conception_verre: values.conception_verre || undefined,
      traitement_verre: values.traitement_verre || undefined,
      puissance_droite: parseOptionalNumber(values.puissance_droite, 'puissance_droite', rowNumber),
      puissance_gauche: parseOptionalNumber(values.puissance_gauche, 'puissance_gauche', rowNumber),
      marque_reference: values.marque_reference || undefined,
      age_monture: values.age_monture || undefined,
      public_cible: values.public_cible || undefined,
      taille_monture: values.taille_monture || undefined,
      quantite_disponible: quantity,
      seuil_reapprovisionnement: threshold,
      prix_vente: salePrice,
      prix_achat: purchasePrice,
    });
    if (
      input.conception_verre &&
      !Object.values(ConceptionVerreStock).includes(input.conception_verre)
    ) {
      throw new BadRequestException(`La conception de verre de la ligne ${rowNumber} est invalide.`);
    }
    if (
      input.traitement_verre &&
      !Object.values(TraitementVerreStock).includes(input.traitement_verre)
    ) {
      throw new BadRequestException(`Le traitement de verre de la ligne ${rowNumber} est invalide.`);
    }
    if (
      input.age_monture &&
      !Object.values(AgeMontureStock).includes(input.age_monture)
    ) {
      throw new BadRequestException(`L’âge de monture de la ligne ${rowNumber} est invalide.`);
    }
    if (
      input.public_cible &&
      !Object.values(PublicCible).includes(input.public_cible)
    ) {
      throw new BadRequestException(`La cible de la ligne ${rowNumber} est invalide.`);
    }
    return input;
  }
}

function parseCsv(csv: string): string[][] {
  const text = csv.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let value = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        value += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        value += character;
      }
    } else if (character === '"' && value.length === 0) {
      quoted = true;
    } else if (character === ',') {
      row.push(value);
      value = '';
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && text[index + 1] === '\n') index += 1;
      row.push(value);
      if (row.some((cell) => cell.trim() !== '')) rows.push(row);
      row = [];
      value = '';
    } else {
      value += character;
    }
  }
  if (quoted) throw new BadRequestException('Le fichier CSV contient une cellule non terminée.');
  row.push(value);
  if (row.some((cell) => cell.trim() !== '')) rows.push(row);
  if (rows.length === 0) return [];
  rows[0] = rows[0].map((cell) => cell.trim());
  return rows;
}

function parseNonNegativeInteger(value: string, field: string, rowNumber: number) {
  if (!/^(0|[1-9]\d*)$/.test(value)) {
    throw new BadRequestException(`${field} invalide à la ligne ${rowNumber}.`);
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) {
    throw new BadRequestException(`${field} dépasse la limite autorisée à la ligne ${rowNumber}.`);
  }
  return parsed;
}

function parseOptionalNumber(value: string, field: string, rowNumber: number) {
  if (!value) return undefined;
  if (!/^-?\d+(?:\.\d{1,2})?$/.test(value)) {
    throw new BadRequestException(`${field} invalide à la ligne ${rowNumber}.`);
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    throw new BadRequestException(`${field} invalide à la ligne ${rowNumber}.`);
  }
  return parsed;
}

function parseUnitCost(value: string, rowNumber: number) {
  if (!/^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/.test(value)) {
    throw new BadRequestException(`Le coût d’achat de la ligne ${rowNumber} est invalide.`);
  }
  return value;
}

function csvEscape(value: unknown) {
  let text: string;
  if (value === null || value === undefined) {
    text = '';
  } else if (value instanceof Prisma.Decimal) {
    text = value.toString();
  } else if (value instanceof Date) {
    text = value.toISOString();
  } else if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
  ) {
    text = String(value);
  } else if (typeof value === 'object') {
    const serialized = JSON.stringify(value);
    if (serialized === undefined) {
      throw new BadRequestException('Une valeur du fichier CSV ne peut pas être sérialisée.');
    }
    text = serialized;
  } else {
    throw new BadRequestException('Une valeur du fichier CSV ne peut pas être sérialisée.');
  }
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
