import express from "express";
import dotenv from "dotenv";
dotenv.config();
import connectDb from "./configs/db.js";
import cors from "cors";
import cookieParser from "cookie-parser";
import authRouter from "./routes/auth.route.js";
import agentRouter from "./routes/agent.routes.js";
import chatRouter from "./routes/chat.route.js";
import { getMCPTools } from "./mcp/langgraph-mcp.js";
import integrationRouter from "./routes/integration.route.js";

const app = express();
const PORT = process.env.PORT || 8000;

app.use(express.json());
app.use(cors({
    origin: process.env.FRONTEND_URL || "http://localhost:5173", // Replace with your frontend URL
    credentials: true // Allow cookies to be sent
}))
app.use(cookieParser()); // Add this line to parse cookies

app.use("/api/auth", authRouter);
app.use("/api/agents", agentRouter);
app.use("/api/chat", chatRouter);
app.use("/api/integrations",integrationRouter)

app.listen(PORT, () => {
    connectDb();
    console.log(`Server is running on port ${PORT}`);
});