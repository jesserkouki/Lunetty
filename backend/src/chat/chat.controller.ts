import {
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Body,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthenticatedRequest } from '../auth/auth.types';
import { ChatService } from './chat.service';

type ChatUploadFile = {
  buffer: Buffer;
  mimetype: string;
  size: number;
  originalname: string;
};

@UseGuards(JwtAuthGuard)
@Controller('chat')
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Post('orders/:orderId/conversation')
  getOrCreate(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ) {
    return this.chat.getOrCreateForOrder(user.id, orderId);
  }

  @Get('conversations')
  list(@CurrentUser() user: AuthenticatedRequest['user']) {
    return this.chat.listForUser(user.id);
  }

  @Get('conversations/:conversationId')
  detail(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
  ) {
    return this.chat.getConversation(user.id, conversationId);
  }

  @Post('conversations/:conversationId/messages')
  send(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @Body() body: { contenu?: string },
  ) {
    return this.chat.sendMessage(user.id, conversationId, body.contenu);
  }

  @Post('conversations/:conversationId/read')
  markRead(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
  ) {
    return this.chat.markRead(user.id, conversationId);
  }

  @Post('conversations/:conversationId/attachments')
  @UseInterceptors(FileInterceptor('file'))
  attachment(
    @CurrentUser() user: AuthenticatedRequest['user'],
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @UploadedFile() file?: ChatUploadFile,
  ) {
    if (!file) throw new BadRequestException('Aucun fichier fourni.');
    return this.chat.sendAttachment(user.id, conversationId, file);
  }
}
