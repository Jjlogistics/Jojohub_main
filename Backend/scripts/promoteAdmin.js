import dotenv from "dotenv";
import mongoose from "mongoose";
import { User } from "../models/userSchema.js";

dotenv.config({ path: new URL("../.env", import.meta.url) });

const email = process.argv[2]?.trim().toLowerCase();
if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error("Usage: npm run admin:promote -- existing-user@example.com");
    process.exitCode = 1;
} else {
    const connectionString = process.env.MONGODB_URI || process.env.MONGODB_URl;
    if (!connectionString) {
        console.error("MONGODB_URI must be configured in Backend/.env.");
        process.exitCode = 1;
    } else {
        try {
            await mongoose.connect(connectionString);
            const user = await User.findOneAndUpdate(
                { email },
                { $set: { role: "admin" } },
                { new: true, runValidators: true },
            ).select("_id email role");
            if (!user) {
                console.error("No existing account matches that email. Register and verify it before promotion.");
                process.exitCode = 1;
            } else {
                console.log(`Administrator access granted to ${user.email}.`);
            }
        } catch (error) {
            console.error("Unable to promote administrator account.", error instanceof Error ? error.message : "Unknown error.");
            process.exitCode = 1;
        } finally {
            await mongoose.disconnect();
        }
    }
}
