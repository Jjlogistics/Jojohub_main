import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";

process.env.ALIEXPRESS_APP_KEY = "test-app-key";
process.env.ALIEXPRESS_APP_SECRET = "test-app-secret";
process.env.ALIEXPRESS_API_BASE_URL = "https://api-sg.aliexpress.com";
process.env.ALIEXPRESS_ACCESS_TOKEN = "test-access-token";
process.env.ALIEXPRESS_REFRESH_TOKEN = "test-refresh-token";
process.env.ALIEXPRESS_RETAIL_MARKUP_PERCENT = "45";
process.env.ALIEXPRESS_DEFAULT_SHIP_TO_COUNTRY = "US";

const {
    getAliExpressProduct,
    searchAliExpressProducts,
    signAliExpressRequest,
} = await import("../services/aliexpressCatalog.js");

const originalFetch = globalThis.fetch;
const signatureFor = (params) => createHmac("sha256", process.env.ALIEXPRESS_APP_SECRET)
    .update(Object.keys(params).sort().map((key) => `${key}${params[key]}`).join(""))
    .digest("hex")
    .toUpperCase();

test.after(() => {
    globalThis.fetch = originalFetch;
});

test("searches live AliExpress products and applies server-side retail markup", async () => {
    globalThis.fetch = async (url, options) => {
        assert.equal(String(url), "https://api-sg.aliexpress.com/sync");
        assert.equal(options.method, "POST");
        const params = Object.fromEntries(new URLSearchParams(options.body));
        assert.equal(params.method, "aliexpress.ds.product.search");
        assert.equal(params.access_token, "test-access-token");
        assert.equal(params.target_currency, "USD");
        assert.equal(params.sign, signatureFor(Object.fromEntries(
            Object.entries(params).filter(([key]) => key !== "sign"),
        )));

        return new Response(JSON.stringify({
            aliexpress_ds_product_search_response: {
                resp_result: {
                    result: {
                        total_record_count: "1",
                        products: {
                            product: [{
                                product_id: "100500123",
                                product_title: "Ceramic table lamp",
                                target_sale_price: "10.00",
                                target_original_price: "15.00",
                                product_main_image_url: "http://images.example.com/lamp.jpg",
                                second_level_category_name: "Home & living",
                                evaluate_rate: "96%",
                                evaluate_count: "12",
                            }],
                        },
                    },
                },
            },
        }), { status: 200, headers: { "Content-Type": "application/json" } });
    };

    const result = await searchAliExpressProducts({ search: "lamp", page: 1, limit: 24 });
    assert.equal(result.total, 1);
    assert.deepEqual(result.products[0], {
        id: "ali-100500123",
        slug: "100500123",
        name: "Ceramic table lamp",
        category: "Home & living",
        description: "Ceramic table lamp from an AliExpress supplier.",
        price: 14.5,
        compareAtPrice: 21.75,
        rating: 4.8,
        reviewCount: 12,
        badge: "",
        image: "https://images.example.com/lamp.jpg",
        colors: [],
        inStock: true,
    });
});

test("fetches a product detail by AliExpress item ID", async () => {
    globalThis.fetch = async (_url, options) => {
        const params = Object.fromEntries(new URLSearchParams(options.body));
        assert.equal(params.method, "aliexpress.ds.product.get");
        assert.equal(params.product_id, "100500456");

        return new Response(JSON.stringify({
            aliexpress_ds_product_get_response: {
                resp_result: {
                    result: {
                        ae_item_base_info_dto: {
                            product_id: "100500456",
                            subject: "Everyday tote",
                            target_sale_price: "20",
                            product_main_image_url: "https://images.example.com/tote.jpg",
                        },
                    },
                },
            },
        }), { status: 200, headers: { "Content-Type": "application/json" } });
    };

    const product = await getAliExpressProduct("100500456");
    assert.equal(product.name, "Everyday tote");
    assert.equal(product.price, 29);
});

test("does not convert AliExpress API errors into sample catalog results", async () => {
    globalThis.fetch = async () => new Response(JSON.stringify({
        error_response: { code: "InsufficientPermission", msg: "API not enabled" },
    }), { status: 200, headers: { "Content-Type": "application/json" } });

    await assert.rejects(
        searchAliExpressProducts({ search: "lamp" }),
        /AliExpress product request failed \(InsufficientPermission\)/,
    );
});

test("signs parameters in stable alphabetical order", () => {
    const params = { z: "2", app_key: "key", method: "search" };
    assert.equal(signAliExpressRequest(params, "secret"), createHmac("sha256", "secret")
        .update("app_keykeymethodsearchz2")
        .digest("hex")
        .toUpperCase());
});
