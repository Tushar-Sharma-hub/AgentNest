import { getAuth } from "firebase-admin/auth";
import jwt from "jsonwebtoken";
import User from "../models/user.model.js";
import { app } from "../configs/firebase.js";


const cookieOptions = {
  httpOnly: true,
  secure: false,
  sameSite: "strict",
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

export const login = async (req, res) => {
  try {
    const { token: firebaseToken } = req.body;

    if (!firebaseToken) {
      return res.status(401).json({
        success: false,
        message: "Firebase ID token is required.",
      });
    }

    const decoded = await getAuth(app).verifyIdToken(firebaseToken);

    if (!decoded.uid || !decoded.email) {
      return res.status(401).json({
        success: false,
        message: "Invalid Firebase user information.",
      });
    }

    const user = await User.findOneAndUpdate(
      { firebaseUid: decoded.uid },
      {
        $set: { // Update user information if it exists
          name: decoded.name || "User",
          email: decoded.email.toLowerCase(),
          profilePicture: decoded.picture || "",
        },
        $setOnInsert: { // Set firebaseUid only when creating a new user
          firebaseUid: decoded.uid,
        },
      },
      {
        returnDocument: "after",
        upsert: true, // Create a new user if it doesn't exist
        runValidators: true,
      }
    );

  

    if (!process.env.JWT_SECRET) {
      throw new Error("JWT_SECRET is missing.");
    }

    const jwtToken = jwt.sign( //this will create a jwt token with the user id and sign it with the secret key
      { userId: user._id.toString() },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    res.cookie("token", jwtToken, cookieOptions); // Set the JWT token in a cookie

    return res.status(200).json({
      success: true,
      message: "Login successful.",
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        profilePicture: user.profilePicture,
      },
    });
  } catch (error) {
    console.error("Login error:", error.message);

   
    return res.status(500).json({
      success: false,
      message: "Login failed.",
    });
  }
};

export const logout = async (req, res) => {
  res.clearCookie("token", {
    httpOnly: true,
    secure: true,
    sameSite: "none",
    path: "/",
  });

  return res.status(200).json({
    success: true,
    message: "Logout successful.",
  });
};

export const me = async (req, res) => { //if the user is authenticated, this will return the user information
  try {
    return res.status(200).json({
      success: true,
      user: {
        id: req.user._id,
        firebaseUid: req.user.firebaseUid,
        name: req.user.name,
        email: req.user.email,
        profilePicture: req.user.profilePicture,
        credits:req.user.credits
      },
    });
  } catch (error) {
    console.error("Me controller error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch user.",
    });
  }
};