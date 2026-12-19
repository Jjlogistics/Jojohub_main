import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import mongoose from "mongoose";
import { products as sampleProducts } from "../data/products.js";
import { ManagedProduct } from "../models/managedProduct.js";
import { Order } from "../models/order.js";
import { sendPaidOrderReceipt } from "../services/orderReceipts.js";
import { getAliExpressProduct } from "../services/aliexpressCatalog.js";
import {
    getBankTransferDetails,
    getUsdToNgnRate,
    PricingUnavailableError,
} from "../services/exchangeRates.js";
import {
    initializePaystack,
    initializeStripe,
    verifyPaystackReference,
    verifyStripeSession,
} from "../services/paymentProviders.js";

const VALID_METHODS = new Set(["paystack", "stripe", "bank_transfer"]);

class CheckoutInputError extends Error {
    constructor(message) {
        super(message);
        this.name = "CheckoutInputError";
    }
}

function getClientUrl() {
    const value = process.env.CLIENT_URL || "http://localhost:5173";
    try {
        const url = new URL(value);
        const localHttp = url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname);
        if (url.protocol !== "https:" && !localHttp) throw new Error("Unsupported client URL protocol.");
        return url.origin;
    } catch {
        throw new Error("CLIENT_URL must be an HTTPS URL (HTTP is allowed for localhost development).");
    }
}

function getPaymentMethodError(method) {
    if (method === "paystack" && !process.env.PAYSTACK_SECRET_KEY?.trim()) {
        return "Paystack checkout is not configured. Please choose another payment method or try again later.";
    }
    if (method === "stripe" && (
        !process.env.STRIPE_SECRET_KEY?.trim()
        || !process.env.STRIPE_WEBHOOK_SECRET?.trim()
    )) {
        return "Stripe checkout is not configured. Please choose another payment method or try again later.";
    }
    if (method === "bank_transfer" && !getBankTransferDetails()) {
        return "Bank transfer is not configured. Please choose another payment method or try again later.";
    }
    return null;
}

function validateCustomer(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const customer = {};
    for (const field of ["name", "email", "phone", "address", "city", "postalCode", "country"]) {
        if (typeof value[field] !== "string") return null;
        const cleaned = value[field].trim();
        const maxLength = field === "address" ? 240 : field === "email" ? 254 : 120;
        if (!cleaned || cleaned.length > maxLength) return null;
        customer[field] = cleaned;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email)) return null;
    customer.email = customer.email.toLowerCase();
    return customer;
}

async function resolveProduct(line) {
    const productId = typeof line.productId === "string" ? line.productId : "";
    const slug = typeof line.slug === "string" ? line.slug : "";
    const managedId = productId.startsWith("managed-") ? productId.slice("managed-".length) : "";
    let managed = managedId
        ? await ManagedProduct.findById(managedId)
        : slug ? await ManagedProduct.findOne({ slug: slug.toLowerCase() }) : null;

    if (managed) {
        if (!managed.isActive || !managed.inStock) throw new CheckoutInputError(`${managed.name} is currently unavailable.`);
        return {
            id: `managed-${managed._id}`,
            slug: managed.slug,
            name: managed.name,
            image: managed.image,
            price: managed.priceUsd,
            colors: managed.colors,
        };
    }

    const sample = sampleProducts.find((item) => item.id === productId || item.slug === slug);
    if (sample) {
        return {
            id: sample.id,
            slug: sample.slug,
            name: sample.name,
            image: sample.image,
            price: Math.round(sample.sourcePrice * (1 + sample.markupPercent / 100) * 100) / 100,
            colors: sample.colors,
        };
    }

    const aliProductId = productId.startsWith("ali-") ? productId.slice(4) : slug;
    if (/^\d{5,24}$/.test(aliProductId)) {
        const liveProduct = await getAliExpressProduct(aliProductId, { shipToCountry: "NG" });
        const overlay = await ManagedProduct.findOne({ source: "aliexpress", sourceProductId: aliProductId });
        if (overlay && (!overlay.isActive || !overlay.inStock)) {
            throw new Error(`${overlay.name} is currently unavailable.`);
        }
        return {
            id: overlay ? `managed-${overlay._id}` : liveProduct.id,
            slug: overlay?.slug || liveProduct.slug,
            name: overlay?.name || liveProduct.name,
            image: overlay?.image || liveProduct.image,
            price: overlay?.priceUsd || liveProduct.price,
            colors: overlay?.colors || liveProduct.colors,
        };
    }

    throw new CheckoutInputError("One or more items in your bag are no longer available.");
}

