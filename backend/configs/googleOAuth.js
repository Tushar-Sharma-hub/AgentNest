import dotenv from "dotenv"
dotenv.config()
import { google } from "googleapis";

const redirectUri = process.env.GOOGLE_REDIRECT_URI;

//Think of OAuthClient as the communication bridge between your backend and Google's authorization server.
export const googleOAuthClient = new google.auth.OAuth2(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET,
  redirectUri
);

export const GOOGLE_SCOPES = [ //permissions your application requests from the user.
  "openid", 	// Identify the user
  "email",    //	Access user's email address
  "profile",  //	Access basic profile information
  "https://www.googleapis.com/auth/gmail.send", //Send emails on behalf of the user
  "https://www.googleapis.com/auth/gmail.readonly", //	Read Gmail messages
  "https://www.googleapis.com/auth/calendar.events", //	View, create, edit and delete calendar events
  "https://www.googleapis.com/auth/calendar.readonly" //	Read calendar information
];