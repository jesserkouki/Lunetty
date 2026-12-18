import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ClientsMagasinController } from './clients-magasin.controller';
import { ClientsMagasinService } from './clients-magasin.service';

@Module({
  imports: [AuthModule],
  controllers: [ClientsMagasinController],
  providers: [ClientsMagasinService],
  exports: [ClientsMagasinService],
})
export class ClientsMagasinModule {}
