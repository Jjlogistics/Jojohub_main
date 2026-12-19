import mongoose from "mongoose";
import { User } from "../models/userSchema.js";
import { ManagedProduct } from "../models/managedProduct.js";
import { Order } from "../models/order.js";
import { getAliExpressProduct, isAliExpressAppConfigured } from "../services/aliexpressCatalog.js";
import { sendPaidOrderReceipt } from "../services/orderReceipts.js";

const ORDER_STATUSES = new Set(["pending", "processing", "shipped", "delivered", "cancelled"]);

function publicProduct(product) {
    return {
        id: `managed-${product._id}`,
        recordId: String(product._id),
        source: product.source,
        sourceProductId: product.sourceProductId,
        slug: product.slug,
        name: product.name,
        category: product.category,
        description: product.description,
        priceUsd: product.priceUsd,
        compareAtPriceUsd: product.compareAtPriceUsd,
        rating: product.rating,
        reviewCount: product.reviewCount,
        badge: product.badge,
        image: product.image,
        colors: product.colors,
        inStock: product.inStock,
        isActive: product.isActive,
        createdAt: product.createdAt,
        updatedAt: product.updatedAt,
    };
}

function validateProductInput(body, { creating = false } = {}) {
    if (!body || typeof body !== "object" || Array.isArray(body)) return "Enter valid product details.";
    const required = ["slug", "name", "category", "description", "image"];
    if (creating && required.some((field) => typeof body[field] !== "string" || !body[field].trim())) {
        return "Name, slug, category, description, and image are required.";
    }

    if (body.slug !== undefined
        && (typeof body.slug !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(body.slug.trim().toLowerCase()))) {
        return "Use a lowercase, hyphen-separated product slug.";
    }
    for (const [field, max] of [["name", 160], ["category", 80], ["description", 3000], ["badge", 40]]) {
        if (body[field] !== undefined && (typeof body[field] !== "string" || body[field].trim().length > max)) {
            return `${field} must be a text value of no more than ${max} characters.`;
        }
    }

    if (body.image !== undefined) {
        try {
            if (new URL(body.image).protocol !== "https:") return "Product images must use HTTPS.";
        } catch {
            return "Enter a valid HTTPS product image URL.";
        }
    }

    const numericRanges = [
        ["priceUsd", 0.01, 1000000],
        ["compareAtPriceUsd", 0, 1000000],
        ["rating", 0, 5],
        ["reviewCount", 0, 10000000],
    ];
    for (const [field, min, max] of numericRanges) {
        if (body[field] !== undefined
            && (typeof body[field] !== "number" || !Number.isFinite(body[field]) || body[field] < min || body[field] > max)) {
            return `${field} must be a number from ${min} to ${max}.`;
        }
    }
    if (creating && (typeof body.priceUsd !== "number" || body.priceUsd <= 0)) {
        return "Enter a retail price greater than zero.";
    }
    if (body.colors !== undefined && (!Array.isArray(body.colors)
        || body.colors.length > 20
        || body.colors.some((color) => typeof color !== "string" || !color.trim() || color.length > 40))) {
        return "Product options must be a list of up to 20 short labels.";
    }
    for (const field of ["inStock", "isActive"]) {
        if (body[field] !== undefined && typeof body[field] !== "boolean") {
            return `${field} must be true or false.`;
        }
    }
    return null;
}

function productFields(body) {
    const fields = {};
    for (const field of [
        "slug", "name", "category", "description", "priceUsd", "compareAtPriceUsd",
        "rating", "reviewCount", "badge", "image", "colors", "inStock", "isActive",
    ]) {
        if (body[field] !== undefined) {
            fields[field] = typeof body[field] === "string" ? body[field].trim() : body[field];
        }
    }
    if (fields.slug) fields.slug = fields.slug.toLowerCase();
    return fields;
}