async function getPricedItems(items, rate) {
    if (!Array.isArray(items) || items.length < 1 || items.length > 50) {
        throw new CheckoutInputError("Your bag must contain between 1 and 50 items.");
    }

    const priced = [];
    for (const line of items) {
        if (!line || typeof line !== "object") throw new CheckoutInputError("Your bag contains an invalid item.");
        const quantity = Number(line.quantity);
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
            throw new CheckoutInputError("Item quantities must be whole numbers between 1 and 99.");
        }

        const product = await resolveProduct(line);
        const color = typeof line.color === "string" ? line.color.trim() : "";
        if (color && product.colors.length > 0 && !product.colors.includes(color)) {
            throw new CheckoutInputError(`The selected option for ${product.name} is no longer available.`);
        }
        const unitAmountMinor = Math.round(product.price * rate * 100);
        if (!Number.isSafeInteger(unitAmountMinor) || unitAmountMinor < 1) {
            throw new CheckoutInputError("A product price is outside the supported payment range.");
        }
        priced.push({
            productId: product.id,
            slug: product.slug,
            name: product.name,
            image: product.image,
            color,
            quantity,
            unitPriceUsd: product.price,
            unitAmountMinor,
            lineTotalMinor: unitAmountMinor * quantity,
        });
    }
    return priced;
}

function paymentReady(method) {
    return !getPaymentMethodError(method);
}

export async function getPaymentConfig(_req, res) {
    try {
        const rate = await getUsdToNgnRate();
        return res.json({
            status: "success",
            data: {
                currency: "NGN",
                fxRate: rate.rate,
                fxSource: rate.source,
                checkoutAvailable: true,
                methods: {
                    paystack: paymentReady("paystack"),
                    stripe: paymentReady("stripe"),
                    bankTransfer: paymentReady("bank_transfer"),
                },
            },
        });
    } catch (error) {
        if (!(error instanceof PricingUnavailableError)) throw error;
        return res.status(200).json({
            status: "success",
            data: {
                currency: "NGN",
                fxRate: null,
                fxSource: null,
                checkoutAvailable: false,
                methods: { paystack: false, stripe: false, bankTransfer: false },
                message: error.message,
            },
        });
    }
}

