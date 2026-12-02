// This basically checks if the user is logged in or not by checking the token in the cookies and 
// then verifying it and then checking if the user exists or not. 
// If all is good then it will call next() to go to the next middleware or route handler.
import User from "../models/user.model.js";
import jwt from "jsonwebtoken";

const protect = async (req, res, next) => {
    try {
        const token = req.cookies.token;

        if (!token) {
            return res.status(404).json({
                success: false,
                message: "Not authorized, token missing."
            });
        }

        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        const user = await User.findById(decoded.userId);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "Not authorized, user not found."
            });
        }

        req.user = user;
        next();
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Not authorized, token failed.",
            error: error.message
        });
    }
};

export default protect;