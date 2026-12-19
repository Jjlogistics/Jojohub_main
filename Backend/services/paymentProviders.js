const REQUEST_TIMEOUT_MS = 12000;

async function providerFetch(url, options) {
    try {
        return await fetch(url, { ...options, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    } catch (error) {
        if (error?.name === "TimeoutError" || error?.name === "AbortError") {
            throw new Error("The payment provider did not respond before the request timed out.");
        }
        throw new Error("Unable to reach the payment provider. Please try again later.");
    }
}

async function readProviderResponse(response) {
    const text = await response.text();
    let payload;
    try {
        payload = text ? JSON.parse(text) : {};
    } catch {
        throw new Error("The payment provider returned an unreadable response.");
    }

    if (!response.ok) {
        throw new Error("The payment provider could not start checkout. Please try again later.");
    }
    return payload;
}

function validateProviderUrl(value, hostname) {
    let url;
    try {
        url = new URL(value);
    } catch {
        throw new Error("The payment provider returned an invalid checkout URL.");
    }
    if (url.protocol !== "https:" || url.hostname !== hostname) {
        throw new Error("The payment provider returned an untrusted checkout URL.");
    }
    return url.toString();
}

export async function initializePaystack(order, callbackUrl) {
    const response = await providerFetch("https://api.paystack.co/transaction/initialize", {
        method: "POST",
        headers: {
            Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
            "Content-Type": "application/json",
            Accept: "application/json",
        },
        body: JSON.stringify({
            email: order.customer.email,
            amount: order.amountMinor,
            currency: order.currency,
            reference: order.reference,
            callback_url: callbackUrl,
            metadata: { orderReference: order.reference },
        }),
    });
    const payload = await readProviderResponse(response);
    if (payload.status !== true || !payload.data?.authorization_url || !payload.data?.reference) {
        throw new Error("Paystack did not return a valid checkout session.");
    }
    return {
        checkoutUrl: validateProviderUrl(payload.data.authorization_url, "checkout.paystack.com"),
        providerReference: String(payload.data.reference),
    };
}

export async function initializeStripe(order, successUrl, cancelUrl) {
    const form = new URLSearchParams({
        mode: "payment",
        customer_email: order.customer.email,
        client_reference_id: order.reference,
        success_url: successUrl,
        cancel_url: cancelUrl,
        "metadata[orderReference]": order.reference,
        "payment_intent_data[metadata][orderReference]": order.reference,
    });

    order.items.forEach((item, index) => {
        form.set(`line_items[${index}][price_data][currency]`, order.currency.toLowerCase());
        form.set(`line_items[${index}][price_data][unit_amount]`, String(item.unitAmountMinor));
        form.set(`line_items[${index}][price_data][product_data][name]`, item.name);
        form.set(`line_items[${index}][quantity]`, String(item.quantity));
    });

    const response = await providerFetch("https://api.stripe.com/v1/checkout/sessions", {
        method: "POST",
        headers: {
            Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
            "Content-Type": "application/x-www-form-urlencoded",
        },
        body: form,
    });
    const payload = await readProviderResponse(response);
    if (!payload.id || !payload.url) {
        throw new Error("Stripe did not return a valid checkout session.");
    }
    return {
        checkoutUrl: validateProviderUrl(payload.url, "checkout.stripe.com"),
        providerSessionId: payload.id,
    };
}

export async function verifyPaystackReference(reference) {
    const response = await providerFetch(
        `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
        {
            headers: {
                Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
                Accept: "application/json",
            },
        },
    );
    return readProviderResponse(response);
}

export async function verifyStripeSession(sessionId) {
    const response = await providerFetch(
        `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
        {
            headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` },
        },
    );
    return readProviderResponse(response);
}
