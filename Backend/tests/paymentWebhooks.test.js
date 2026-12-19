import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";

process.env.STRIPE_WEBHOOK_SECRET = "test-stripe-webhook-secret";
process.env.PAYSTACK_SECRET_KEY = "test-paystack-secret";
process.env.EMAIL_HOST = "smtp.example.test";
process.env.EMAIL_PORT = "587";
process.env.EMAIL_USER = "store@example.test";
process.env.EMAIL_PASS = "test-password";

const { paystackWebhook, stripeWebhook } = await import("../controllers/paymentController.js");
const { Order } = await import("../models/order.js");
const { verificationEmailTransport } = await import("../config/email.js");

function responseRecorder() {
    return {
        statusCode: 200,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        },
    };
}

test("Stripe webhook accepts any valid rotated v1 signature and acknowledges events", async () => {
    const body = Buffer.from(JSON.stringify({ type: "customer.created" }));
    const timestamp = String(Math.floor(Date.now() / 1000));
    const valid = createHmac("sha256", process.env.STRIPE_WEBHOOK_SECRET)
        .update(`${timestamp}.${body}`)
        .digest("hex");
    const res = responseRecorder();
    await stripeWebhook({
        body,
        get: () => `t=${timestamp},v1=${"0".repeat(64)},v1=${valid}`,
    }, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { received: true });
});

test("Stripe webhook rejects an invalid signature", async () => {
    const body = Buffer.from(JSON.stringify({ type: "customer.created" }));
    const timestamp = String(Math.floor(Date.now() / 1000));
    const res = responseRecorder();
    await stripeWebhook({ body, get: () => `t=${timestamp},v1=${"0".repeat(64)}` }, res);
    assert.equal(res.statusCode, 400);
});

test("Paystack webhook verifies its signature before acknowledging events", async () => {
    const body = Buffer.from(JSON.stringify({ event: "customeridentification.failed" }));
    const signature = createHmac("sha512", process.env.PAYSTACK_SECRET_KEY).update(body).digest("hex");
    const res = responseRecorder();
    await paystackWebhook({
        body,
        get: (name) => name === "x-paystack-signature" ? signature : "",
    }, res);
    assert.equal(res.statusCode, 200);

    const invalid = responseRecorder();
    await paystackWebhook({ body, get: () => "0".repeat(128) }, invalid);
    assert.equal(invalid.statusCode, 400);
});

test("Paystack sends one branded receipt after confirming a paid order", async () => {
    const body = Buffer.from(JSON.stringify({
        event: "charge.success",
        data: { reference: "provider-ref-1", amount: 125000, currency: "NGN" },
    }));
    const signature = createHmac("sha512", process.env.PAYSTACK_SECRET_KEY).update(body).digest("hex");
    const order = {
        _id: "receipt-order-id",
        reference: "MM-receipt-1",
        providerReference: "provider-ref-1",
        paymentMethod: "paystack",
        paymentStatus: "pending",
        currency: "NGN",
        amountMinor: 125000,
        customer: {
            name: "Ada Customer",
            email: "ada@example.test",
            phone: "+2348000000000",
            address: "12 Example Road",
            city: "Lagos",
            postalCode: "100001",
            country: "Nigeria",
        },
        items: [{ name: "Travel bag", color: "", quantity: 1, lineTotalMinor: 125000 }],
        async save() {},
    };
    const originalFindOne = Order.findOne;
    const originalFindOneAndUpdate = Order.findOneAndUpdate;
    const originalUpdateOne = Order.updateOne;
    const originalSendMail = verificationEmailTransport.sendMail;
    let receiptSentAt;
    let receiptSendingAt;
    const messages = [];

    Order.findOne = async () => order;
    Order.findOneAndUpdate = async (_filter, update) => {
        if (receiptSentAt || receiptSendingAt) return null;
        receiptSendingAt = update.$set.receiptEmailSendingAt;
        return { ...order, paidAt: order.paidAt, receiptEmailSendingAt: receiptSendingAt };
    };
    Order.updateOne = async (_filter, update) => {
        if (update.$unset?.receiptEmailSendingAt) receiptSendingAt = null;
        if (update.$set?.receiptEmailSentAt) {
            receiptSentAt = update.$set.receiptEmailSentAt;
            receiptSendingAt = null;
        }
        return { matchedCount: 1 };
    };
    verificationEmailTransport.sendMail = async (message) => { messages.push(message); };

    try {
        const res = responseRecorder();
        await paystackWebhook({ body, get: () => signature }, res);
        assert.equal(res.statusCode, 200);
        assert.equal(order.paymentStatus, "paid");
        assert.equal(messages.length, 1);
        assert.equal(messages[0].to, "ada@example.test");
        assert.match(messages[0].subject, /Jojo Global Mart/);

        const duplicate = responseRecorder();
        await paystackWebhook({ body, get: () => signature }, duplicate);
        assert.equal(duplicate.statusCode, 200);
        assert.equal(messages.length, 1);
    } finally {
        Order.findOne = originalFindOne;
        Order.findOneAndUpdate = originalFindOneAndUpdate;
        Order.updateOne = originalUpdateOne;
        verificationEmailTransport.sendMail = originalSendMail;
    }
});
