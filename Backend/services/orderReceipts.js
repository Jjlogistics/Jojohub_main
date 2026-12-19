import { sendReceiptEmail } from "../config/email.js";
import { Order } from "../models/order.js";

const RECEIPT_SEND_LOCK_MS = 30 * 60 * 1000;

export async function sendPaidOrderReceipt(order) {
    if (!order || order.paymentStatus !== "paid") {
        throw new Error("A receipt can only be sent for a paid order.");
    }

    const now = new Date();
    const lockExpiredBefore = new Date(now.getTime() - RECEIPT_SEND_LOCK_MS);
    const claimedOrder = await Order.findOneAndUpdate(
        {
            _id: order._id,
            paymentStatus: "paid",
            $and: [
                { $or: [{ receiptEmailSentAt: { $exists: false } }, { receiptEmailSentAt: null }] },
                {
                    $or: [
                        { receiptEmailSendingAt: { $exists: false } },
                        { receiptEmailSendingAt: { $lt: lockExpiredBefore } },
                    ],
                },
            ],
        },
        { $set: { receiptEmailSendingAt: now } },
        { new: true },
    );
    if (!claimedOrder) return false;

    try {
        await sendReceiptEmail(claimedOrder);
    } catch (error) {
        await Order.updateOne(
            { _id: order._id, receiptEmailSendingAt: now },
            { $unset: { receiptEmailSendingAt: 1 } },
        );
        throw error;
    }

    const result = await Order.updateOne(
        { _id: order._id, receiptEmailSendingAt: now },
        {
            $set: { receiptEmailSentAt: new Date() },
            $unset: { receiptEmailSendingAt: 1 },
        },
    );
    if (result.matchedCount !== 1) {
        throw new Error(`Receipt was sent for order ${order.reference}, but its delivery status could not be recorded.`);
    }
    return true;
}
