import assert from "node:assert/strict";
import test from "node:test";

process.env.EMAIL_HOST = "smtp.example.test";
process.env.EMAIL_PORT = "587";
process.env.EMAIL_USER = "store@example.test";
process.env.EMAIL_PASS = "test-password";

const { sendPaidOrderReceipt } = await import("../services/orderReceipts.js");
const { Order } = await import("../models/order.js");
const { verificationEmailTransport } = await import("../config/email.js");

const originalFindOneAndUpdate = Order.findOneAndUpdate;
const originalUpdateOne = Order.updateOne;
const originalSendMail = verificationEmailTransport.sendMail;

test.after(() => {
    Order.findOneAndUpdate = originalFindOneAndUpdate;
    Order.updateOne = originalUpdateOne;
    verificationEmailTransport.sendMail = originalSendMail;
});

test("sends a branded receipt once and retries after a delivery failure", async () => {
    const order = {
        _id: "order-id",
        reference: "JM-123",
        paymentStatus: "paid",
        paidAt: new Date("2026-12-18T10:00:00.000Z"),
        currency: "NGN",
        amountMinor: 125000,
        paymentMethod: "paystack",
        customer: {
            name: "Ada & Co",
            email: "ada@example.test",
            phone: "+2348000000000",
            address: "12 Example Road",
            city: "Lagos",
            postalCode: "100001",
            country: "Nigeria",
        },
        items: [{ name: "Travel <bag>", color: "Ocean", quantity: 1, lineTotalMinor: 125000 }],
    };
    let lock = null;
    let receiptSent = false;
    let failFirstAttempt = true;
    const messages = [];

    Order.findOneAndUpdate = async (filter, update) => {
        assert.equal(filter.paymentStatus, "paid");
        if (receiptSent || lock) return null;
        lock = update.$set.receiptEmailSendingAt;
        return { ...order, receiptEmailSendingAt: lock };
    };
    Order.updateOne = async (_filter, update) => {
        if (update.$unset?.receiptEmailSendingAt) lock = null;
        if (update.$set?.receiptEmailSentAt) {
            receiptSent = true;
            lock = null;
        }
        return { matchedCount: 1 };
    };
    verificationEmailTransport.sendMail = async (message) => {
        messages.push(message);
        if (failFirstAttempt) {
            failFirstAttempt = false;
            throw new Error("Temporary mail delivery failure.");
        }
    };

    await assert.rejects(sendPaidOrderReceipt(order), /Temporary mail delivery failure/);
    assert.equal(lock, null);

    assert.equal(await sendPaidOrderReceipt(order), true);
    assert.equal(await sendPaidOrderReceipt(order), false);
    assert.equal(messages.length, 2);
    assert.equal(messages[1].to, "ada@example.test");
    assert.match(messages[1].subject, /Jojo Global Mart/);
    assert.match(messages[1].html, /site-image2\.png/);
    assert.match(messages[1].html, /Jojo Global Mart/);
    assert.match(messages[1].html, /Ada &amp; Co/);
    assert.match(messages[1].html, /Travel &lt;bag&gt;/);
    assert.match(messages[1].text, /Total paid: ₦1,250\.00/);
});
