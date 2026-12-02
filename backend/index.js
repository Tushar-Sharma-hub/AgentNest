import express from "express";
import dotenv from "dotenv";
dotenv.config();
import connectDb from "./config/db.js";

const app = express();
const PORT = process.env.PORT || 8000;

app.listen(PORT, () => {
    connectDb();
    console.log(`Server is running on port ${PORT}`);
});