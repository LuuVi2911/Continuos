import express from "express";

import type MessageResponse from "../interfaces/message-response";

import chatbot from "./chatbot";
import emojis from "./emojis";

const router = express.Router();

router.get<object, MessageResponse>("/", (req, res) => {
  res.json({
    message: "API - 👋🌎🌍🌏",
  });
});

router.use("/emojis", emojis);
router.use("/", chatbot);

export default router;
