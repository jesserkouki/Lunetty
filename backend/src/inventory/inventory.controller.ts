import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
  UseGuards,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import {
  ApiBody,
  ApiBearerAuth,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AuthenticatedRequest } from '../auth/auth.types';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { CreateFrameImageUploadDto } from '../catalogue/dto/create-frame-image-upload.dto';
import {
  FrameImageFile,
  FrameImageUploadService,
} from '../catalogue/frame-image-upload.service';
import { PaginationDto } from '../common/dto/pagination.dto';
import { CreateStockDto } from './dto/create-stock.dto';
import { CreateStockMovementDto } from './dto/create-stock-movement.dto';
import { AdjustStockDto } from './dto/adjust-stock.dto';
import { DamageStockDto } from './dto/damage-stock.dto';
import { InventoryQueryDto } from './dto/inventory-query.dto';
import { StockSuggestionsQueryDto } from './dto/stock-suggestions-query.dto';
import { StockDuplicateQueryDto } from './dto/stock-duplicate-query.dto';
import { ReceiveStockDto } from './dto/receive-stock.dto';
import { TransferStockDto } from './dto/transfer-stock.dto';
import { UpdateStockDto } from './dto/update-stock.dto';
import { InventoryService } from './inventory.service';
import { InventoryCsvService } from './inventory-csv.service';
import { StockService } from './stock.service';
import {
  ReferenceScanService,
  ReferenceScanUpload,
} from './reference-scan.service';