export async function createCheckout(req, res) {
    if (mongoose.connection.readyState !== 1) {
        return res.status(503).json({ status: "fail", message: "Secure checkout is temporarily unavailable. Please try again later." });
    }
    const { method } = req.body || {};
    if (!VALID_METHODS.has(method)) {
        return res.status(400).json({ status: "fail", message: "Choose a valid payment method." });
    }

    const methodError = getPaymentMethodError(method);
    if (methodError) return res.status(503).json({ status: "fail", message: methodError });

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const customer = validateCustomer(body.customer);
    if (!customer) {
        return res.status(400).json({ status: "fail", message: "Enter valid contact and delivery details." });
    }

    try {
        const { rate, source } = await getUsdToNgnRate();
        const items = await getPricedItems(body.items, rate);
        const amountMinor = items.reduce((total, item) => total + item.lineTotalMinor, 0);
        if (!Number.isSafeInteger(amountMinor) || amountMinor < 1) {
            return res.status(400).json({ status: "fail", message: "The order total is outside the supported payment range." });
        }
        const reference = `MM-${randomUUID()}`;
        const order = await Order.create({
            reference,
            customer,
            items: items.map(({ unitAmountMinor, ...item }) => item),
            currency: "NGN",
            fxRateUsdToNgn: rate,
            fxRateSource: source,
            totalUsd: Math.round(items.reduce((total, item) => total + item.unitPriceUsd * item.quantity, 0) * 100) / 100,
            amountMinor,
            paymentMethod: method,
            providerReference: method === "paystack" ? reference : "",
        });

        if (method === "bank_transfer") {
            return res.status(201).json({
                status: "success",
                data: {
                    reference,
                    paymentStatus: order.paymentStatus,
                    amountMinor,
                    currency: order.currency,
                    bankTransfer: getBankTransferDetails(),
                },
            });
        }

        const clientUrl = getClientUrl();
        try {
            if (method === "paystack") {
                const session = await initializePaystack(order, `${clientUrl}/checkout/return?provider=paystack`);
                order.providerReference = session.providerReference;
                await order.save();
                return res.status(201).json({
                    status: "success",
                    data: {
                        reference,
                        checkoutUrl: session.checkoutUrl,
                        paymentStatus: order.paymentStatus,
                    },
                });
            }

            const session = await initializeStripe(
                { ...order.toObject(), items },
                `${clientUrl}/checkout/return?provider=stripe&session_id={CHECKOUT_SESSION_ID}`,
                `${clientUrl}/cart?payment=cancelled`,
            );
            order.providerSessionId = session.providerSessionId;
            await order.save();
            return res.status(201).json({
                status: "success",
                data: {
                    reference,
                    checkoutUrl: session.checkoutUrl,
                    paymentStatus: order.paymentStatus,
                },
            });
        } catch (error) {
            order.paymentStatus = "failed";
            await order.save();
            console.error("Payment checkout initialization failed.", error instanceof Error ? error.message : "Unknown provider error.");
            return res.status(502).json({
                status: "fail",
                message: error instanceof Error && error.message !== "fetch failed"
                    ? error.message
                    : "The payment provider could not start checkout. Please try again later.",
            });
        }
    } catch (error) {
        if (error instanceof PricingUnavailableError) {
            return res.status(503).json({ status: "fail", message: error.message });
        }
        if (error instanceof CheckoutInputError) {
            return res.status(400).json({ status: "fail", message: error.message });
        }
        if (Number.isInteger(error?.statusCode) && error.statusCode >= 400 && error.statusCode < 600) {
            return res.status(error.statusCode).json({ status: "fail", message: error.message });
        }
        console.error("Unable to create checkout.", error instanceof Error ? error.message : "Unknown error.");
        return res.status(500).json({ status: "fail", message: "Unable to create your checkout. Please try again." });
    }
}

function isValidAmount(order, amount, currency) {
    return Number(amount) === order.amountMinor && String(currency).toUpperCase() === order.currency;
}

async function markOrderPaid(order) {
    if (order.paymentStatus !== "paid") {
        order.paymentStatus = "paid";
        order.paidAt = new Date();
        await order.save();
    }
    await sendPaidOrderReceipt(order);
    return order;
}

export async function verifyPaystackCheckout(req, res) {
    const reference = typeof req.query.reference === "string" ? req.query.reference : "";
    const order = await Order.findOne({ providerReference: reference, paymentMethod: "paystack" });
    if (!order) return res.status(404).json({ status: "fail", message: "Order not found." });
    if (order.paymentStatus === "paid") {
        await sendPaidOrderReceipt(order);
        return res.json({ status: "success", data: { reference: order.reference, paymentStatus: order.paymentStatus } });
    }
    if (!process.env.PAYSTACK_SECRET_KEY?.trim()) {
        return res.status(503).json({ status: "fail", message: "Paystack verification is not configured." });
    }

    const result = await verifyPaystackReference(reference);
    const transaction = result?.data;
    if (result?.status === true && transaction?.status === "success"
        && isValidAmount(order, transaction.amount, transaction.currency)) {
        await markOrderPaid(order);
    } else if (transaction?.status === "failed") {
        order.paymentStatus = "failed";
        await order.save();
    }
    return res.json({
        status: "success",
        data: { reference: order.reference, paymentStatus: order.paymentStatus },
    });
}