export async function getAdminOverview(_req, res) {
    const [products, activeProducts, orders, users, pendingPayments, paidOrders] = await Promise.all([
        ManagedProduct.countDocuments(),
        ManagedProduct.countDocuments({ isActive: true }),
        Order.countDocuments(),
        User.countDocuments(),
        Order.countDocuments({ paymentStatus: "pending" }),
        Order.find({ paymentStatus: "paid" }).select("amountMinor").lean(),
    ]);
    return res.json({
        status: "success",
        data: {
            products,
            activeProducts,
            orders,
            users,
            pendingPayments,
            paidRevenueMinor: paidOrders.reduce((total, order) => total + order.amountMinor, 0),
        },
    });
}

export async function getAdminProducts(_req, res) {
    const products = await ManagedProduct.find({}).sort({ updatedAt: -1 }).limit(500).lean();
    return res.json({ status: "success", data: products.map(publicProduct) });
}

export async function createAdminProduct(req, res) {
    const validationError = validateProductInput(req.body, { creating: true });
    if (validationError) return res.status(400).json({ status: "fail", message: validationError });

    try {
        const product = await ManagedProduct.create({
            ...productFields(req.body),
            source: "local",
            sourceProductId: "",
        });
        return res.status(201).json({ status: "success", data: publicProduct(product) });
    } catch (error) {
        if (error?.code === 11000) {
            return res.status(409).json({ status: "fail", message: "A product with that slug or supplier ID already exists." });
        }
        throw error;
    }
}

export async function importAliExpressProduct(req, res) {
    const sourceProductId = typeof req.body?.sourceProductId === "string" ? req.body.sourceProductId.trim() : "";
    if (!/^\d{5,24}$/.test(sourceProductId)) {
        return res.status(400).json({ status: "fail", message: "Enter a valid AliExpress product ID." });
    }
    if (!isAliExpressAppConfigured()) {
        return res.status(503).json({ status: "fail", message: "AliExpress is not configured for product imports." });
    }

    const supplierProduct = await getAliExpressProduct(sourceProductId, { shipToCountry: "NG" });
    const existing = await ManagedProduct.findOne({ source: "aliexpress", sourceProductId });
    const slug = existing?.slug || `aliexpress-${sourceProductId}`;
    const values = {
        source: "aliexpress",
        sourceProductId,
        slug,
        name: supplierProduct.name,
        category: supplierProduct.category,
        description: supplierProduct.description,
        priceUsd: supplierProduct.price,
        compareAtPriceUsd: supplierProduct.compareAtPrice,
        rating: supplierProduct.rating,
        reviewCount: supplierProduct.reviewCount,
        badge: supplierProduct.badge,
        image: supplierProduct.image,
        colors: supplierProduct.colors,
        inStock: supplierProduct.inStock,
        isActive: true,
    };

    try {
        const product = await ManagedProduct.findOneAndUpdate(
            { source: "aliexpress", sourceProductId },
            { $setOnInsert: values },
            { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
        );
        return res.status(existing ? 200 : 201).json({ status: "success", data: publicProduct(product) });
    } catch (error) {
        if (error?.code === 11000) {
            return res.status(409).json({ status: "fail", message: "This product could not be imported because its store slug is already in use." });
        }
        throw error;
    }
}

export async function updateAdminProduct(req, res) {
    const validationError = validateProductInput(req.body);
    if (validationError) return res.status(400).json({ status: "fail", message: validationError });
    if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ status: "fail", message: "Invalid product ID." });
    }
    try {
        const product = await ManagedProduct.findByIdAndUpdate(
            req.params.id,
            { $set: productFields(req.body) },
            { new: true, runValidators: true },
        );
        if (!product) return res.status(404).json({ status: "fail", message: "Product not found." });
        return res.json({ status: "success", data: publicProduct(product) });
    } catch (error) {
        if (error?.code === 11000) {
            return res.status(409).json({ status: "fail", message: "A product with that slug already exists." });
        }
        throw error;
    }
}

export async function deleteAdminProduct(req, res) {
    if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ status: "fail", message: "Invalid product ID." });
    }
    const product = await ManagedProduct.findById(req.params.id);
    if (!product) return res.status(404).json({ status: "fail", message: "Product not found." });
    if (product.source === "aliexpress") {
        product.isActive = false;
        await product.save();
        return res.json({ status: "success", message: "Imported listing hidden from the storefront." });
    }
    await product.deleteOne();
    return res.json({ status: "success", message: "Product deleted." });
}

