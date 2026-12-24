import { google } from "googleapis";
import jwt from "jsonwebtoken";
import IntegrationConnection from "../models/integration.model.js";
import {
  googleOAuthClient,
  GOOGLE_SCOPES,
} from "../config/googleOAuth.js";

import { encrypt } from "../configs/encrypt-decrypt.js";

// Connect Google account
// Connect Google account
export const connectGoogle = async (req, res) => {
  try {
    const userId = req.user?._id || req.user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Please login first",
      });
    }

    const state = jwt.sign(
      {
        userId: String(userId),
        purpose: "google-oauth",
      },
      process.env.JWT_SECRET,
      { expiresIn: "10m" }
    );

    const url = googleOAuthClient.generateAuthUrl({
      access_type: "offline",
      prompt: "consent",
      scope: GOOGLE_SCOPES,
      state,
    });

    return res.status(200).json({
      success: true,
      url,
    });
  } catch (error) {
    console.error("Connect Google:", error.message);

    return res.status(500).json({
      success: false,
      message: "Unable to connect Google",
    });
  }
};

// Google OAuth callback
export const googleCallback = async (req, res) => {
  try {
    const { code, state, error } = req.query;

    if (error) {
      return res.status(400).send("Google authorization was cancelled");
    }

    const decoded = jwt.verify(state, process.env.JWT_SECRET);
    if (decoded.purpose !== "google-oauth" || !decoded.userId) {
      return res.status(400).send("Invalid OAuth state");
    }

    // This will provide an object with the access_token and refresh_token.
    // Save these somewhere safe so they can be used at a later time.
    const { tokens } = await googleOAuthClient.getToken(code);
    googleOAuthClient.setCredentials(tokens);

    const oauth2 = google.oauth2({ //user is authenticated we can now do things within acope using oauth2.
      version: "v2",
      auth: googleOAuthClient,
    });

    const { data: profile } = await oauth2.userinfo.get(); //getting user profile information.
    if (!profile.id || !profile.email) {
      return res.status(400).send("Unable to identify Google account");
    }

    const filter = {
      userId: decoded.userId,
      provider: "google",
      providerAccountId: profile.id,
    };

    let connection = await IntegrationConnection.findOne(filter)
      .select("+tokens.refreshToken +tokens.accessToken");

    if (!connection) {
      connection = new IntegrationConnection({
        ...filter,
        services: [],
        tokens: {},
      });
    }

    connection.services = [
      ...new Set([
        ...(connection.services || []),
        "gmail",
        "google_calendar",
      ]),
    ];

    connection.account = {
      ...connection.account?.toObject?.(),
      email: profile.email,
      displayName: profile.name || "",
    };

    connection.scopes = tokens.scope
      ? tokens.scope.split(" ")
      : GOOGLE_SCOPES;

    if (tokens.refresh_token) {
      connection.tokens.refreshToken = encrypt(tokens.refresh_token);
    }

    if (tokens.access_token) {
      connection.tokens.accessToken = encrypt(tokens.access_token);
    }

    if (tokens.expiry_date) {
      connection.tokens.expiresAt = new Date(tokens.expiry_date);
    }

    connection.status = "connected";
    connection.connectedAt = new Date();

    await connection.save();

    return res.redirect(
      `${process.env.FRONTEND_URL}/integration/?google=connected`
    );

  } catch (error) {
    console.error("Google OAuth callback:", error.message);

    return res.status(500).send(
      "Google connection failed. Please try again."
    );
  }
};