export async function verifyStripeCheckout(req, res) {
    const sessionId = typeof req.query.session_id === "string" ? req.query.session_id : "";
    if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(sessionId)) {
        return res.status(400).json({ status: "fail", message: "Invalid checkout session." });
    }
    const order = await Order.findOne({ providerSessionId: sessionId, paymentMethod: "stripe" });
    if (!order) return res.status(404).json({ status: "fail", message: "Order not found." });
    if (!process.env.STRIPE_SECRET_KEY?.trim()) {
        return res.status(503).json({ status: "fail", message: "Stripe verification is not configured." });
    }

    const session = await verifyStripeSession(sessionId);
    if (session?.client_reference_id === order.reference
        && session?.payment_status === "paid"
        && isValidAmount(order, session.amount_total, session.currency)) {
        await markOrderPaid(order);
    }
    return res.json({
        status: "success",
        data: { reference: order.reference, paymentStatus: order.paymentStatus },
    });
}

export async function getOrderPaymentStatus(req, res) {
    const order = await Order.findOne({ reference: req.params.reference }).select("reference paymentStatus status paymentMethod");
    if (!order) return res.status(404).json({ status: "fail", message: "Order not found." });
    return res.json({
        status: "success",
        data: {
            reference: order.reference,
            paymentStatus: order.paymentStatus,
            orderStatus: order.status,
            paymentMethod: order.paymentMethod,
        },
    });
}

function safeEqualHex(value, expected) {
    if (!/^[a-f0-9]+$/i.test(value) || value.length !== expected.length) return false;
    return timingSafeEqual(Buffer.from(value, "hex"), Buffer.from(expected, "hex"));
}

export async function stripeWebhook(req, res) {
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    const signatureHeader = req.get("stripe-signature") || "";
    const timestamp = signatureHeader.match(/(?:^|,)t=(\d+)/)?.[1];
    const signatures = signatureHeader.split(",")
        .map((part) => part.trim())
        .filter((part) => part.startsWith("v1="))
        .map((part) => part.slice(3));
    if (!secret || !timestamp || signatures.length === 0 || !Buffer.isBuffer(req.body)) {
        return res.status(400).json({ status: "fail", message: "Invalid webhook signature." });
    }
    if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) {
        return res.status(400).json({ status: "fail", message: "Expired webhook signature." });
    }
    const expected = createHmac("sha256", secret).update(`${timestamp}.${req.body}`).digest("hex");
    if (!signatures.some((signature) => safeEqualHex(signature, expected))) {
        return res.status(400).json({ status: "fail", message: "Invalid webhook signature." });
    }

    let event;
    try {
        event = JSON.parse(req.body.toString("utf8"));
    } catch {
        return res.status(400).json({ status: "fail", message: "Invalid webhook payload." });
    }
    if (["checkout.session.completed", "checkout.session.async_payment_succeeded"].includes(event.type)
        && event.data?.object?.payment_status === "paid") {
        const session = event.data.object;
        const order = await Order.findOne({ reference: session.client_reference_id, paymentMethod: "stripe" });
        if (order && order.providerSessionId === session.id
            && isValidAmount(order, session.amount_total, session.currency)) {
            await markOrderPaid(order);
        }
    }
    return res.status(200).json({ received: true });
}

export async function paystackWebhook(req, res) {
    const secret = process.env.PAYSTACK_SECRET_KEY;
    const signature = req.get("x-paystack-signature") || "";
    if (!secret || !Buffer.isBuffer(req.body)) {
        return res.status(400).json({ status: "fail", message: "Invalid webhook signature." });
    }
    const expected = createHmac("sha512", secret).update(req.body).digest("hex");
    if (!safeEqualHex(signature, expected)) {
        return res.status(400).json({ status: "fail", message: "Invalid webhook signature." });
    }
    let event;
    try {
        event = JSON.parse(req.body.toString("utf8"));
    } catch {
        return res.status(400).json({ status: "fail", message: "Invalid webhook payload." });
    }
    if (event.event === "charge.success" && event.data?.reference) {
        const order = await Order.findOne({ providerReference: event.data.reference, paymentMethod: "paystack" });
        if (order && isValidAmount(order, event.data.amount, event.data.currency)) {
            await markOrderPaid(order);
        }
    }
    return res.status(200).json({ received: true });
}