@Controller('stores/:storeId/inventory')
@UseGuards(JwtAuthGuard)
@ApiTags('Inventory')
@ApiBearerAuth()
@ApiParam({ name: 'storeId', format: 'uuid' })
export class InventoryController {
  constructor(
    private readonly inventory: InventoryService,
    private readonly inventoryCsv: InventoryCsvService,
    private readonly referenceScan: ReferenceScanService,
    private readonly frameImages: FrameImageUploadService,
    private readonly stock: StockService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'List inventory for a store you are authorized to manage',
  })
  list(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Query() query: InventoryQueryDto,
  ) {
    return this.inventory.list(user.id, storeId, query);
  }

  @Get('suggestions')
  @ApiOperation({ summary: 'Suggest frame brands, models, and colors for this store' })
  suggestions(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Query() query: StockSuggestionsQueryDto,
  ) {
    return this.inventory.suggestions(user.id, storeId, query);
  }

  @Get('resume')
  @ApiOperation({ summary: 'Summarize stock quantities and value for this store' })
  resume(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
  ) {
    return this.inventory.resume(user.id, storeId);
  }

  @Get('duplicate')
  @ApiOperation({ summary: 'Find a matching frame in the active store' })
  findDuplicate(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Query() query: StockDuplicateQueryDto,
  ) {
    return this.inventory.findDuplicate(user.id, storeId, query);
  }

  @Get('par-code-barres/:ean')
  @ApiOperation({ summary: 'Find a stock item by its barcode within this store' })
  findByBarcode(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('ean') ean: string,
  ) {
    if (!/^\d{8,14}$/.test(ean)) {
      throw new BadRequestException('Le code-barres doit contenir de 8 à 14 chiffres.');
    }
    return this.inventory.findByBarcode(user.id, storeId, ean);
  }

  @Post()
  @ApiOperation({
    summary: 'Create an optical stock item for an active store location',
  })
  create(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Body() input: CreateStockDto,
  ) {
    return this.inventory.create(user.id, storeId, input);
  }

  @Get('export.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="inventaire.csv"')
  async exportCsv(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Query() query: InventoryQueryDto,
  ) {
    const csv = await this.inventoryCsv.exportCsv(user.id, storeId, query);
    return new StreamableFile(Buffer.from(`\uFEFF${csv}`, 'utf8'));
  }

  @Post('import.csv')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
      required: ['file'],
    },
  })
  async importCsv(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @UploadedFile() file: { buffer: Buffer } | undefined,
  ) {
    if (!file) throw new BadRequestException('Sélectionnez un fichier CSV.');
    return this.inventoryCsv.importCsv(user.id, storeId, file.buffer.toString('utf8'));
  }

  @Post('scan-reference')
  @UseInterceptors(
    FileInterceptor('image', {
      limits: { fileSize: 16 * 1024 * 1024 },
      fileFilter: (_request, file, callback) => {
        const allowedTypes = [
          'image/jpeg',
          'image/png',
          'image/webp',
          'image/avif',
        ];
        if (!allowedTypes.includes(file.mimetype)) {
          callback(
            new BadRequestException(
              'Choisissez une photo au format JPEG, PNG, WebP ou AVIF.',
            ),
            false,
          );
          return;
        }
        callback(null, true);
      },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { image: { type: 'string', format: 'binary' } },
      required: ['image'],
    },
  })
  @ApiOperation({
    summary: 'Read an eyeglass frame reference from a photo',
  })
  async scanReference(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @UploadedFile() file: ReferenceScanUpload | undefined,
  ) {
    await this.inventory.authorizeReferenceScan(user.id, storeId);
    if (!file) {
      throw new BadRequestException('Aucune photo reçue.');
    }
    return this.referenceScan.scan(file, { userId: user.id, storeId });
  }

  @Post('frame-images')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(
    FileInterceptor('image', {
      limits: { fileSize: 10 * 1024 * 1024 },
      fileFilter: (_request, file, callback) => {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
          callback(
            new BadRequestException('Utilisez une image JPEG, PNG ou WebP.'),
            false,
          );
          return;
        }
        callback(null, true);
      },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        image: { type: 'string', format: 'binary' },
        brand: { type: 'string' },
        reference: { type: 'string' },
        model: { type: 'string' },
        color: { type: 'string' },
        ean: { type: 'string' },
        visibility: { type: 'string', enum: ['PRIVATE', 'PUBLIC'] },
        confirmPublicSharing: { type: 'boolean' },
      },
      required: ['image', 'brand', 'reference', 'visibility'],
    },
  })
  @ApiOperation({
    summary: 'Upload a store-owned frame image for inventory',
  })
  uploadFrameImage(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Body() input: CreateFrameImageUploadDto,
    @UploadedFile() file: FrameImageFile | undefined,
  ) {
    if (!file) throw new BadRequestException('Sélectionnez une image à téléverser.');
    return this.frameImages.upload(user.id, storeId, input, file);
  }

  @Get('frame-images/:imageId/image')
  @Header('Content-Type', 'image/webp')
  @Header('Cache-Control', 'private, no-store')
  async readFrameImage(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
  ) {
    return new StreamableFile(
      await this.frameImages.readStoreImage(user.id, storeId, imageId),
    );
  }

  @Post('transfer')
  @ApiOperation({ summary: 'Transfer stock between active locations in a store' })
  transfer(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Body() input: TransferStockDto,
  ) {
    return this.stock.transferer(
      user.id,
      storeId,
      input.source_stock_id,
      input.emplacement_dest_id,
      input.quantite,
    );
  }

  @Delete('frame-images/:imageId')
  @ApiOperation({
    summary: 'Delete an unlinked, unapproved uploaded frame image',
  })
  deleteFrameImage(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
  ) {
    return this.frameImages.deleteUnlinkedUpload(user.id, storeId, imageId);
  }

  @Get(':stockId')
  @ApiOperation({ summary: 'Get an inventory record from an authorized store' })
  @ApiParam({ name: 'stockId', format: 'uuid' })
  find(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('stockId', ParseUUIDPipe) stockId: string,
  ) {
    return this.inventory.find(user.id, storeId, stockId);
  }

  @Post(':stockId/receipt')
  receive(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('stockId', ParseUUIDPipe) stockId: string,
    @Body() input: ReceiveStockDto,
  ) {
    return this.stock.recevoir(
      user.id,
      storeId,
      stockId,
      input.quantite,
      input.cout_unitaire,
      input.reference,
      input.note,
    );
  }

  @Post(':stockId/adjustment')
  adjust(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('stockId', ParseUUIDPipe) stockId: string,
    @Body() input: AdjustStockDto,
  ) {
    return this.stock.ajuster(
      user.id,
      storeId,
      stockId,
      input.nouvelle_quantite,
      input.note,
    );
  }

  @Post(':stockId/damage')
  damage(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('stockId', ParseUUIDPipe) stockId: string,
    @Body() input: DamageStockDto,
  ) {
    return this.stock.endommager(
      user.id,
      storeId,
      stockId,
      input.quantite,
      input.note,
      input.reference,
    );
  }

  @Patch(':stockId')
  @ApiOperation({ summary: 'Update the reorder threshold of a stock record' })
  @ApiParam({ name: 'stockId', format: 'uuid' })
  update(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('stockId', ParseUUIDPipe) stockId: string,
    @Body() input: UpdateStockDto,
  ) {
    return this.inventory.update(user.id, storeId, stockId, input);
  }

  @Get(':stockId/movements')
  @ApiOperation({ summary: 'List stock movement history' })
  @ApiParam({ name: 'stockId', format: 'uuid' })
  movements(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('stockId', ParseUUIDPipe) stockId: string,
    @Query() pagination: PaginationDto,
  ) {
    return this.inventory.movements(user.id, storeId, stockId, pagination);
  }

  @Post(':stockId/movements')
  @ApiOperation({
    summary: 'Apply a validated inventory movement in a database transaction',
  })
  @ApiParam({ name: 'stockId', format: 'uuid' })
  createMovement(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('stockId', ParseUUIDPipe) stockId: string,
    @Body() input: CreateStockMovementDto,
  ) {
    return this.inventory.createMovement(user.id, storeId, stockId, input);
  }
}

@Controller('stores/:storeId/catalogue')
@ApiTags('Public Store Catalogue')
@ApiParam({ name: 'storeId', format: 'uuid' })
export class PublicStoreCatalogueController {
  constructor(private readonly inventory: InventoryService) {}

  @Get()
  @ApiOperation({
    summary: 'List published, in-stock frames for an active store',
  })
  list(
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Query() pagination: PaginationDto,
  ) {
    return this.inventory.listPublishedFrames(storeId, pagination);
  }
}
