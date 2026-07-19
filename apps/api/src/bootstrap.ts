import type { INestApplication } from "@nestjs/common";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import helmet from "helmet";

export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix("api/v1");
  app.use(helmet());
  app.enableCors({
    origin: ["http://localhost:3000", "http://127.0.0.1:3000"],
    credentials: false,
  });

  const config = new DocumentBuilder()
    .setTitle("KroyBikroy public marketplace API")
    .setDescription("REST/JSON public discovery API. All included records are demonstration data.")
    .setVersion("0.1.0")
    .build();
  SwaggerModule.setup("api/docs", app, SwaggerModule.createDocument(app, config));
}
