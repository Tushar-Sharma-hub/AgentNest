import { google } from "googleapis";
import jwt from "jsonwebtoken";
import axios from "axios";
import IntegrationConnection from "../models/integration.model.js";
import {
  googleOAuthClient,
  GOOGLE_SCOPES,
} from "../configs/googleOAuth.js";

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
      `${process.env.FRONTEND_URL}/integrations?google=connected`
    );

  } catch (error) {
    console.error("Google OAuth callback:", error.message);

    return res.status(500).send(
      "Google connection failed. Please try again."
    );
  }
};

const INSTAGRAM_APP_ID = process.env.INSTAGRAM_APP_ID;
const INSTAGRAM_APP_SECRET = process.env.INSTAGRAM_APP_SECRET;
const INSTAGRAM_CONFIG_ID = process.env.INSTAGRAM_CONFIG_ID;
const INSTAGRAM_REDIRECT_URI = process.env.INSTAGRAM_REDIRECT_URI;
const INSTAGRAM_GRAPH_VERSION = process.env.INSTAGRAM_GRAPH_VERSION || "v23.0";

const INSTAGRAM_SCOPES = [
  "instagram_basic",
  "instagram_content_publish",
  "instagram_manage_comments",
  "instagram_manage_messages",
];

// Start Instagram OAuth
export const connectInstagram = async (req, res) => {
  try {
    const userId = req.user?._id || req.user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Please login first",
      });
    }

    if (
      !INSTAGRAM_APP_ID ||
      !INSTAGRAM_CONFIG_ID ||
      !INSTAGRAM_REDIRECT_URI ||
      !process.env.JWT_SECRET
    ) {
      return res.status(500).json({
        success: false,
        message: "Instagram OAuth environment variables are missing",
      });
    }

    const state = jwt.sign(
      {
        userId: String(userId),
        purpose: "instagram-oauth",
      },
      process.env.JWT_SECRET,
      {
        expiresIn: "10m",
      }
    );

    const params = new URLSearchParams({
      client_id: INSTAGRAM_APP_ID,
      config_id: INSTAGRAM_CONFIG_ID,
      display: "popup",
      override_default_response_type: "true",
      redirect_uri: INSTAGRAM_REDIRECT_URI,
      response_type: "code",
      state,
      prompt: "login",
    });

    const url = `https://www.facebook.com/dialog/oauth?${params.toString()}`;

    return res.status(200).json({
      success: true,
      url,
    });
  } catch (error) {
    console.error("Connect Instagram:", error.message);

    return res.status(500).json({
      success: false,
      message: "Unable to connect Instagram",
    });
  }
};

