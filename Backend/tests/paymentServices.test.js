import assert from "node:assert/strict";
import test from "node:test";

process.env.USD_TO_NGN_RATE = "";
process.env.PAYSTACK_SECRET_KEY = "test-paystack-secret";
process.env.STRIPE_SECRET_KEY = "test-stripe-secret";

const {
    getUsdToNgnRate,
    PricingUnavailableError,
    resetExchangeRateCacheForTests,
} = await import("../services/exchangeRates.js");
const {
    initializePaystack,
    initializeStripe,
} = await import("../services/paymentProviders.js");

const originalFetch = globalThis.fetch;
const originalRate = process.env.USD_TO_NGN_RATE;

test.after(() => {
    globalThis.fetch = originalFetch;
    process.env.USD_TO_NGN_RATE = originalRate;
});

test("uses and briefly caches a valid live USD-to-NGN rate", async () => {
    resetExchangeRateCacheForTests();
    let requests = 0;
    globalThis.fetch = async (url) => {
        requests += 1;
        assert.equal(String(url), "https://open.er-api.com/v6/latest/USD");
        return new Response(JSON.stringify({
            result: "success",
            rates: { NGN: 1512.5 },
            time_next_update_unix: Math.floor(Date.now() / 1000) + 3600,
        }), { status: 200 });
    };

    assert.deepEqual(await getUsdToNgnRate(), { rate: 1512.5, source: "exchange-rate-api" });
    assert.deepEqual(await getUsdToNgnRate(), { rate: 1512.5, source: "exchange-rate-api" });
    assert.equal(requests, 1);
});

test("uses the configured environment rate when live FX lookup fails", async () => {
    resetExchangeRateCacheForTests();
    process.env.USD_TO_NGN_RATE = "1500";
    globalThis.fetch = async () => { throw new Error("offline"); };
    assert.deepEqual(await getUsdToNgnRate(), { rate: 1500, source: "environment-fallback" });
});

test("does not invent a currency rate when both sources are unavailable", async () => {
    resetExchangeRateCacheForTests();
    process.env.USD_TO_NGN_RATE = "";
    globalThis.fetch = async () => { throw new Error("offline"); };
    await assert.rejects(getUsdToNgnRate(), PricingUnavailableError);
});

test("only returns the provider-hosted Paystack checkout URL", async () => {
    globalThis.fetch = async (_url, options) => {
        const body = JSON.parse(options.body);
        assert.equal(body.amount, 123450);
        assert.equal(body.currency, "NGN");
        return new Response(JSON.stringify({
            status: true,
            data: { authorization_url: "https://checkout.paystack.com/session", reference: "ref-1" },
        }), { status: 200 });
    };

    const result = await initializePaystack({
        customer: { email: "customer@example.com" },
        amountMinor: 123450,
        currency: "NGN",
        reference: "ref-1",
    }, "https://store.example/checkout/return");
    assert.equal(result.checkoutUrl, "https://checkout.paystack.com/session");
    assert.equal(result.providerReference, "ref-1");

    globalThis.fetch = async () => new Response(JSON.stringify({
        status: true,
        data: { authorization_url: "https://untrusted.example/checkout", reference: "ref-2" },
    }), { status: 200 });
    await assert.rejects(initializePaystack({
        customer: { email: "customer@example.com" },
        amountMinor: 100,
        currency: "NGN",
        reference: "ref-2",
    }, "https://store.example/checkout/return"), /untrusted checkout URL/);
});

test("creates Stripe Checkout with server-calculated NGN line items", async () => {
    globalThis.fetch = async (_url, options) => {
        const body = new URLSearchParams(options.body);
        assert.equal(body.get("line_items[0][price_data][currency]"), "ngn");
        assert.equal(body.get("line_items[0][price_data][unit_amount]"), "50000");
        assert.equal(body.get("line_items[0][quantity]"), "2");
        return new Response(JSON.stringify({
            id: "cs_test_checkout123",
            url: "https://checkout.stripe.com/c/pay/session",
        }), { status: 200 });
    };

    const result = await initializeStripe({
        customer: { email: "customer@example.com" },
        reference: "MM-order-ref",
        currency: "NGN",
        items: [{ name: "Everyday tote", quantity: 2, unitAmountMinor: 50000 }],
    }, "https://store.example/checkout/return", "https://store.example/cart");
    assert.equal(result.providerSessionId, "cs_test_checkout123");
    assert.equal(result.checkoutUrl, "https://checkout.stripe.com/c/pay/session");
});
