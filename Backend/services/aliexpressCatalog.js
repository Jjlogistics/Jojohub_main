import { createHmac } from "node:crypto";
import { loadAliExpressTokens, saveAliExpressTokens } from "../utils/aliexpressTokenStore.js";

const API_METHODS = {
    search: "aliexpress.ds.product.search",
    detail: "aliexpress.ds.product.get",
};
const REFRESH_PATH = "/auth/token/refresh";
const REFRESH_EARLY_MS = 5 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 15000;
const configuredTokens = { current: null, load: null, refresh: null };

export class AliExpressCatalogError extends Error {
    constructor(message, statusCode = 502) {
        super(message);
        this.name = "AliExpressCatalogError";
        this.statusCode = statusCode;
        this.status = "error";
    }
}

export function isAliExpressAppConfigured() {
    return Boolean(
        process.env.ALIEXPRESS_APP_KEY?.trim()
        && process.env.ALIEXPRESS_APP_SECRET?.trim()
        && process.env.ALIEXPRESS_API_BASE_URL?.trim(),
    );
}

function getApiBaseUrl() {
    let url;
    try {
        url = new URL(process.env.ALIEXPRESS_API_BASE_URL);
    } catch {
        throw new AliExpressCatalogError("ALIEXPRESS_API_BASE_URL must be a valid HTTPS URL.", 503);
    }

    if (url.protocol !== "https:") {
        throw new AliExpressCatalogError("ALIEXPRESS_API_BASE_URL must use HTTPS.", 503);
    }

    return url;
}

function toApiUrl(path) {
    const base = getApiBaseUrl();
    base.pathname = path;
    base.search = "";
    base.hash = "";
    return base;
}

export function signAliExpressRequest(params, appSecret, apiPath = "") {
    const canonical = Object.keys(params)
        .filter((key) => key !== "sign")
        .sort()
        .map((key) => `${key}${params[key]}`)
        .join("");

    return createHmac("sha256", appSecret)
        .update(`${apiPath}${canonical}`, "utf8")
        .digest("hex")
        .toUpperCase();
}

function toExpiryTimestamp(value) {
    if (!value) return 0;
    const numeric = Number(value);
    if (Number.isFinite(numeric)) return numeric < 1e12 ? numeric * 1000 : numeric;
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
}

async function getTokens() {
    if (configuredTokens.current) return configuredTokens.current;
    if (!configuredTokens.load) {
        configuredTokens.load = loadAliExpressTokens().then((tokens) => {
            if (!tokens.accessToken || !tokens.refreshToken) {
                throw new AliExpressCatalogError(
                    "AliExpress authorization is incomplete. Add ALIEXPRESS_ACCESS_TOKEN and ALIEXPRESS_REFRESH_TOKEN to Backend/.env.",
                    503,
                );
            }

            configuredTokens.current = tokens;
            return tokens;
        }).catch((error) => {
            configuredTokens.load = null;
            throw error;
        });
    }

    return configuredTokens.load;
}

function getResponsePayload(payload) {
    return payload?.resp_result?.result || payload?.resp_result || payload?.data || payload?.result || payload;
}

async function readJsonResponse(response) {
    const text = await response.text();
    try {
        return text ? JSON.parse(text) : {};
    } catch {
        throw new AliExpressCatalogError("AliExpress returned an unreadable response.");
    }
}

function getApiError(payload, response) {
    const error = payload?.error_response || payload?.error || payload?.result?.error_response;
    if (response.ok && !error) return null;

    const code = String(error?.code || error?.sub_code || response.status);
    const message = String(error?.msg || error?.message || "");
    const tokenError = response.status === 401
        || /token|session|authoriz/i.test(`${code} ${message}`);

    return { code, tokenError };
}

