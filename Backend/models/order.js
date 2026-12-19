import mongoose from "mongoose";

const orderItemSchema = new mongoose.Schema({
    productId: { type: String, required: true },
    slug: { type: String, required: true },
    name: { type: String, required: true },
    image: { type: String, required: true },
    color: { type: String, default: "" },
    quantity: { type: Number, required: true, min: 1, max: 99 },
    unitPriceUsd: { type: Number, required: true, min: 0 },
    lineTotalMinor: { type: Number, required: true, min: 1 },
}, { _id: false });

const orderSchema = new mongoose.Schema({
    reference: { type: String, required: true, unique: true, index: true },
    customer: {
        name: { type: String, required: true, maxlength: 120 },
        email: { type: String, required: true, maxlength: 254 },
        phone: { type: String, required: true, maxlength: 40 },
        address: { type: String, required: true, maxlength: 240 },
        city: { type: String, required: true, maxlength: 100 },
        postalCode: { type: String, required: true, maxlength: 30 },
        country: { type: String, required: true, maxlength: 80 },
    },
    items: { type: [orderItemSchema], required: true, validate: [(items) => items.length > 0, "An order must contain at least one item."] },
    currency: { type: String, enum: ["NGN"], default: "NGN", required: true },
    fxRateUsdToNgn: { type: Number, required: true, min: 0.000001 },
    fxRateSource: { type: String, enum: ["exchange-rate-api", "environment-fallback"], required: true },
    totalUsd: { type: Number, required: true, min: 0 },
    amountMinor: { type: Number, required: true, min: 1 },
    paymentMethod: { type: String, enum: ["paystack", "stripe", "bank_transfer"], required: true },
    paymentStatus: { type: String, enum: ["pending", "paid", "failed", "refunded"], default: "pending" },
    status: { type: String, enum: ["pending", "processing", "shipped", "delivered", "cancelled"], default: "pending" },
    providerReference: { type: String, default: "", index: true },
    providerSessionId: { type: String, default: "" },
    paidAt: { type: Date },
    receiptEmailSentAt: { type: Date },
    receiptEmailSendingAt: { type: Date },
}, { timestamps: true });

orderSchema.index({ createdAt: -1 });
orderSchema.index({ paymentStatus: 1, status: 1 });

export const Order = mongoose.model("Order", orderSchema);
