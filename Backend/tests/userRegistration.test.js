import assert from "node:assert/strict";
import test from "node:test";

process.env.NODE_ENV = "development";
process.env.JWT_ACCESS_SECRET = "test-access-signing-secret";
process.env.JWT_REFRESH_SECRET = "test-refresh-signing-secret";
process.env.EMAIL_HOST = "smtp.example.test";
process.env.EMAIL_PORT = "587";
process.env.EMAIL_USER = "store@example.test";
process.env.EMAIL_PASS = "test-smtp-password";
process.env.CLIENT_URL = "https://store.example.test";

const { User } = await import("../models/userSchema.js");
const bcrypt = (await import("bcrypt")).default;
const { isEmailConfigured, verificationEmailTransport } = await import("../config/email.js");
const { addUser, loginUser, refreshTokenRoute, verifyEmail } = await import("../controllers/userController.js");
const { accessToken, emailVerificationToken, refreshToken } = await import("../utils/jwt.js");
const auth = (await import("../middlewares/auth.js")).default;
const originalFindOne = User.findOne;
const originalCreate = User.create;
const originalFindByIdAndUpdate = User.findByIdAndUpdate;
const originalFindById = User.findById;
const originalSendMail = verificationEmailTransport.sendMail;
const originalCompare = bcrypt.compare;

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
        sendStatus(code) {
            this.statusCode = code;
            return this;
        },
    };
}

test.after(() => {
    User.findOne = originalFindOne;
    User.create = originalCreate;
    User.findByIdAndUpdate = originalFindByIdAndUpdate;
    User.findById = originalFindById;
    verificationEmailTransport.sendMail = originalSendMail;
    bcrypt.compare = originalCompare;
});

test("rejects weak passwords before reaching account storage", async () => {
    const res = responseRecorder();
    await addUser({
        body: {
            userName: "Customer",
            email: "customer@example.com",
            password: "weak",
            confirmPassword: "weak",
            role: "admin",
        },
    }, res);

    assert.equal(res.statusCode, 400);
    assert.match(res.body.message, /Password must be/);
});

test("does not create accounts when verification email is not configured", async () => {
    const originalHost = process.env.EMAIL_HOST;
    process.env.EMAIL_HOST = "";
    let createCalled = false;
    User.findOne = async () => null;
    User.create = async () => { createCalled = true; };

    const res = responseRecorder();
    await addUser({
        body: {
            userName: "Customer",
            email: "customer@example.com",
            password: "Strongpass1!",
            confirmPassword: "Strongpass1!",
        },
    }, res);

    process.env.EMAIL_HOST = originalHost;
    assert.equal(isEmailConfigured(), true);
    assert.equal(createCalled, false);
    assert.equal(res.statusCode, 503);
});

test("registration always assigns the user role even if a client submits admin", async () => {
    let created;
    let updatedVerification;
    let sentEmail;
    User.findOne = async () => null;
    User.create = async (input) => {
        created = input;
        return {
            ...input,
            _id: "test-user-id",
            isVerified: false,
            save: async function save() { this.isVerified = true; },
        };
    };
    User.findByIdAndUpdate = async (_id, update) => {
        updatedVerification = update.verificationToken;
        return { _id };
    };
    verificationEmailTransport.sendMail = async (message) => { sentEmail = message; };

    const res = responseRecorder();
    await addUser({
        body: {
            userName: "  Customer  ",
            email: " Customer@Example.com ",
            password: "Strongpass1!",
            confirmPassword: "Strongpass1!",
            role: "admin",
        },
    }, res);

    assert.equal(res.statusCode, 201);
    assert.equal(created.userName, "Customer");
    assert.equal(created.email, "customer@example.com");
    assert.equal(created.role, "user");
    assert.equal(created.isVerified, false);
    assert.equal(res.body.data.role, "user");
    assert.equal(res.body.data.requiresVerification, true);
    assert.ok(sentEmail.text.includes(updatedVerification));
    assert.match(sentEmail.html, /Verify your email address/);
});

test("refuses sign-in for an unverified account in development", async () => {
    User.findOne = async () => ({
        isVerified: false,
        password: "hashed-password",
    });
    bcrypt.compare = async () => true;
    const res = responseRecorder();
    await loginUser({ body: { email: "customer@example.com", password: "Strongpass1!" } }, res);

    assert.equal(res.statusCode, 403);
    assert.match(res.body.message, /verify your email/i);
});

test("reports missing token-signing configuration instead of returning a server error", async () => {
    const originalRefreshSecret = process.env.JWT_REFRESH_SECRET;
    delete process.env.JWT_REFRESH_SECRET;
    User.findOne = async () => ({
        _id: "test-user-id",
        isVerified: true,
        password: "hashed-password",
    });
    bcrypt.compare = async () => true;
    const res = responseRecorder();

    try {
        await loginUser({ body: { email: "customer@example.com", password: "Strongpass1!" } }, res);
    } finally {
        process.env.JWT_REFRESH_SECRET = originalRefreshSecret;
    }

    assert.equal(res.statusCode, 503);
    assert.match(res.body.message, /token signing is not configured/i);
});

test("blocks unverified accounts from existing access and refresh tokens", async () => {
    User.findById = async () => ({ isVerified: false });
    const accessResponse = responseRecorder();
    let nextCalled = false;
    await auth({
        headers: { authorization: `Bearer ${accessToken({ id: "test-user-id" })}` },
    }, accessResponse, () => { nextCalled = true; });
    assert.equal(accessResponse.statusCode, 403);
    assert.equal(nextCalled, false);

    const refreshResponse = responseRecorder();
    await refreshTokenRoute({
        cookies: { refreshToken: refreshToken({ id: "test-user-id" }) },
    }, refreshResponse);
    assert.equal(refreshResponse.statusCode, 403);
});

test("only the current email verification token can verify the account", async () => {
    const verificationToken = emailVerificationToken({ id: "test-user-id", email: "customer@example.com" });
    const account = {
        verificationToken,
        isVerified: false,
        save: async function save() {},
    };
    User.findById = async () => account;

    const invalidResponse = responseRecorder();
    await verifyEmail({
        params: {
            token: emailVerificationToken({ id: "test-user-id", email: "different@example.com" }),
        },
    }, invalidResponse);
    assert.equal(invalidResponse.statusCode, 400);
    assert.equal(account.isVerified, false);

    const validResponse = responseRecorder();
    await verifyEmail({ params: { token: verificationToken } }, validResponse);
    assert.equal(validResponse.statusCode, 200);
    assert.equal(account.isVerified, true);
    assert.equal(account.verificationToken, undefined);

    const replayResponse = responseRecorder();
    await verifyEmail({ params: { token: verificationToken } }, replayResponse);
    assert.equal(replayResponse.statusCode, 400);
});