async function postSignedRequest(path, params, apiPath = "") {
    const body = new URLSearchParams(params);
    body.set("sign", signAliExpressRequest(params, process.env.ALIEXPRESS_APP_SECRET, apiPath));

    let response;
    try {
        response = await fetch(toApiUrl(path), {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8", Accept: "application/json" },
            body,
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
    } catch (error) {
        if (error?.name === "TimeoutError" || error?.name === "AbortError") {
            throw new AliExpressCatalogError("AliExpress did not respond before the request timed out.");
        }
        throw new AliExpressCatalogError("Unable to reach the AliExpress API.");
    }

    const payload = await readJsonResponse(response);
    const apiError = getApiError(payload, response);
    return { payload, apiError };
}

async function refreshAliExpressTokens(tokens) {
    if (configuredTokens.refresh) return configuredTokens.refresh;

    configuredTokens.refresh = (async () => {
        const params = {
            app_key: process.env.ALIEXPRESS_APP_KEY,
            refresh_token: tokens.refreshToken,
            sign_method: "sha256",
            timestamp: String(Date.now()),
        };
        const { payload, apiError } = await postSignedRequest(
            "/rest/auth/token/refresh",
            params,
            REFRESH_PATH,
        );
        const refreshed = getResponsePayload(payload?.aliexpress_top_auth_token_refresh_response || payload);

        if (apiError || !refreshed?.access_token || !refreshed?.refresh_token) {
            throw new AliExpressCatalogError(
                "AliExpress authorization could not be refreshed. Reauthorize the supplier account and update its tokens.",
                503,
            );
        }

        const nextTokens = {
            accessToken: String(refreshed.access_token),
            refreshToken: String(refreshed.refresh_token),
            accessTokenExpiresAt: refreshed.expire_time
                || Date.now() + Number(refreshed.expires_in || 0) * 1000,
            refreshTokenExpiresAt: refreshed.refresh_token_valid_time
                || (refreshed.refresh_expires_in
                    ? Date.now() + Number(refreshed.refresh_expires_in) * 1000
                    : tokens.refreshTokenExpiresAt),
        };

        try {
            await saveAliExpressTokens(nextTokens);
        } catch {
            throw new AliExpressCatalogError(
                "AliExpress authorization refreshed, but the new tokens could not be stored securely. Check MongoDB and ALIEXPRESS_ENCRYPTION_KEY.",
                503,
            );
        }

        configuredTokens.current = nextTokens;
        configuredTokens.load = Promise.resolve(nextTokens);
        return nextTokens;
    })().finally(() => {
        configuredTokens.refresh = null;
    });

    return configuredTokens.refresh;
}

async function apiRequest(method, requestParams = {}) {
    if (!isAliExpressAppConfigured()) {
        throw new AliExpressCatalogError("AliExpress app credentials are not configured.", 503);
    }

    let tokens = await getTokens();
    const expiresAt = toExpiryTimestamp(tokens.accessTokenExpiresAt);
    const refreshExpiresAt = toExpiryTimestamp(tokens.refreshTokenExpiresAt);
    if (refreshExpiresAt && refreshExpiresAt <= Date.now()) {
        throw new AliExpressCatalogError(
            "AliExpress refresh authorization has expired. Reauthorize the supplier account and update its tokens.",
            503,
        );
    }
    if (expiresAt && expiresAt <= Date.now() + REFRESH_EARLY_MS) {
        tokens = await refreshAliExpressTokens(tokens);
    }

    const makeRequest = (accessToken) => {
        const params = {
            app_key: process.env.ALIEXPRESS_APP_KEY,
            access_token: accessToken,
            format: "json",
            method,
            sign_method: "sha256",
            timestamp: String(Date.now()),
            v: "2.0",
            ...requestParams,
        };
        return postSignedRequest("/sync", params).then(({ payload, apiError }) => ({ params, payload, apiError }));
    };

    let { payload, apiError } = await makeRequest(tokens.accessToken);
    if (apiError?.tokenError && tokens.refreshToken) {
        tokens = await refreshAliExpressTokens(tokens);
        ({ payload, apiError } = await makeRequest(tokens.accessToken));
    }
    if (apiError) {
        throw new AliExpressCatalogError(
            `AliExpress product request failed (${apiError.code}). Check the API permissions and product search contract for this app.`,
        );
    }

    return payload;
}

function toNumber(value) {
    if (typeof value === "number") return Number.isFinite(value) ? value : 0;
    if (typeof value !== "string") return 0;
    const parsed = Number(value.replace(/,/g, "").replace(/[^\d.-]/g, ""));
    return Number.isFinite(parsed) ? parsed : 0;
}

function toHttpsImage(value) {
    if (typeof value !== "string") return "";
    try {
        const url = new URL(value);
        if (url.protocol === "http:") url.protocol = "https:";
        return url.protocol === "https:" ? url.toString() : "";
    } catch {
        return "";
    }
}

function getProductImage(product) {
    const images = product.product_small_image_urls?.string;
    const extraImage = Array.isArray(images) ? images[0] : typeof images === "string" ? images : "";
    return toHttpsImage(product.product_main_image_url || extraImage);
}

function getProductRating(product) {
    const raw = product.evaluate_rate ?? product.rating ?? "";
    const numeric = toNumber(raw);
    if (!numeric) return 0;
    const rating = typeof raw === "string" && raw.includes("%") ? numeric / 20 : numeric;
    return Math.max(0, Math.min(5, Math.round(rating * 10) / 10));
}

function getStoreCategory(product) {
    const category = String(
        product.second_level_category_name
        || product.first_level_category_name
        || product.category_name
        || "Other finds",
    ).trim();
    const normalized = category.toLowerCase();

    if (/home|living|lamp|furniture|kitchen|decor|houseware/.test(normalized)) return "Home & living";
    if (/bag|travel|luggage|backpack|wallet/.test(normalized)) return "Bags & travel";
    if (/tech|electronic|phone|headphone|computer|audio|accessor/.test(normalized)) return "Tech & accessories";
    if (/wellness|beauty|health|sport|fitness|personal care/.test(normalized)) return "Wellness";
    return category;
}

function getRetailMarkup() {
    const value = process.env.ALIEXPRESS_RETAIL_MARKUP_PERCENT || "45";
    const percent = Number(value);
    if (!Number.isFinite(percent) || percent < 0 || percent > 500) {
        throw new AliExpressCatalogError("ALIEXPRESS_RETAIL_MARKUP_PERCENT must be a number from 0 to 500.", 503);
    }
    return percent / 100;
}

export function normalizeAliExpressProduct(product) {
    const id = String(product.product_id || product.productId || "");
    const name = String(product.product_title || product.subject || product.title || "").trim();
    const sourcePrice = toNumber(
        product.target_sale_price
        || product.app_sale_price
        || product.product_min_price
        || product.original_price
        || product.target_original_price,
    );
    const image = getProductImage(product);
    if (!id || !name || sourcePrice <= 0 || !image) return null;

    const price = Math.round(sourcePrice * (1 + getRetailMarkup()) * 100) / 100;
    const sourceComparePrice = toNumber(product.target_original_price || product.original_price);
    const compareAtPrice = sourceComparePrice > sourcePrice
        ? Math.round(sourceComparePrice * (1 + getRetailMarkup()) * 100) / 100
        : price;
    const category = getStoreCategory(product);
    const description = String(product.product_description || "").replace(/<[^>]*>/g, " ").trim();
    const evaluateCount = toNumber(product.evaluate_count || product.review_count);

    return {
        id: `ali-${id}`,
        slug: id,
        name,
        category,
        description: description || `${name} from an AliExpress supplier.`,
        price,
        compareAtPrice,
        rating: getProductRating(product),
        reviewCount: Math.max(0, Math.floor(evaluateCount)),
        badge: "",
        image,
        colors: [],
        inStock: true,
    };
}

function getSearchResult(payload) {
    const response = payload?.aliexpress_ds_product_search_response;
    return response?.resp_result?.result || response?.result || {};
}

function getDetailResult(payload) {
    const response = payload?.aliexpress_ds_product_get_response;
    return response?.resp_result?.result || response?.result || {};
}

export async function searchAliExpressProducts({ search = "", page = 1, limit = 24, shipToCountry, language } = {}) {
    const requestParams = {
        keywords: search.trim() || "popular",
        page_no: String(page),
        page_size: String(Math.min(50, Math.max(1, limit))),
        sort: "LAST_VOLUME_DESC",
        ship_to_country: (shipToCountry || process.env.ALIEXPRESS_DEFAULT_SHIP_TO_COUNTRY || "NG").toUpperCase(),
        target_currency: "USD",
        target_language: (language || process.env.ALIEXPRESS_DEFAULT_LANGUAGE || "EN").toUpperCase(),
    };
    const payload = await apiRequest(API_METHODS.search, requestParams);
    const result = getSearchResult(payload);
    const rows = result.products?.product || [];
    const products = (Array.isArray(rows) ? rows : [rows])
        .map(normalizeAliExpressProduct)
        .filter(Boolean);

    return {
        products,
        total: Math.max(0, Math.floor(toNumber(result.total_record_count))),
    };
}

export async function getAliExpressProduct(productId, { shipToCountry, language } = {}) {
    const payload = await apiRequest(API_METHODS.detail, {
        product_id: String(productId),
        ship_to_country: (shipToCountry || process.env.ALIEXPRESS_DEFAULT_SHIP_TO_COUNTRY || "NG").toUpperCase(),
        target_currency: "USD",
        target_language: (language || process.env.ALIEXPRESS_DEFAULT_LANGUAGE || "EN").toUpperCase(),
    });
    const detail = getDetailResult(payload);
    const product = normalizeAliExpressProduct(detail.ae_item_base_info_dto || detail);
    if (!product) {
        throw new AliExpressCatalogError("AliExpress did not return a valid product for that item ID.", 404);
    }
    return product;
}
