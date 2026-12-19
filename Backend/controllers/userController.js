import { User } from "../models/userSchema.js";
import { isEmailConfigured, sendVerificationEmail } from "../config/email.js";
import {
    accessToken as generateAccessToken,
    emailVerificationToken as generateEmailVerificationToken,
    refreshToken as generateRefreshToken,
    verifyAccessToken,
    verifyRefreshToken,
} from "../utils/jwt.js";
import bcrypt from 'bcrypt'
import validator from "validator";

const parseUserLimit = (value, fallback) => {
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) ? Math.min(100, Math.max(1, parsed)) : fallback;
};

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const addUser = async (req, res) => {
    try {
        const { userName, email, password, confirmPassword } = req.body;
        const image = req.file?.secure_url || req.file?.path || req.body.image || "";

        if (typeof email !== "string" || typeof password !== "string" || typeof userName !== "string") {
            return res.status(400).json({ status: "fail", message: "Name, email, and password are required." });
        }

        const normalizedEmail = email.trim().toLowerCase();
        const normalizedName = userName.trim();
        if (!normalizedName || normalizedName.length > 80 || normalizedEmail.length > 254 || !validator.isEmail(normalizedEmail)) {
            return res.status(400).json({ status: "fail", message: "Enter a valid name and email address." });
        }

        if (password !== confirmPassword) {
            return res.status(400).json({ status: "fail", message: "Passwords do not match" });
        }
        if (password.length > 128 || !validator.isStrongPassword(password, {
            minLength: 8,
            minLowercase: 1,
            minUppercase: 1,
            minNumbers: 1,
            minSymbols: 1,
        })) {
            return res.status(400).json({
                status: "fail",
                message: "Password must be 8 to 128 characters and include uppercase, lowercase, number, and symbol characters.",
            });
        }

        const findUser = await User.findOne({ email: normalizedEmail })

        if (findUser) {
            return res.status(409).json({ status: "fail", message: "An account with that email already exists." });
        }

        if (!isEmailConfigured()) {
            return res.status(503).json({
                status: "fail",
                message: "Email verification is unavailable. Please try again later.",
            });
        }

        let clientUrl;
        try {
            clientUrl = new URL(process.env.CLIENT_URL || "http://localhost:5173");
            const localHttp = clientUrl.protocol === "http:" && ["localhost", "127.0.0.1"].includes(clientUrl.hostname);
            if (clientUrl.protocol !== "https:" && !localHttp) throw new Error("Unsupported verification URL protocol.");
        } catch {
            return res.status(503).json({
                status: "fail",
                message: "Email verification is unavailable. Please try again later.",
            });
        }

        const user = await User.create({
            image,
            userName: normalizedName,
            email: normalizedEmail,
            role: "user",
            isVerified: false,
            password
        })

        const verificationToken = generateEmailVerificationToken({ id: user._id, email: user.email })
        const verificationLink = new URL(`/verify-email/${verificationToken}`, clientUrl.origin).toString()

        try {
            const updatedUser = await User.findByIdAndUpdate(user._id, { verificationToken })
            if (!updatedUser) throw new Error("Unable to persist the email verification token.");
            await sendVerificationEmail(user, verificationLink)
        } catch (emailError) {
            console.error("Verification email could not be sent.", emailError);
            try {
                await User.findByIdAndDelete(user._id);
            } catch (cleanupError) {
                console.error("Unable to remove the unverified registration.", cleanupError);
            }
            return res.status(503).json({ status: "fail", message: "We could not send your verification email. Please try again later." });
        }

        res.status(201).json({
            status: "success",
            message: "Account created. Check your email and verify your address before signing in.",
            data: {
                id: user._id,
                userName: user.userName,
                email: user.email,
                image: user.image,
                role: user.role,
                requiresVerification: true
            }
        })
    } catch (err) {
        if (err?.code === 11000) {
            return res.status(409).json({ status: "fail", message: "An account with that email already exists." });
        }
        console.error("Unable to register user.", err);
        res.status(500).json({
            status: "failed",
            message: "Unable to register user."
        })
    }
}



