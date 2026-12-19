import dotenv from "dotenv"
import errorMiddleware from "./middlewares/errorMiddleware.js";

dotenv.config({
    path: "./.env"
})

import express from "express"
import userRouter from "./routes/userRoutes.js"
import morgan from "morgan"
import connect from "./utils/db.js"
import cors from "cors"
import cookieParser from "cookie-parser"
import rateLimit from "express-rate-limit"
import helmet from "helmet"
import uploadRoutes from "./routes/uploadRoutes.js";
import productRouter from "./routes/productRoutes.js";
import adminRouter from "./routes/adminRoutes.js";
import paymentRouter from "./routes/paymentRoutes.js";
import { paystackWebhook, stripeWebhook } from "./controllers/paymentController.js";

const app = express();
const configuredOrigins = [process.env.CORS_ORIGIN, process.env.CLIENT_URL]
    .filter(Boolean)
    .flatMap((origins) => origins.split(","))
    .map((origin) => origin.trim().replace(/\/$/, ""))
    .filter(Boolean);
const localOrigins = process.env.NODE_ENV === "production"
    ? []
    : ["http://localhost:5173", "http://127.0.0.1:5173"];
const allowedOrigins = [...new Set([...configuredOrigins, ...localOrigins])];

app.use(helmet());
app.use(cors({
    origin: allowedOrigins,
    credentials: true,
}));



app.use(express.urlencoded({ extended: true, limit: "16kb" }))

const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,  // time in milliseconds
    max: 100 // limited each ip to 100 request
})

app.use(limiter)
app.use(morgan('dev'))
app.post("/api/v1/payments/webhooks/stripe", express.raw({ type: "application/json", limit: "64kb" }), stripeWebhook);
app.post("/api/v1/payments/webhooks/paystack", express.raw({ type: "application/json", limit: "64kb" }), paystackWebhook);

// this is used to retrieve or parse the data in the request body
app.use(express.json({ limit: "16kb" }))
app.use(cookieParser())
app.get("/api/v1/health", (_req, res) => {
    res.status(200).json({ status: "success", data: { service: "store-api" } });
});
app.use("/api/v1/user", userRouter)
app.use("/api/v1/files", uploadRoutes);
app.use("/api/v1/products", productRouter);
app.use("/api/v1/payments", paymentRouter);
app.use("/api/v1/admin", adminRouter);
app.use(errorMiddleware);



connect();
// creating a server using express
const PORT = process.env.PORT || 5000
app.listen(PORT, ()=>{
    console.log(`Server connected on port: ${PORT}`)
})


