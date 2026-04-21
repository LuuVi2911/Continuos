import cors from "cors";
import express from "express";
import helmet from "helmet";
import morgan from "morgan";
import { resolve } from "node:path";

import type MessageResponse from "./interfaces/message-response";

import api from "./api/index";
import * as middlewares from "./middlewares";

const app = express();

app.use(morgan("dev"));
app.use(helmet());
app.use(cors());
app.use(express.json());

app.get<object, MessageResponse>("/", (req, res) => {
  res.json({
    message: "🦄🌈✨👋🌎🌍🌏✨🌈🦄",
  });
});

app.use("/assets", express.static(resolve(__dirname, "../public")));
app.get("/chatbot", (req, res) => {
  res.sendFile(resolve(__dirname, "../public/chatbot.html"));
});

app.use("/api/v1", api);

app.use(middlewares.notFound);
app.use(middlewares.errorHandler);

export default app;