// email verification controller
export const verifyEmail = async (req, res) => {
    try {
        // get the request token from req.params
        const { token: verificationToken } = req.params;
        // decode the token(encrypted server token and client token)
        const decoded = verifyAccessToken(verificationToken);
        if (decoded.tokenType !== "email_verification" || !decoded.id) {
            return res.status(400).json({ status: "fail", message: "Invalid or expired token." });
        }

        // make the id of the user to be the decorded id 
        const user = await User.findById(decoded.id);

        if (!user) {
            return res.status(404).json({ message: "User not found." });
        }
        if (user.verificationToken !== verificationToken) {
            return res.status(400).json({ status: "fail", message: "Invalid or expired token." });
        }

        user.isVerified = true;
        user.verificationToken = undefined;
        await user.save();

        return res.status(200).json({
            status: "success",
            message: "Email verified. You can now sign in.",
        });
    } catch (error) {
        return res.status(400).json({ status: "fail", message: "Invalid or expired token." })
    }
};

// login User
export const loginUser = async (req, res) => {
    try {

        // get email and password from the request body
        const { email, password } = req.body;
        if (typeof email !== "string" || typeof password !== "string") {
            return res.status(401).json({ status: "fail", message: "Invalid email or password." });
        }
        //check if email exist in the database 
        const user = await User.findOne({ email: email.trim().toLowerCase() })


        // return an error response if user doies not exist 
        if (!user) {
            return res.status(401).json({ status: "fail", message: "Invalid email or password." })
        }

        // compare the password in the database(hashed password and the password the user inputed)
        const comparePassword = await bcrypt.compare(password, user.password)

        // return an error if the passwords does  not match 
        if (!comparePassword) {
            return res.status(401).json({
                status: "failed",
                message: "Invalid email or password."
            })
        }

        if (!user.isVerified) {
            return res.status(403).json({
                status: "fail",
                message: "Please verify your email before signing in. Check your inbox for the verification link.",
            });
        }

        if (!process.env.JWT_ACCESS_SECRET?.trim() || !process.env.JWT_REFRESH_SECRET?.trim()) {
            return res.status(503).json({
                status: "fail",
                message: "Sign-in is temporarily unavailable because token signing is not configured.",
            });
        }

    
        // generate a login token for authorization 
        // const logToken = token({ id: user._id })

        // generate an access and refresh Token 

        const accessToken = generateAccessToken({id: user._id})
        const refreshToken = generateRefreshToken({id: user._id})

        // store token using the HttpOnly XSS(cross site scripting )
        res.cookie('refreshToken', refreshToken, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "strict",
            maxAge: 7 * 24 * 60 * 60 * 1000  //changing 7days to milliseconds

        });


        // return a success response if user logged in successfully
        res.status(200).json({
            status: "success",
            message: "login successful",
            token: accessToken,
            data: {
                id: user._id,
                userName: user.userName,
                email: user.email,
                image: user.image,
                role: user.role
            }
        })
    } catch (err) {
        console.error("Unable to log in user.", err);
        res.status(500).json({
            status: "failed",
            message: "Unable to log in."
        })
    }
}

// profile controller
export const profile = (req, res) => {
    try {
        res.status(200).json({
            status: "success",
            message: "welcome to the profile page",
            data: {
                id: req.user._id,
                userName: req.user.userName,
                email: req.user.email,
                image: req.user.image,
                role: req.user.role
            }
        })
    } catch (err) {
        res.status(403).json({
            status: "failed",
            message: `Unauthorized error: ${err}`
        })
    }
}

// get all users
export const getAllUsers = async (req, res) => {
    try {
        const user = await User.find({})
        .select("-password -verificationToken")

        res.status(200).json({
            status: "success",
            message: "all users retrieved",
            data: user
        })
    } catch (err) {
        res.status(404).json({
            status: "failed",
            message: `unable to get users ${err}`
        })
    }
}

// updating a user using by email
export const updateUser = async (req, res) => {
    try {
        const { email } = req.params;
        if (typeof email !== "string" || email.toLowerCase() !== req.user.email.toLowerCase()) {
            return res.status(403).json({ status: "failed", message: "You can only update your own profile." });
        }
        const userName = typeof req.body.userName === "string" ? req.body.userName.trim() : "";
        if (!userName || userName.length > 80) {
            return res.status(400).json({ status: "failed", message: "A name of 1 to 80 characters is required." });
        }

        const user = await User.findByIdAndUpdate(
            req.user._id,
            { userName },
            { new: true, runValidators: true }
        ).select("-password -verificationToken")

        if (!user) {
            return res.status(404).json({
                status: "failed",
                message: `User with the email: ${email} not found`
            })
        }

        res.status(200).json({
            status: "success",
            message: `User with the email: ${email} updated successfully`,
            data: user
        })
    } catch (err) {
        console.error("Unable to update user profile.", err);
        res.status(500).json({
            status: "failed",
            message: "Unable to update user profile."
        })
    }
}

