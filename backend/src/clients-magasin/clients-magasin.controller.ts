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
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AuthenticatedRequest } from '../auth/auth.types';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ClientsMagasinService } from './clients-magasin.service';
import { ClientsMagasinQueryDto } from './dto/clients-magasin-query.dto';
import { CreateClientMagasinDto } from './dto/create-client-magasin.dto';
import { UpdateClientMagasinDto } from './dto/update-client-magasin.dto';
import { LinkClientAccountDto } from './dto/link-client-account.dto';
import { CreateClientPrescriptionDto } from './dto/create-client-prescription.dto';
import { UpdateClientPrescriptionDto } from './dto/update-client-prescription.dto';

@Controller('stores/:storeId/clients')
@UseGuards(JwtAuthGuard)
@ApiTags('Store Clients')
@ApiBearerAuth()
@ApiParam({ name: 'storeId', format: 'uuid' })
export class ClientsMagasinController {
  constructor(private readonly clients: ClientsMagasinService) {}

  @Get()
  @ApiOperation({ summary: 'List customers belonging to the active store' })
  list(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Query() query: ClientsMagasinQueryDto,
  ) {
    return this.clients.list(user.id, storeId, query);
  }

  @Post()
  @ApiOperation({ summary: 'Create a store-specific customer record' })
  create(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Body() input: CreateClientMagasinDto,
  ) {
    return this.clients.create(user.id, storeId, input);
  }

  @Post('import.csv')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Import customers from a CSV file' })
  async importCsv(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @UploadedFile() file: { buffer: Buffer } | undefined,
  ) {
    if (!file) throw new BadRequestException('Sélectionnez un fichier CSV.');
    return this.clients.importCsv(
      user.id,
      storeId,
      file.buffer.toString('utf8'),
    );
  }

  @Get(':clientId/export')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Export a customer record and its health data' })
  exportClient(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('clientId', ParseUUIDPipe) clientId: string,
  ) {
    return this.clients.exportClient(user.id, storeId, clientId);
  }

  @Get(':clientId/ordonnances')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Read and audit a store customer’s prescriptions' })
  listPrescriptions(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('clientId', ParseUUIDPipe) clientId: string,
  ) {
    return this.clients.listPrescriptions(user.id, storeId, clientId);
  }

  @Post(':clientId/ordonnances')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Create a prescription for a store customer' })
  createPrescription(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @Body() input: CreateClientPrescriptionDto,
  ) {
    return this.clients.createPrescription(
      user.id,
      storeId,
      clientId,
      input,
    );
  }

  @Patch(':clientId/ordonnances/:prescriptionId')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Update and audit a store customer’s prescription' })
  updatePrescription(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @Param('prescriptionId', ParseUUIDPipe) prescriptionId: string,
    @Body() input: UpdateClientPrescriptionDto,
  ) {
    return this.clients.updatePrescription(
      user.id,
      storeId,
      clientId,
      prescriptionId,
      input,
    );
  }

  @Delete(':clientId/ordonnances/:prescriptionId')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Delete a prescription at the customer’s request' })
  removePrescription(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @Param('prescriptionId', ParseUUIDPipe) prescriptionId: string,
  ) {
    return this.clients.removePrescription(
      user.id,
      storeId,
      clientId,
      prescriptionId,
    );
  }

  @Post(':clientId/link')
  @ApiOperation({ summary: 'Link a store customer to a platform account with consent' })
  linkAccount(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @Body() input: LinkClientAccountDto,
  ) {
    return this.clients.linkAccount(
      user.id,
      storeId,
      clientId,
      input.consentement_explicite,
    );
  }

  @Get(':clientId')
  @ApiOperation({ summary: 'Read a customer and its store-specific activity' })
  get(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('clientId', ParseUUIDPipe) clientId: string,
  ) {
    return this.clients.get(user.id, storeId, clientId);
  }

  @Patch(':clientId')
  @ApiOperation({ summary: 'Update a store-specific customer record' })
  update(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @Body() input: UpdateClientMagasinDto,
  ) {
    return this.clients.update(user.id, storeId, clientId, input);
  }

  @Delete(':clientId')
  @ApiOperation({ summary: 'Soft-delete a customer with no active orders' })
  remove(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('storeId', ParseUUIDPipe) storeId: string,
    @Param('clientId', ParseUUIDPipe) clientId: string,
  ) {
    return this.clients.remove(user.id, storeId, clientId);
  }
}
