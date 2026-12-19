import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { AliExpressToken } from "../models/aliexpressTokenSchema.js";

const TOKEN_DOCUMENT_ID = "catalog";

const getEncryptionKey = () => {
    const secret = process.env.ALIEXPRESS_ENCRYPTION_KEY;
    if (!secret) {
        throw new Error("ALIEXPRESS_ENCRYPTION_KEY must be configured to store refreshed AliExpress tokens.");
    }

    return createHash("sha256").update(secret, "utf8").digest();
};

const encrypt = (tokens) => {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
    const ciphertext = Buffer.concat([
        cipher.update(JSON.stringify(tokens), "utf8"),
        cipher.final(),
    ]);

    return [iv, cipher.getAuthTag(), ciphertext].map((part) => part.toString("base64")).join(".");
};

const decrypt = (value) => {
    const [ivValue, tagValue, ciphertextValue] = value.split(".");
    if (!ivValue || !tagValue || !ciphertextValue) {
        throw new Error("Stored AliExpress token data is invalid.");
    }

    const decipher = createDecipheriv("aes-256-gcm", getEncryptionKey(), Buffer.from(ivValue, "base64"));
    decipher.setAuthTag(Buffer.from(tagValue, "base64"));
    const plaintext = Buffer.concat([
        decipher.update(Buffer.from(ciphertextValue, "base64")),
        decipher.final(),
    ]).toString("utf8");

    return JSON.parse(plaintext);
};

export async function loadAliExpressTokens() {
    const fromEnvironment = {
        accessToken: process.env.ALIEXPRESS_ACCESS_TOKEN?.trim() || "",
        refreshToken: process.env.ALIEXPRESS_REFRESH_TOKEN?.trim() || "",
        accessTokenExpiresAt: process.env.ALIEXPRESS_ACCESS_TOKEN_EXPIRES_AT || "",
        refreshTokenExpiresAt: process.env.ALIEXPRESS_REFRESH_TOKEN_EXPIRES_AT || "",
    };

    if (mongoose.connection.readyState !== 1) return fromEnvironment;

    const stored = await AliExpressToken.findById(TOKEN_DOCUMENT_ID).lean();
    return stored ? decrypt(stored.encryptedTokens) : fromEnvironment;
}

export async function saveAliExpressTokens(tokens) {
    if (mongoose.connection.readyState !== 1) {
        throw new Error("MongoDB must be connected to safely persist refreshed AliExpress tokens.");
    }

    await AliExpressToken.findByIdAndUpdate(
        TOKEN_DOCUMENT_ID,
        { encryptedTokens: encrypt(tokens) },
        { upsert: true, new: true, setDefaultsOnInsert: true },
    );
}
