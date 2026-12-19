import mongoose from "mongoose";

const aliexpressTokenSchema = new mongoose.Schema({
    _id: {
        type: String,
        default: "catalog",
    },
    encryptedTokens: {
        type: String,
        required: true,
    },
}, {
    timestamps: true,
});

export const AliExpressToken = mongoose.models.AliExpressToken
    || mongoose.model("AliExpressToken", aliexpressTokenSchema);
