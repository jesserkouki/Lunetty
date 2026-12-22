import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Patch,
  ParseUUIDPipe,
  Post,
  Query,
  StreamableFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AuthenticatedRequest } from '../auth/auth.types';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PaginationDto } from '../common/dto/pagination.dto';
import { CreateStorefrontProductDto } from './dto/create-storefront-product.dto';
import { UpdateStorefrontProductDto } from './dto/update-storefront-product.dto';
import {
  StorefrontProductFile,
  StorefrontProductsService,
} from './storefront-products.service';

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const VIDEO_TYPES = new Set(['video/mp4', 'video/webm']);

@Controller('stores/:storeId/showcase-products')
@ApiTags('Storefront Products')
@ApiParam({ name: 'storeId', format: 'uuid' })
export class StorefrontProductsController {
  constructor(private readonly products: StorefrontProductsService) {}

  @Get()
  @ApiOperation({ summary: 'Lister les produits publiés directement en boutique' })
  list(
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Query() pagination: PaginationDto,
  ) {
    return this.products.listPublic(storeId, pagination);
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post()
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'images', maxCount: 6 },
        { name: 'video', maxCount: 1 },
      ],
      {
        limits: { fileSize: 5 * 1024 * 1024, files: 7 },
        fileFilter: (_request, file, callback) => {
          const validType =
            file.fieldname === 'images'
              ? IMAGE_TYPES.has(file.mimetype)
              : file.fieldname === 'video' && VIDEO_TYPES.has(file.mimetype);
          if (!validType) {
            callback(
              new BadRequestException(
                'Utilisez des images JPEG, PNG ou WebP, et des vidéos MP4 ou WebM.',
              ),
              false,
            );
            return;
          }
          callback(null, true);
        },
      },
    ),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        description: { type: 'string' },
        category: { type: 'string' },
        includesLenses: {
          type: 'boolean',
          default: false,
          description: 'Le produit comprend-il ses verres ?',
        },
        color: { type: 'string' },
        condition: { type: 'string' },
        price: { type: 'number' },
        originalPrice: { type: 'number' },
        images: { type: 'array', items: { type: 'string', format: 'binary' } },
        video: { type: 'string', format: 'binary' },
      },
      required: [
        'title',
        'description',
        'category',
        'condition',
        'price',
        'images',
      ],
    },
  })
  @ApiOperation({
    summary: 'Créer et publier immédiatement un produit dans la boutique',
  })
  create(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Body() input: CreateStorefrontProductDto,
    @UploadedFiles()
    files: {
      images?: StorefrontProductFile[];
      video?: StorefrontProductFile[];
    },
  ) {
    return this.products.create(
      user.id,
      storeId,
      input,
      files?.images ?? [],
      files?.video?.[0],
    );
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Patch(':productId')
  @ApiOperation({ summary: 'Modifier un produit publié directement en boutique' })
  update(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() input: UpdateStorefrontProductDto,
  ) {
    return this.products.update(user.id, storeId, productId, input);
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Delete(':productId')
  @ApiOperation({ summary: 'Supprimer un produit publié directement en boutique' })
  remove(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('productId', ParseUUIDPipe) productId: string,
  ) {
    return this.products.remove(user.id, storeId, productId);
  }

  @Get(':productId/media/:mediaId')
  @Header('Cache-Control', 'public, max-age=31536000, immutable')
  @Header('X-Content-Type-Options', 'nosniff')
  @ApiOperation({ summary: 'Lire les médias d’un produit publié en boutique' })
  readMedia(
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Param('mediaId', ParseUUIDPipe) mediaId: string,
  ) {
    return this.products
      .readPublicMedia(storeId, productId, mediaId)
      .then(
        ({ buffer, contentType }) =>
          new StreamableFile(buffer, { type: contentType }),
      );
  }
}
