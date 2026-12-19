import dotenv from "dotenv";
import nodemailer from "nodemailer";

dotenv.config({ path: "./.env" });

const configuredPort = Number(process.env.EMAIL_PORT || 587);
const port = Number.isInteger(configuredPort) && configuredPort > 0 && configuredPort <= 65535
    ? configuredPort
    : 587;
const secure = process.env.EMAIL_SECURE === "true" || port === 465;
const family = process.env.EMAIL_FAMILY === "6" ? 6 : 4;

export function isEmailConfigured() {
    return Boolean(
        process.env.EMAIL_HOST?.trim()
        && process.env.EMAIL_USER?.trim()
        && process.env.EMAIL_PASS?.trim()
        && Number.isInteger(configuredPort)
        && configuredPort > 0
        && configuredPort <= 65535,
    );
}

export const verificationEmailTransport = nodemailer.createTransport({
    host: process.env.EMAIL_HOST,
    port,
    secure,
    requireTLS: !secure,
    family,
    connectionTimeout: 20_000,
    greetingTimeout: 20_000,
    socketTimeout: 30_000,
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS
    }
});

const escapeHtml = (value) => value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
})[character]);

const receiptLogoUrl = "https://res.cloudinary.com/tjmnkfwb/image/upload/v1797588037/site-image2.png";

function formatReceiptAmount(amountMinor, currency) {
    return new Intl.NumberFormat("en-NG", { style: "currency", currency }).format(amountMinor / 100);
}

export function buildReceiptEmail(order) {
    const paidAt = new Date(order.paidAt || order.createdAt || Date.now());
    const paymentMethods = {
        paystack: "Paystack",
        stripe: "Stripe",
        bank_transfer: "Bank transfer",
    };
    const itemText = order.items.map((item) => {
        const option = item.color ? ` (${item.color})` : "";
        return `${item.name}${option} × ${item.quantity} — ${formatReceiptAmount(item.lineTotalMinor, order.currency)}`;
    }).join("\n");
    const itemRows = order.items.map((item) => {
        const option = item.color ? ` · ${escapeHtml(item.color)}` : "";
        return `<tr>
            <td style="padding:12px 8px;border-bottom:1px solid #e7e4dc;color:#34372d;">${escapeHtml(item.name)}${option}<br><span style="color:#77766f;font-size:13px;">Qty ${item.quantity}</span></td>
            <td style="padding:12px 8px;border-bottom:1px solid #e7e4dc;color:#34372d;text-align:right;white-space:nowrap;">${escapeHtml(formatReceiptAmount(item.lineTotalMinor, order.currency))}</td>
        </tr>`;
    }).join("");
    const shippingAddress = [order.customer.address, order.customer.city, order.customer.postalCode, order.customer.country]
        .map(escapeHtml)
        .join(", ");
    const paidAtText = paidAt.toLocaleString("en-NG", { timeZone: "Africa/Lagos" });
    const total = formatReceiptAmount(order.amountMinor, order.currency);
    const paymentMethod = paymentMethods[order.paymentMethod] || "Online payment";

    return {
        subject: `Your Jojo Global Mart receipt — ${order.reference}`,
        text: [
            "Jojo Global Mart",
            "Payment receipt",
            `Order reference: ${order.reference}`,
            `Date paid: ${paidAtText}`,
            `Payment method: ${paymentMethod}`,
            "",
            itemText,
            "",
            `Total paid: ${total}`,
            `Customer: ${order.customer.name} (${order.customer.email})`,
            `Delivery address: ${order.customer.address}, ${order.customer.city}, ${order.customer.postalCode}, ${order.customer.country}`,
            "Thank you for shopping with Jojo Global Mart.",
        ].join("\n"),
        html: `
            <div style="max-width:640px;margin:0 auto;padding:32px 20px;color:#34372d;font-family:Arial,sans-serif;line-height:1.55;">
                <header style="padding-bottom:24px;border-bottom:1px solid #e7e4dc;text-align:center;">
                    <img src="${receiptLogoUrl}" alt="Jojo Global Mart" width="180" style="display:inline-block;width:180px;max-width:100%;height:auto;">
                    <h1 style="margin:18px 0 0;font-size:22px;">Payment receipt</h1>
                </header>
                <p>Hello ${escapeHtml(order.customer.name)},</p>
                <p>Your payment was successful. Thank you for shopping with Jojo Global Mart.</p>
                <table style="width:100%;border-collapse:collapse;font-size:14px;">
                    <tbody>
                        <tr><td style="padding:6px 0;color:#77766f;">Order reference</td><td style="padding:6px 0;text-align:right;">${escapeHtml(order.reference)}</td></tr>
                        <tr><td style="padding:6px 0;color:#77766f;">Date paid</td><td style="padding:6px 0;text-align:right;">${escapeHtml(paidAtText)}</td></tr>
                        <tr><td style="padding:6px 0;color:#77766f;">Payment method</td><td style="padding:6px 0;text-align:right;">${escapeHtml(paymentMethod)}</td></tr>
                    </tbody>
                </table>
                <table style="width:100%;margin-top:18px;border-collapse:collapse;font-size:14px;">
                    <thead><tr><th style="padding:10px 8px;border-bottom:1px solid #e7e4dc;text-align:left;">Item</th><th style="padding:10px 8px;border-bottom:1px solid #e7e4dc;text-align:right;">Amount</th></tr></thead>
                    <tbody>${itemRows}</tbody>
                    <tfoot><tr><th style="padding:16px 8px;text-align:left;">Total paid</th><th style="padding:16px 8px;text-align:right;">${escapeHtml(total)}</th></tr></tfoot>
                </table>
                <h2 style="margin:24px 0 6px;font-size:16px;">Delivery details</h2>
                <p style="margin:0;">${escapeHtml(order.customer.name)}<br>${escapeHtml(shippingAddress)}<br>${escapeHtml(order.customer.email)}<br>${escapeHtml(order.customer.phone)}</p>
                <p style="margin-top:28px;color:#77766f;font-size:13px;">Keep this email for your records. Jojo Global Mart</p>
            </div>
        `,
    };
}

export async function sendReceiptEmail(order) {
    if (!isEmailConfigured()) {
        throw new Error("Order receipts are not configured. Set EMAIL_HOST, EMAIL_PORT, EMAIL_USER, and EMAIL_PASS.");
    }
    if (!order || order.paymentStatus !== "paid") {
        throw new Error("A receipt can only be sent for a paid order.");
    }

    const receipt = buildReceiptEmail(order);
    await verificationEmailTransport.sendMail({
        from: process.env.EMAIL_FROM?.trim() || process.env.EMAIL_USER,
        to: order.customer.email,
        ...receipt,
    });
}

export const sendVerificationEmail = async (user, verificationLink) => {
    if (!isEmailConfigured()) {
        throw new Error("Email verification is not configured. Set EMAIL_HOST, EMAIL_PORT, EMAIL_USER, and EMAIL_PASS.");
    }

    await verificationEmailTransport.sendMail({
        from: process.env.EMAIL_FROM?.trim() || process.env.EMAIL_USER,
        to: user.email,
        subject: "Verify your Jojo Global Mart email",
        text: `Welcome ${user.userName}. Verify your email address: ${verificationLink}`,
        html: `
            <h2>Welcome ${escapeHtml(user.userName)}!</h2>
            <p>Please verify your email address before signing in.</p>
            <p><a href="${escapeHtml(verificationLink)}">Verify your email address</a></p>
        `,
    });
};