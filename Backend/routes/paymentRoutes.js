import express from "express";
import {
    createCheckout,
    getOrderPaymentStatus,
    getPaymentConfig,
    verifyPaystackCheckout,
    verifyStripeCheckout,
} from "../controllers/paymentController.js";

const router = express.Router();
router.get("/config", getPaymentConfig);
router.post("/checkout", createCheckout);
router.get("/verify/paystack", verifyPaystackCheckout);
router.get("/verify/stripe", verifyStripeCheckout);
router.get("/orders/:reference/status", getOrderPaymentStatus);

export default router;
