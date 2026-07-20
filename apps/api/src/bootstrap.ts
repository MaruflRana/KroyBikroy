import type { INestApplication } from "@nestjs/common";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import helmet from "helmet";

export function configureApp(app: INestApplication): void {
  const webOrigin = process.env.WEB_ORIGIN ?? "http://localhost:3000";
  app.setGlobalPrefix("api/v1");
  app.use(helmet());
  app.enableCors({
    origin: [webOrigin],
    credentials: true,
  });

  const config = new DocumentBuilder()
    .setTitle("KroyBikroy public marketplace API")
    .setDescription("REST/JSON public discovery API. All included records are demonstration data.")
    .setVersion("0.1.0")
    .addCookieAuth("kb_session")
    .build();
  SwaggerModule.setup("api/docs", app, SwaggerModule.createDocument(app, config));
}
