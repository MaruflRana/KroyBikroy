import "reflect-metadata";

import { NestFactory } from "@nestjs/core";
import { config as loadEnvironment } from "dotenv";
import { fileURLToPath } from "node:url";

import { parseEnvironment } from "@kroybikroy/config";

import { AppModule } from "./app.module.js";
import { configureApp } from "./bootstrap.js";

loadEnvironment({ path: fileURLToPath(new URL("../../../.env", import.meta.url)), quiet: true });

async function bootstrap(): Promise<void> {
  const environment = parseEnvironment(process.env);
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  await app.listen(environment.apiPort);
}

void bootstrap();
