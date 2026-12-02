import { app } from "../configs/firebase.js"
import { getAuth } from "firebase-admin/auth"
import User from "../models/user.model.js"
import jwt from "jsonwebtoken"
import dotenv from "dotenv"
dotenv.config()

export const login = async (req, res) => {
    try {
        const { token:firebaseToken } = req.body

        if(!firebaseToken) {
            return res.status(400).json({
                success: false,
                message: "Firebase token is required."
            });
        }

        const decoded = await getAuth(app).verifyIdToken(firebaseToken) //it is the decoded value , we can use .uid .name to access it.(data of user)

        let user = await User.findOne({
            firebaseUid: decoded.uid
        })

        if (!user) {
            user = await User.create({
                firebaseUid: decoded.uid,
                name: decoded.name,
                email: decoded.email,
                profilePicture: decoded.picture
            })
        }

        const token = await jwt.sign({userId : user._id}, process.env.JWT_SECRET, { expiresIn: "7D" })

        res.cookie("token", token, {
            httpOnly: true,
            secure: false, // Set to true if using HTTPS
            sameSite: "strict",
            maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
        });

        return res.status(200).json(user);
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Login auth error.",
            error: error.message
        });
    }
}

export const logout = async (req, res) => {
    try{
        res.clearCookie("token", {
            httpOnly: true,
            secure: false, // Set to true if using HTTPS
            sameSite: "strict"
        });

        return res.status(200).json({
            success: true,
            message: "Logged out successfully."
        });
    }catch(error){
        return res.status(500).json({
            success: false,
            message: "Logout error.",
            error: error.message
        });
    }
} 

export const me = async (req, res) => {
    try {
        const user = req.user;

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found."
            });
        }

        return res.status(200).json(user);
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Error fetching user data.",
            error: error.message
        });
    }
}