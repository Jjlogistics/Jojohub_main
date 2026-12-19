import jwt from "jsonwebtoken"

const requiredSecret = (name) => {
    const secret = process.env[name]
    if (!secret) throw new Error(`${name} must be configured in the backend environment.`)
    return secret
}

export const accessToken = (payload) => {
    return jwt.sign(
        { ...payload, tokenType: "access" },
        requiredSecret("JWT_ACCESS_SECRET"),
        { expiresIn: process.env.JWT_ACCESS_TOKEN_EXPIRES_IN || "15m" }
    )
}

export const refreshToken = (payload) => {
    return jwt.sign(
        { ...payload, tokenType: "refresh" },
        requiredSecret("JWT_REFRESH_SECRET"),
        { expiresIn: process.env.JWT_REFRESH_TOKEN_EXPIRES_IN || "7d" }
    )
}

export const emailVerificationToken = (payload) => {
    return jwt.sign(
        { ...payload, tokenType: "email_verification" },
        requiredSecret("JWT_ACCESS_SECRET"),
        { expiresIn: process.env.JWT_EMAIL_VERIFICATION_TOKEN_EXPIRES_IN || "24h" }
    )
}

export const verifyAccessToken = (token) => jwt.verify(token, requiredSecret("JWT_ACCESS_SECRET"))
export const verifyRefreshToken = (token) => jwt.verify(token, requiredSecret("JWT_REFRESH_SECRET"))
