import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { loadEnv, isDeployed } from './env';
import { PrismaService, requestIdMiddleware } from './common/core';
import { clientIpMiddleware } from './common/client-ip';

async function bootstrap() {
  const env = loadEnv();
  const { AppModule } = await import('./app.module');
  const app = await NestFactory.create(AppModule, { bufferLogs: false, rawBody: true });
  app.setGlobalPrefix('api/v1');
  app.use(requestIdMiddleware);
  app.use(clientIpMiddleware(app.get(PrismaService)));
  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({ origin: env.WEB_ORIGIN.split(','), credentials: true });
  (app.getHttpAdapter().getInstance() as { set: (k: string, v: unknown) => void }).set('trust proxy', 1);
  if (!isDeployed()) {
    const doc = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('Sipsara Knowledge Hub API').setVersion('1').addBearerAuth().build());
    SwaggerModule.setup('api/docs', app, doc);
  }
  app.enableShutdownHooks();
  await app.listen(env.PORT, '0.0.0.0');
  // No separate paid worker is required: unless disabled, the API runs the worker loops itself whenever no
  // dedicated worker is heart-beating (see startEmbeddedWorker). Tests disable it with EMBEDDED_WORKER=false.
  if (process.env.EMBEDDED_WORKER !== 'false' && env.NODE_ENV !== 'test') {
    const { startEmbeddedWorker } = await import('@skh/worker/dist/main');
    const w = startEmbeddedWorker();
    app.getHttpServer().once('close', () => void w.stop());
  }
}
bootstrap();
