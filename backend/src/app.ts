import cors from "cors";
import express from "express";
import apiRouter from "./routes/api.js";
import uploadsRouter from "./routes/uploads.js";
import { errorHandler } from "./middleware/errors.js";

const app = express();

app.disable("x-powered-by");
app.use(cors());
app.use(express.json({ limit: "1mb" }));
app.use("/uploads", uploadsRouter);
app.use("/api", apiRouter);
app.use((_request, response) => {
  response.status(404).json({ error: "NOT_FOUND", message: "The requested resource was not found." });
});
app.use(errorHandler);

export default app;