export const deleteUser = async (req, res) => {
    try {
        const { email } = req.params;
        if (typeof email !== "string" || email.toLowerCase() !== req.user.email.toLowerCase()) {
            return res.status(403).json({ status: "failed", message: "You can only delete your own account." });
        }

        const user = await User.findByIdAndDelete(req.user._id);
        if (!user) {
            return res.status(404).json({
                status: "failed",
                message: `user with the email: ${email} not found`
            })
        }

        res.status(200).json({
            status: "success",
            message: `user with the ${email} deleted`
        })
    } catch (err) {
        console.error("Unable to delete user account.", err);
        res.status(500).json({
            status: "failed",
            message: "Unable to delete user account."
        })
    }
}

export const refreshTokenRoute = async (req,res)=>{
    const token = req.cookies.refreshToken

    if(!token) return res.sendStatus(401);

    let payload;
    try {
        payload = verifyRefreshToken(token);
    } catch {
        return res.sendStatus(403);
    }

    if (payload.tokenType !== "refresh" || !payload.id) return res.sendStatus(403);

    const user = await User.findById(payload.id);
    if (!user) return res.sendStatus(403);
    if (!user.isVerified) return res.sendStatus(403);

    const accessToken = generateAccessToken({ id: user._id });
    return res.json({ accessToken });
}

// request query
// get limited users
export const getLimitedUser = async (req, res) => {
    try {

        // getting request query from the url
        const limit = parseUserLimit(req.query.limit, 10);
        const user = await User.find({})
        .select("-password -verificationToken")
        .limit(limit)



        res.status(200).json({
            status: "success",
            message: "all users retrieved",
            data: user
        })
    } catch (err) {
        res.status(500).json({
            status: "failed",
            message: `unable to get users ${err}`
        })
    }
}


export const getFilteredUsers = async (req, res) => {
    try {

        // getting request query from the url
        const username = typeof req.query.username === "string" ? req.query.username.trim() : "";
        const limit = parseUserLimit(req.query.limit, 2);
        if (!username || username.length > 80) {
            return res.status(400).json({ status: "failed", message: "A search term of 1 to 80 characters is required." });
        }
        
    //    const user = await User.find({$e: {price: price}})
            
        const user = await User.find({userName: {$regex: escapeRegex(username), $options: 'i'}})
        .select("-password -verificationToken")
        .limit(limit)
        
        if(!user) return res.sendStatus(404)

        res.status(200).json({
            status: "success",
            message: "all users retrieved",
            data: user
        })
    } catch (err) {
        res.status(500).json({
            status: "failed",
            message: `unable to get users ${err}`
        })
    }
}

    // sorting
export const sortUsers = async (req, res) => {
    try {
        const { sort } = req.query;
        const limit = parseUserLimit(req.query.limit, 10);

        let query = User.find({})
        .select("-password -verificationToken")
        .limit(limit);

        if (sort === "userName") {
            query = query.sort({ userName: 1 }); // Ascending: A → Z
        }

        if (sort === "-userName") {
            query = query.sort({ userName: -1 }); // Descending: Z → A
        }

        const users = await query;

        res.status(200).json({
            status: "success",
            message: `${limit} users retrieved successfully`,
            data: users
        });

    } catch (err) {
        res.status(500).json({
            status: "failed",
            message: `Unable to get users: ${err.message}`
        });
    }
};
    // pagination

    export const getPage = async (req,res) =>{
        // page = 2
        // limit = 10
        // skip = (page - 1) * limit
        // skip =(2-1) * 10

        try{
            const requestedPage = Number(req.query.page);
            const page = Number.isSafeInteger(requestedPage) ? Math.min(1_000_000, Math.max(1, requestedPage)) : 1;
            const limit = parseUserLimit(req.query.limit, 2);
            const skip = (page - 1) * limit;

            const users = await User.find({})
            .select("-password -verificationToken")
            .limit(limit)
            .skip(skip)

            if(!users) return res.sendStatus(404)

             res.status(200).json({
            status: "success",
            message: `${limit} users retrieved successfully`,
            data: users
        });


        }catch(err){
            res.status(500).json({
            status: "failed",
            message: `Unable to get users: ${err.message}`
        });
        }
        
    }