// Instagram OAuth callback
export const instagramCallback = async (req, res) => {
  try {
    const { code, state, error } = req.query;

    if (error) {
      return res.status(400).send("Instagram authorization was cancelled");
    }

    const decoded = jwt.verify(state, process.env.JWT_SECRET);
    if (decoded.purpose !== "instagram-oauth" || !decoded.userId) {
      return res.status(400).send("Invalid OAuth state");
    }

    const tokenResponse = await axios.get(`https://graph.facebook.com/${INSTAGRAM_GRAPH_VERSION}/oauth/access_token?`, {
      params: {
        client_id: INSTAGRAM_APP_ID,
        client_secret: INSTAGRAM_APP_SECRET,
        redirect_uri: INSTAGRAM_REDIRECT_URI,
        code
      },
      timeout: 15000
    })

    const userAccessToken = tokenResponse.data.access_token
    const assignedAccounts = await axios.get(
      `https://graph.facebook.com/${INSTAGRAM_GRAPH_VERSION}/me/assigned_instagram_accounts`,
      {
        params: {
          fields: "id,username",
          access_token: userAccessToken
        },
        timeout: 15000
      }
    );

    const instagramAccounts = assignedAccounts.data.data;

    if (!instagramAccounts || instagramAccounts.length === 0) {
      console.error("No assigned Instagram account found for this user.");
      return res.redirect(
        `${process.env.FRONTEND_URL}/?instagram=error_no_account`
      );
    }

    const dynamicAccountId = instagramAccounts[0]?.id;

    if (!dynamicAccountId) {
      console.error("Target Account payload lacks a valid unique object ID property.");

      return res.status(400).json({
        message: "Invalid payload layout from Meta graph mapping parameters."
      });
    }

    const profile = await axios.get(
      `https://graph.facebook.com/${INSTAGRAM_GRAPH_VERSION}/${dynamicAccountId}`,
      {
        params: {
          fields: "id,username,name",
          access_token: userAccessToken
        },
        timeout: 15000
      }
    );

    const filter = {
      userId: decoded.userId,
      provider: "instagram",
      providerAccountId: profile.data.id,
    };

    let connection = await IntegrationConnection.findOne(filter)
      .select("+tokens.accessToken");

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
        "instagram"
      ]),
    ];

    connection.account = {
      ...connection.account?.toObject?.(),
      username: profile.data.username,
      displayName: profile.data.name || profile.data.username,
    };

    connection.scopes = INSTAGRAM_SCOPES

    if (userAccessToken) {
      connection.tokens.accessToken = encrypt(userAccessToken);
    }
    connection.tokens.expiresAt = null

    connection.status = "connected";
    connection.connectedAt = new Date();

    await connection.save();

    return res.redirect(
      `${process.env.FRONTEND_URL}/integrations?instagram=connected`
    );

  } catch (error) {
    console.error(
      "Instagram OAuth callback:",
      error.response?.data || error.message
    );

    return res.redirect(
      `${process.env.FRONTEND_URL}/?instagram=error`
    );
  }
};

export const getIntegrations = async (req, res) => {
  try {
    const userId = req.user._id;

    const integrations = await IntegrationConnection.find({
      userId,
      status: "connected"
    }).select("-tokens");

    const googleConnection = integrations.find(
      (item) => item.provider === "google"
    );

    const instagramConnection = integrations.find(
      (item) => item.provider === "instagram"
    );

    return res.status(200).json({
      success: true,
      integrations: {
        gmail: {
          connected: Boolean(googleConnection?.services?.includes("gmail")),
          email: googleConnection?.account?.email || null
        },
        google_calendar: {
          connected: Boolean(
            googleConnection?.services?.includes("google_calendar")
          ),
          email: googleConnection?.account?.email || null
        },
        instagram: {
          connected: Boolean(
            instagramConnection?.services?.includes("instagram")
          ),
          username: instagramConnection?.account?.username || null
        }
      }
    });

  } catch (error) {
    return res.status(500).json({
      message: `get integrations error ${error}`
    });
  }
};

export const disconnectGoogle = async (req, res) => {
  try {
    const userId = req.user._id;

    const connection = await IntegrationConnection.findOne({
      userId,
      provider: "google"
    });

    if (!connection) {
      return res.status(400).json({
        message: "google connection not found"
      });
    }

    await IntegrationConnection.deleteOne({
      userId,
      _id: connection._id
    });

    return res.status(200).json({
      message: "Google Disconnected Successfully"
    });

  } catch (error) {
    return res.status(500).json({
      message: `Google disconnect failed ${error}`
    });
  }
};

export const disconnectInstagram = async (req, res) => {
  try {
    const userId = req.user._id;

    const connection = await IntegrationConnection.findOne({
      userId,
      provider: "instagram"
    });

    if (!connection) {
      return res.status(400).json({
        message: "Instagram connection not found"
      });
    }

    await IntegrationConnection.deleteOne({
      userId,
      _id: connection._id
    });

    return res.status(200).json({
      message: "Instagram Disconnected Successfully"
    });

  } catch (error) {
    return res.status(500).json({
      message: `Instagram disconnect failed ${error}`
    });
  }
};