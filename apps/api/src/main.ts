import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { loadEnv } from './env';
import { requestIdMiddleware } from './common/core';

async function bootstrap() {
  const env = loadEnv();
  const { AppModule } = await import('./app.module');
  const app = await NestFactory.create(AppModule, { bufferLogs: false, rawBody: true });
  app.setGlobalPrefix('api/v1');
  app.use(requestIdMiddleware);
  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({ origin: env.WEB_ORIGIN.split(','), credentials: true });
  (app.getHttpAdapter().getInstance() as { set: (k: string, v: unknown) => void }).set('trust proxy', 1);
  if (env.NODE_ENV !== 'production') {
    const doc = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('Sipsara Knowledge Hub API').setVersion('1').addBearerAuth().build());
    SwaggerModule.setup('api/docs', app, doc);
  }
  app.enableShutdownHooks();
  await app.listen(env.PORT, '0.0.0.0');
}
bootstrap();
