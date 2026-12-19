const RATE_URL = "https://open.er-api.com/v6/latest/USD";
const REQUEST_TIMEOUT_MS = 8000;
let cachedRate = null;

export class PricingUnavailableError extends Error {
    constructor(message = "NGN pricing is temporarily unavailable. Please try again later.") {
        super(message);
        this.name = "PricingUnavailableError";
        this.statusCode = 503;
    }
}

function getEnvironmentRate() {
    const raw = process.env.USD_TO_NGN_RATE?.trim();
    if (!raw) return null;
    const rate = Number(raw);
    return Number.isFinite(rate) && rate >= 1 && rate <= 1000000 ? rate : null;
}

export async function getUsdToNgnRate() {
    if (cachedRate && cachedRate.expiresAt > Date.now()) {
        return { rate: cachedRate.rate, source: "exchange-rate-api" };
    }

    try {
        const response = await fetch(RATE_URL, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
        if (!response.ok) throw new Error("FX provider returned an unsuccessful status.");
        const payload = await response.json();
        const rate = Number(payload?.rates?.NGN);
        if (payload?.result !== "success" || !Number.isFinite(rate) || rate < 1 || rate > 1000000) {
            throw new Error("FX provider returned an invalid rate.");
        }

        const providerExpiry = Number(payload.time_next_update_unix) * 1000;
        cachedRate = {
            rate,
            expiresAt: Number.isFinite(providerExpiry) && providerExpiry > Date.now()
                ? providerExpiry
                : Date.now() + 60 * 60 * 1000,
        };
        return { rate, source: "exchange-rate-api" };
    } catch (error) {
        const fallbackRate = getEnvironmentRate();
        if (fallbackRate) return { rate: fallbackRate, source: "environment-fallback" };
        throw new PricingUnavailableError();
    }
}

export function getBankTransferDetails() {
    const bankName = process.env.BANK_TRANSFER_BANK_NAME?.trim() || "";
    const accountName = process.env.BANK_TRANSFER_ACCOUNT_NAME?.trim() || "";
    const accountNumber = process.env.BANK_TRANSFER_ACCOUNT_NUMBER?.trim() || "";
    const instructions = process.env.BANK_TRANSFER_INSTRUCTIONS?.trim() || "";
    if (!bankName || !accountName || !accountNumber) return null;

    return { bankName, accountName, accountNumber, instructions };
}

export function getPaymentConfiguration(rateResult) {
    return {
        currency: "NGN",
        fxRate: rateResult?.rate ?? null,
        fxSource: rateResult?.source ?? null,
        checkoutAvailable: Boolean(rateResult),
        methods: {
            paystack: Boolean(process.env.PAYSTACK_SECRET_KEY?.trim()),
            stripe: Boolean(process.env.STRIPE_SECRET_KEY?.trim()),
            bankTransfer: Boolean(getBankTransferDetails()),
        },
    };
}

export function resetExchangeRateCacheForTests() {
    cachedRate = null;
}
