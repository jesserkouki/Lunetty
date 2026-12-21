import {
  ExecutionContext,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { RoleMembre } from '@prisma/client';
import { Test, TestingModule } from '@nestjs/testing';
import { App } from 'supertest/types';
import request from 'supertest';
import { JwtAuthGuard } from '../src/auth/jwt-auth.guard';
import { StoreAuthorizationService } from '../src/common/guards/store-authorization.service';
import { FrameImageUploadService } from '../src/catalogue/frame-image-upload.service';
import { InventoryController } from '../src/inventory/inventory.controller';
import { InventoryCsvService } from '../src/inventory/inventory-csv.service';
import { InventoryService } from '../src/inventory/inventory.service';
import { ReferenceScanService } from '../src/inventory/reference-scan.service';
import { StockService } from '../src/inventory/stock.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('InventoryController (empty inventory)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const emptyAggregate = {
      references: 0n,
      units: 0n,
      reserved_units: 0n,
      purchase_value: '0',
      selling_value: '0',
      low: 0n,
      out: 0n,
      total: 0n,
      frames: 0n,
      prescription_glasses: 0n,
      sun_glasses: 0n,
      contacts: 0n,
    };
    const prisma = {
      magasin: {
        findFirst: jest.fn().mockResolvedValue({ devise: 'TND' }),
      },
      stock: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      $queryRaw: jest.fn().mockResolvedValue([emptyAggregate]),
    };
    const authorization = {
      requirePermission: jest
        .fn()
        .mockResolvedValue({ role: RoleMembre.GERANT }),
    };
    const inventory = new InventoryService(
      prisma as unknown as PrismaService,
      authorization as unknown as StoreAuthorizationService,
      {} as never,
      {} as never,
    );
    const authGuard = {
      canActivate: (context: ExecutionContext) => {
        const request = context
          .switchToHttp()
          .getRequest<{ user?: { id: string } }>();
        request.user = { id: 'seller-id' };
        return true;
      },
    };
    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [InventoryController],
      providers: [
        { provide: InventoryService, useValue: inventory },
        { provide: InventoryCsvService, useValue: {} },
        { provide: ReferenceScanService, useValue: {} },
        { provide: FrameImageUploadService, useValue: {} },
        { provide: StockService, useValue: {} },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue(authGuard)
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('returns 200 with empty stock and counters', async () => {
    const response = await request(app.getHttpServer())
      .get(
        '/api/v1/stores/ae6ec0db-b63c-4050-a000-677c30b6d0f3/inventory?page=1&limit=20',
      )
      .expect(200);

    expect(response.body).toMatchObject({
      data: [],
      meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
      compteurs: {
        tous: 0,
        stock_bas: 0,
        ruptures: 0,
        par_type: {
          montures: 0,
          verres_vue: 0,
          verres_soleil: 0,
          lentilles: 0,
        },
      },
      currency: 'TND',
    });
  });

  it('returns 200 with a zero-valued summary', async () => {
    const response = await request(app.getHttpServer())
      .get(
        '/api/v1/stores/ae6ec0db-b63c-4050-a000-677c30b6d0f3/inventory/resume',
      )
      .expect(200);

    expect(response.body).toEqual({
      references: 0,
      unites: 0,
      reservees: 0,
      valeur_achat: '0',
      valeur_vente: '0',
      stock_bas: 0,
      ruptures: 0,
      devise: 'TND',
    });
  });
});
