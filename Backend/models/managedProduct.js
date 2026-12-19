import mongoose from "mongoose";

const managedProductSchema = new mongoose.Schema({
    source: {
        type: String,
        enum: ["local", "aliexpress"],
        default: "local",
        required: true,
    },
    sourceProductId: {
        type: String,
        trim: true,
        default: "",
    },
    slug: {
        type: String,
        trim: true,
        lowercase: true,
        required: true,
        unique: true,
        maxlength: 120,
    },
    name: { type: String, trim: true, required: true, maxlength: 160 },
    category: { type: String, trim: true, required: true, maxlength: 80 },
    description: { type: String, trim: true, required: true, maxlength: 3000 },
    priceUsd: { type: Number, required: true, min: 0.01, max: 1000000 },
    compareAtPriceUsd: { type: Number, default: 0, min: 0, max: 1000000 },
    rating: { type: Number, default: 0, min: 0, max: 5 },
    reviewCount: { type: Number, default: 0, min: 0, max: 10000000 },
    badge: { type: String, trim: true, default: "", maxlength: 40 },
    image: { type: String, trim: true, required: true, maxlength: 2048 },
    colors: { type: [String], default: [] },
    inStock: { type: Boolean, default: true },
    isActive: { type: Boolean, default: true },
}, { timestamps: true });

managedProductSchema.index(
    { source: 1, sourceProductId: 1 },
    { unique: true, partialFilterExpression: { source: "aliexpress", sourceProductId: { $type: "string", $gt: "" } } },
);

export const ManagedProduct = mongoose.model("ManagedProduct", managedProductSchema);
