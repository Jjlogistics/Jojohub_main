import { User } from '../models/userSchema.js';
import { verifyAccessToken } from '../utils/jwt.js';

const auth = async (req, res, next) => {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({
            status: 'failed',
            message: 'authorization token not found'
        })
    }

    const token = authHeader.split(' ')[1];

    if(!token){
        return res.status(401).json({
            status: 'failed',
            message: 'authorization token not found'
        })
    }

    let verified;
    try {
        verified = verifyAccessToken(token);
    } catch {
        return res.status(401).json({
            status: 'failed',
            message: 'invalid or expired token'
        })
    }

    const userId = verified.id || verified._id
    if (verified.tokenType !== 'access' || !userId) {
        return res.status(401).json({
            status: 'failed',
            message: 'invalid or expired token'
        })
    }

    const user = await User.findById(userId)
    if (!user) {
        return res.status(401).json({
            status: 'failed',
            message: 'invalid or expired token'
        })
    }
    if (!user.isVerified) {
        return res.status(403).json({
            status: 'failed',
            message: 'Please verify your email before accessing your account.',
        })
    }

    req.user = user;
    next()
}

export default auth;