export async function getAdminOrders(_req, res) {
    const orders = await Order.find({}).sort({ createdAt: -1 }).limit(500).lean();
    return res.json({ status: "success", data: orders });
}

export async function updateAdminOrder(req, res) {
    const { status, paymentStatus } = req.body || {};
    if (status === undefined && paymentStatus === undefined) {
        return res.status(400).json({ status: "fail", message: "Choose an order or payment status to update." });
    }
    if (status !== undefined && !ORDER_STATUSES.has(status)) {
        return res.status(400).json({ status: "fail", message: "Choose a valid order status." });
    }
    if (paymentStatus !== undefined && !["pending", "paid", "failed"].includes(paymentStatus)) {
        return res.status(400).json({ status: "fail", message: "Choose a valid payment status." });
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ status: "fail", message: "Invalid order ID." });
    }
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ status: "fail", message: "Order not found." });
    if (paymentStatus !== undefined) {
        if (order.paymentMethod !== "bank_transfer") {
            return res.status(400).json({ status: "fail", message: "Card-provider payments can only be confirmed by provider verification." });
        }
        if (order.paymentStatus === "paid" && paymentStatus !== "paid") {
            return res.status(400).json({ status: "fail", message: "A confirmed bank transfer cannot be reverted here." });
        }
        if (paymentStatus === "paid") order.paidAt = order.paidAt || new Date();
        order.paymentStatus = paymentStatus;
    }
    if (status !== undefined) order.status = status;
    await order.save();
    if (paymentStatus === "paid") await sendPaidOrderReceipt(order);
    return res.json({ status: "success", data: order });
}

export async function getAdminUsers(_req, res) {
    const users = await User.find({}).select("-password -verificationToken").sort({ createdAt: -1 }).limit(500).lean();
    return res.json({ status: "success", data: users });
}

export async function updateAdminUser(req, res) {
    if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ status: "fail", message: "Invalid user ID." });
    }
    const { userName, role, isVerified } = req.body || {};
    if (userName === undefined && role === undefined && isVerified === undefined) {
        return res.status(400).json({ status: "fail", message: "Choose a user field to update." });
    }
    if (userName !== undefined && (typeof userName !== "string" || !userName.trim() || userName.trim().length > 80)) {
        return res.status(400).json({ status: "fail", message: "A name of 1 to 80 characters is required." });
    }
    if (role !== undefined && !["admin", "user"].includes(role)) {
        return res.status(400).json({ status: "fail", message: "Choose a valid user role." });
    }
    if (isVerified !== undefined && typeof isVerified !== "boolean") {
        return res.status(400).json({ status: "fail", message: "Email verification must be true or false." });
    }

    const target = await User.findById(req.params.id);
    if (!target) return res.status(404).json({ status: "fail", message: "User not found." });
    if (target._id.equals(req.user._id) && role === "user") {
        return res.status(400).json({ status: "fail", message: "You cannot remove your own administrator role." });
    }
    if (target.role === "admin" && role === "user") {
        const adminCount = await User.countDocuments({ role: "admin" });
        if (adminCount <= 1) {
            return res.status(400).json({ status: "fail", message: "The last administrator cannot be demoted." });
        }
    }

    if (userName !== undefined) target.userName = userName.trim();
    if (role !== undefined) target.role = role;
    if (isVerified !== undefined) target.isVerified = isVerified;
    await target.save();
    const user = target.toObject();
    delete user.password;
    delete user.verificationToken;
    return res.json({ status: "success", data: user });
}

export async function deleteAdminUser(req, res) {
    if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ status: "fail", message: "Invalid user ID." });
    }
    if (String(req.user._id) === req.params.id) {
        return res.status(400).json({ status: "fail", message: "You cannot delete your own administrator account." });
    }
    const target = await User.findById(req.params.id);
    if (!target) return res.status(404).json({ status: "fail", message: "User not found." });
    if (target.role === "admin" && await User.countDocuments({ role: "admin" }) <= 1) {
        return res.status(400).json({ status: "fail", message: "The last administrator cannot be deleted." });
    }
    await target.deleteOne();
    return res.json({ status: "success", message: "User deleted." });
}
