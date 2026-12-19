import mongoose from "mongoose"

const connect = async () => {
    const connectionString = process.env.MONGODB_URI || process.env.MONGODB_URl;
    if (!connectionString) {
        console.warn("MONGODB_URI is not configured; database-backed account routes are unavailable.");
        return;
    }

    try {
        const connection = await mongoose.connect(connectionString);
        console.log(`MongoDB connected successfully: ${connection.connection.host}`);
    } catch (error) {
        console.error("Unable to connect to MongoDB.", error instanceof Error ? error.name : "Unknown error.");
    }
}

export default connect;