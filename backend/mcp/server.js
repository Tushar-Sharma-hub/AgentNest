import { McpServer } from "@modelcontextprotocol/server";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { z } from "zod";
import { TavilySearch } from "@langchain/tavily";
import jwt from "jsonwebtoken"
import dotenv from "dotenv";
import connectDb from "../configs/db.js"

import path from "path";
import { fileURLToPath } from "url";
import IntegrationConnection from "../models/integration.model.js";
import { decrypt } from "../configs/encrypt-decrypt.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({
    path: path.resolve(__dirname, "../.env")
});

const tavilySearch = new TavilySearch({
    apiKey: process.env.TAVILY_API_KEY,
    maxResults: 5,
    topic: "general",
});

const server = new McpServer({
    name: "agentnest-mcp-server",
    version: "1.0.0",
});

const verifyAuthToken = (token) => {
    const payload = jwt.verify(token, process.env.MCP_AUTH_SECRET, {
        algorithms: ["HS256"],
        issuer: "automate-backend",
        audience: "automate-mcp"
    })
    return payload.sub
}

const getGoogleOauthClient = async (userId, requiredService) => {
    await connectDb()
    const integration = await IntegrationConnection.findOne({
        userId,
        provider: "google",
        services: requiredService,
        status: "connected"
    }).select("+tokens.refreshToken")
    if (!integration || !integration.tokens?.refreshToken) {
        throw new Error(`Google ${requiredService} is not connected or its refresh token is unavailable.`)
    }
    const refresh_token = decrypt(integration?.tokens?.refreshToken)
    const OAuthClient = new google.auth.OAuth2(
        process.env.GOOGLE_CLIENT_ID,
        process.env.GOOGLE_CLIENT_SECRET,
        redirectUri
    );
    OAuthClient().setCredentials({ refresh_token })
    return OAuthClient
}

server.registerTool( // web search tool
    "webSearchTool",
    {
        description: "Search the web for current information, tutorial and news.",
        inputSchema: z.object({
            query: z.string()
        })
    },
    async ({ query }) => {
        try {
            const result = await tavilySearch.invoke({ query })
            return {
                content: [
                    {
                        type: "text",
                        text: JSON.stringify(result)
                    }
                ]
            }
        } catch (error) {
            console.error(error)
            return {
                content: [
                    {
                        type: "text",
                        text: "Web search failed"
                    }
                ]
            }
        }
    }
)

server.registerTool( // send email tool
    "send_email", //tool name
    {
        description: "Send an email through the authenticated user's connected Gmail account.Only execute after explicit user approval.",
        inputSchema: z.object({
            authToken: z.string().min(1),
            to: z.string().email(),
            subject: z.string().trim().min(1).max(200),
            body: z.string().trim().min(1).max(2000)
        })
    },
    async ({ authToken, to, subject, body }) => {
        try {
            const userId = verifyAuthToken(authToken)
            const oauthClient = await getGoogleOauthClient(userId, "gmail")
            const gmail = google.gmail({
                version: "v1",
                auth: oauthClient
            });

            const base64Subject = Buffer.from(subject, "utf8").toString("base64");
            const encodedSubject = `=?utf-8?B?${base64Subject}?=`;

            const emailLines = [
                `To: ${to}`,
                `Subject: ${encodedSubject}`,
                "MIME-Version: 1.0",
                "Content-Type: text/plain; charset=utf-8",
                "Content-Transfer-Encoding: 7bit",
                "",
                Buffer.from(body, "utf8").toString("base64")
            ];

            const rawEmail = emailLines.join("\r\n");

            const encodedMessage = Buffer.from(rawEmail, "utf8")
                .toString("base64")
                .replace(/\+/g, "-")
                .replace(/\//g, "_")
                .replace(/=+$/, "");

            const response = await gmail.users.messages.send({
                userId: "me",
                requestBody: {
                    raw: encodedMessage
                }
            });

            return {
                content: [
                    {
                        type: "text",
                        text: JSON.stringify({
                            success: true,
                            message: "email sent Successfully",
                            messageId: response?.data?.id,
                            recipient: to,
                            subject
                        })
                    }
                ]
            };

        } catch (error) {
            console.error(error)
            return {
                content: [
                    {
                        type: "text",
                        text: "Send email failed"
                    }
                ]
            }
        }
    }
)

const main = async () => {
    const transport = new StdioServerTransport()
    await server.connect(transport)
}

main().catch((error) => {
    console.error("MCP server error", error)
    process.exit(1)
})