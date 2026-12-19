import mongoose from "mongoose";
import { products } from "../data/products.js";
import {
    getAliExpressProduct,
    isAliExpressAppConfigured,
    searchAliExpressProducts,
} from "../services/aliexpressCatalog.js";
import { ManagedProduct } from "../models/managedProduct.js";

const toManagedPublicProduct = (product) => ({
    id: `managed-${product._id}`,
    slug: product.slug,
    name: product.name,
    category: product.category,
    description: product.description,
    price: product.priceUsd,
    compareAtPrice: product.compareAtPriceUsd,
    rating: product.rating,
    reviewCount: product.reviewCount,
    badge: product.badge,
    image: product.image,
    colors: product.colors,
    inStock: product.inStock,
    provider: product.source === "aliexpress" ? "aliexpress" : "managed",
});

const matchesQuery = (product, search, category) => {
    const matchesSearch = !search
        || `${product.name} ${product.category} ${product.description}`.toLowerCase().includes(search);
    return matchesSearch && (!category || product.category === category);
};

const getPageOptions = (req) => {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(48, Math.max(1, Number.parseInt(req.query.limit, 10) || 24));
    return { page, limit };
};

const toPublicProduct = (product) => {
    const markupMultiplier = 1 + product.markupPercent / 100;
    const price = Math.round(product.sourcePrice * markupMultiplier * 100) / 100;

    return {
        id: product.id,
        slug: product.slug,
        name: product.name,
        category: product.category,
        description: product.description,
        price,
        compareAtPrice: product.compareAtPrice,
        rating: product.rating,
        reviewCount: product.reviewCount,
        badge: product.badge,
        image: product.image,
        colors: product.colors,
        inStock: product.inStock,
    };
};

export const getProducts = async (req, res) => {
    const search = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";
    const category = typeof req.query.category === "string" ? req.query.category.trim() : "";
    const sort = typeof req.query.sort === "string" ? req.query.sort : "featured";
    const { page, limit } = getPageOptions(req);
    const managedRecords = mongoose.connection.readyState === 1
        ? await ManagedProduct.find({}).lean()
        : [];
    const managedBySlug = new Map(managedRecords.map((product) => [product.slug, product]));
    const managedProducts = managedRecords
        .filter((product) => product.isActive)
        .map(toManagedPublicProduct);

    if (isAliExpressAppConfigured()) {
        let result;
        try {
            result = await searchAliExpressProducts({ search, page, limit });
        } catch (error) {
            if (error?.statusCode !== 503 || managedProducts.length === 0) throw error;
            const data = managedProducts
                .filter((product) => matchesQuery(product, search, category))
                .slice((page - 1) * limit, page * limit);
            return res.status(200).json({
                status: "success",
                data,
                meta: {
                    provider: "managed",
                    page,
                    limit,
                    total: managedProducts.filter((product) => matchesQuery(product, search, category)).length,
                    pages: Math.ceil(managedProducts.filter((product) => matchesQuery(product, search, category)).length / limit),
                    categories: [...new Set([
                        ...products.map((product) => product.category),
                        ...managedProducts.map((product) => product.category),
                    ])].sort(),
                },
            });
        }
        const bySupplierId = new Map(managedRecords
            .filter((product) => product.source === "aliexpress")
            .map((product) => [product.sourceProductId, product]));
        let liveProducts = result.products.flatMap((product) => {
            const overlay = bySupplierId.get(product.slug);
            if (overlay && !overlay.isActive) return [];
            return [overlay ? toManagedPublicProduct(overlay) : product];
        }).filter((product) => matchesQuery(product, search, category));

        const liveSlugs = new Set(liveProducts.map((product) => product.slug));
        const managedOnly = managedProducts.filter((product) =>
            matchesQuery(product, search, category) && !liveSlugs.has(product.slug)
            && !(product.provider === "aliexpress"
                && bySupplierId.has(product.slug)
                && !bySupplierId.get(product.slug).isActive));
        let combined = [...liveProducts, ...managedOnly];

        if (sort === "price-asc") combined = combined.sort((a, b) => a.price - b.price);
        if (sort === "price-desc") combined = combined.sort((a, b) => b.price - a.price);
        if (sort === "rating") combined = combined.sort((a, b) => b.rating - a.rating);

        return res.status(200).json({
            status: "success",
            data: combined.slice(0, limit),
            meta: {
                provider: managedOnly.length ? "mixed" : "aliexpress",
                page,
                limit,
                total: result.total + managedOnly.length,
                pages: Math.ceil((result.total + managedOnly.length) / limit),
                categories: [...new Set([
                    ...result.products.map((product) => product.category),
                    ...managedProducts.map((product) => product.category),
                ])].sort(),
            },
        });
    }

    let result = products.filter((product) => {
        const matchesSearch = !search ||
            `${product.name} ${product.category} ${product.description}`.toLowerCase().includes(search);
        const matchesCategory = !category || product.category === category;
        return matchesSearch && matchesCategory;
    });
    result = result.flatMap((product) => {
        const override = managedBySlug.get(product.slug);
        if (override && !override.isActive) return [];
        return [override ? toManagedPublicProduct(override) : toPublicProduct(product)];
    });
    const sampleSlugs = new Set(products.map((product) => product.slug));
    const customProducts = managedProducts.filter((product) =>
        !sampleSlugs.has(product.slug) && matchesQuery(product, search, category));
    result = [...result, ...customProducts];

    if (sort === "price-asc") result = [...result].sort((a, b) => a.price - b.price);
    if (sort === "price-desc") result = [...result].sort((a, b) => b.price - a.price);
    if (sort === "rating") result = [...result].sort((a, b) => b.rating - a.rating);

    const total = result.length;
    const start = (page - 1) * limit;
    const data = result.slice(start, start + limit);

    res.status(200).json({
        status: "success",
        data,
        meta: {
            provider: "sample",
            page,
            limit,
            total,
            pages: Math.ceil(total / limit),
            categories: [...new Set([
                ...products.map((product) => product.category),
                ...managedProducts.map((product) => product.category),
            ])].sort(),
        },
    });
};

export const getProductBySlug = async (req, res) => {
    const managedProduct = mongoose.connection.readyState === 1
        ? await ManagedProduct.findOne({ slug: req.params.slug }).lean()
        : null;
    if (managedProduct) {
        if (!managedProduct.isActive) {
            return res.status(404).json({ status: "fail", message: "Product not found." });
        }
        return res.status(200).json({
            status: "success",
            data: toManagedPublicProduct(managedProduct),
            meta: { provider: managedProduct.source === "aliexpress" ? "aliexpress" : "managed" },
        });
    }

    if (isAliExpressAppConfigured()) {
        const productId = req.params.slug.startsWith("ali-") ? req.params.slug.slice(4) : req.params.slug;
        const product = await getAliExpressProduct(productId);
        const overlay = mongoose.connection.readyState === 1
            ? await ManagedProduct.findOne({ source: "aliexpress", sourceProductId: product.slug }).lean()
            : null;
        if (overlay && !overlay.isActive) {
            return res.status(404).json({ status: "fail", message: "Product not found." });
        }
        return res.status(200).json({
            status: "success",
            data: overlay ? toManagedPublicProduct(overlay) : product,
            meta: { provider: "aliexpress" },
        });
    }

    const product = products.find((item) => item.slug === req.params.slug);

    if (!product) {
        return res.status(404).json({ status: "fail", message: "Product not found." });
    }

    return res.status(200).json({
        status: "success",
        data: toPublicProduct(product),
        meta: { provider: "sample" },
    });
};
