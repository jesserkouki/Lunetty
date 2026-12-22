import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { json, urlencoded } from 'express'; // AJOUT
import express from 'express';
import { resolve } from 'node:path';
import { AppModule, ObserveInstrument } from './app.module';
import { createValidationException } from './common/validation-messages';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    instrument: ObserveInstrument,
    bodyParser: false, // AJOUT : on règle nous-mêmes la taille max des requêtes
  });
  app.use(json({ limit: '2mb' })); // AJOUT : autorise les selfies (base64)
  app.use(urlencoded({ extended: true, limit: '2mb' })); // AJOUT
  app.use('/uploads', express.static(resolve(process.cwd(), 'uploads')));
  app.setGlobalPrefix('api/v1');
  app.enableCors({
    origin: (process.env.CORS_ORIGINS ?? 'http://localhost:3001')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    credentials: true,
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
      exceptionFactory: createValidationException,
    }),
  );

  const swaggerConfig = new DocumentBuilder()
    .setTitle('API Lunetty')
    .setDescription(
      'API métier de Lunetty. L’administration de la plateforme nécessite un jeton d’accès actif pour un compte super-administrateur.',
    )
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document, {
    jsonDocumentUrl: 'api/docs-json',
    swaggerOptions: { persistAuthorization: true },
    useGlobalPrefix: false,
  });

  await app.listen(process.env.PORT ?? 3000, '0.0.0.0');
}
void bootstrap();