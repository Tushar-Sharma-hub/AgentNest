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
                "Content-Transfer-Encoding: base64",
                "",
                Buffer.from(body, "utf8").toString("base64")
            ];

            const rawEmail = emailLines.join("\r\n");

            const encodedMessage = Buffer.from(rawEmail, "utf8")
                .toString("base64url")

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

server.registerTool( // set calendar event
    "create_calendar_event",
    {
        description: `
Create an event in the authenticated user's primary Google Calendar.

Resolve relative dates using the current date and timezone.
Use a clear, concise event title.
If the user does not specify a duration, use a 30-minute default.
Use Asia/Kolkata as the default timezone unless the user's timezone is known.
Do not invent a meeting time when it is missing.
The backend must obtain authentication from its trusted JWT wrapper.
Only execute after explicit user approval.
`,
        inputSchema: z.object({
            authToken: z.string().min(1),

            summary: z.string().trim().min(1).max(200),

            description: z.string().trim().max(5000).optional(),

            startDateTime: z.string().datetime({
                offset: true,
            }),

            endDateTime: z.string().datetime({
                offset: true,
            }),

            timeZone: z.string().trim().min(1).default("Asia/Kolkata"),
        }),
    },
    async ({ authToken, summary, description, startDateTime, endDateTime, timeZone }) => {
        try {
            const userId = verifyAuthToken(authToken);

            const start = new Date(startDateTime);
            const end = new Date(endDateTime);

            if (
                Number.isNaN(start.getTime()) ||
                Number.isNaN(end.getTime())
            ) {
                return errorResponse("Invalid event date or time.");
            }

            if (end <= start) {
                return errorResponse(
                    "The event end time must be later than its start time."
                );
            }

            if (start <= new Date()) {
                return errorResponse(
                    "The event start time must be in the future."
                );
            }

            const oauthClient = await getGoogleOauthClient(
                userId,
                "google_calendar"
            );

            const calendar = google.calendar({
                version: "v3",
                auth: oauthClient,
            });

            const response = await calendar.events.insert({
                calendarId: "primary",
                requestBody: {
                    summary,
                    ...(description ? { description } : {}),
                    start: {
                        dateTime: start.toISOString(),
                        timeZone,
                    },
                    end: {
                        dateTime: end.toISOString(),
                        timeZone,
                    },
                },
            });

            return {
                content: [
                    {
                        type: "text",
                        text: JSON.stringify({
                            success: true,
                            message: "Calendar event created successfully.",
                            event: {
                                id: response.data.id,
                                summary: response.data.summary,
                                start: response.data.start,
                                end: response.data.end,
                                htmlLink: response.data.htmlLink,
                            },
                        }),
                    },
                ],
            };
        } catch (error) {
            console.error(
                "create_calendar_event failed:",
                error.message
            );

            return errorResponse(
                "Unable to create the calendar event. Check the Google Calendar connection and server logs."
            );
        }
    }
);

server.registerTool( // list emails
    "list_emails",
    {
        description: `
List or search emails from the authenticated user's Gmail account.

Examples:
- Latest emails: query "in:inbox"
- Unread emails: query "is:unread"
- Emails from a sender: query "from:rahul@example.com"
- Search by subject: query "subject:invoice"
- Recent emails: query "newer_than:7d"
- Search all mail: query "in:anywhere invoice"

Returns message ID, sender, recipient, subject, date, snippet,
thread ID and unread status.

This tool is read-only and does not require approval.
`,
        inputSchema: z.object({
            authToken: z.string().min(1),
            query: z.string().trim().max(500).default("in:inbox"),
            maxResults: z.number().int().min(1).max(25).default(10),
        }),
    },

    async ({ authToken, query, maxResults }) => {
        try {
            const userId = verifyAuthToken(authToken);

            const oauthClient = await getGoogleOauthClient(
                userId,
                "gmail"
            );

            const gmail = google.gmail({
                version: "v1",
                auth: oauthClient,
            });

            // Fetch matching email IDs.
            const listResponse = await gmail.users.messages.list({
                userId: "me",
                q: query || "in:inbox",
                maxResults,
            });

            const messageRefs = listResponse.data.messages || [];

            // Fetch metadata for each matching email.
            const emails = await Promise.all(
                messageRefs.map(async (ref) => {
                    const response = await gmail.users.messages.get({
                        userId: "me",
                        id: ref.id,
                        format: "metadata",
                        metadataHeaders: ["From", "To", "Subject", "Date",],
                    });

                    const message = response.data;
                    const headers = message.payload?.headers || [];

                    return {
                        id: message.id,
                        threadId: message.threadId,
                        from: getHeader(headers, "From"),
                        to: getHeader(headers, "To"),
                        subject: getHeader(headers, "Subject") || "(No subject)",
                        date: getHeader(headers, "Date"),
                        snippet: message.snippet || "",
                        unread: (message.labelIds || []).includes("UNREAD"),
                    };
                })
            );

            return {
                content: [
                    {
                        type: "text",
                        text: JSON.stringify({
                            success: true,
                            query: query || "in:inbox",
                            count: emails.length,
                            nextPageToken: listResponse.data.nextPageToken || null,
                            emails,
                        }),
                    },
                ],
            };
        } catch (error) {
            console.error(
                "list_emails failed:",
                error.message
            );
            return errorResponse(
                "Unable to list emails. Check the Gmail connection, read permissions, and server logs."
            );
        }
    }
);

server.registerTool( //list calendar events
    "list_calendar_events",
    {
        description: `
Retrieve events from the authenticated user's primary Google Calendar.

Use get_current_time to resolve requests such as today or tomorrow.
Provide timeMin and timeMax as ISO date-time strings with timezone offsets.
For today's meetings, use the beginning and end of today in the user's timezone.
For tomorrow's meetings, use the beginning and end of tomorrow.
Return a maximum of 10 events by default.
This tool only reads events; it does not modify them.
`,
        inputSchema: z.object({
            authToken: z.string().min(1),
            timeMin: z.string().datetime({ offset: true, }),
            timeMax: z.string().datetime({ offset: true, }),
            maxResults: z.number().int().min(1).max(50).default(10),
        }),
    },
    async ({ authToken, timeMin, timeMax, maxResults }) => {
        try {
            const userId = verifyAuthToken(authToken);
            const start = new Date(timeMin);
            const end = new Date(timeMax);
            if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
                return errorResponse(
                    "Invalid calendar date range. The end must be later than the start."
                );
            }

            const oauthClient = await getGoogleOauthClient(
                userId,
                "google_calendar"
            );

            const calendar = google.calendar({
                version: "v3",
                auth: oauthClient,
            });

            const response = await calendar.events.list({
                calendarId: "primary",
                timeMin: start.toISOString(),
                timeMax: end.toISOString(),
                maxResults,
                singleEvents: true,
                orderBy: "startTime",
            });

            const events = (response.data.items || []).map((event) => ({
                id: event.id,
                summary: event.summary || "(No title)",
                description: event.description || "",
                start: event.start?.dateTime || event.start?.date || null,
                end: event.end?.dateTime || event.end?.date || null,
                htmlLink: event.htmlLink || null,
                status: event.status,
            }));

            return {
                content: [
                    {
                        type: "text",
                        text: JSON.stringify({
                            success: true,
                            count: events.length,
                            events,
                        }),
                    },
                ],
            };
        } catch (error) {
            console.error(
                "list_calendar_events failed:",
                error.message
            );

            return errorResponse(
                "Unable to retrieve calendar events. Check the Google Calendar connection and server logs."
            );
        }
    }
);

server.registerTool( //publish instagram 
    "publish_instagram_post",
    {
        description: "Publish an image to the authenticates user's connected instagram account.",
        inputSchema: z.object({
            authToken: z.string().min(1),
            imageUrl: z.string().url().refine((url) => url.startsWith("https://"), { message: "imageUrl must be a public HTTPS URL.", }),

            caption: z.string().trim().max(2200).optional(),

            topic: z.string().trim().max(300).optional(),

            imageDescription: z.string().trim().max(1000).optional(),

            hashtags: z.array(z.string().trim().min(1).max(100)).max(30).optional(),
        }),
    },
    async ({ authToken, imageUrl, caption, topic, imageDescription, hashtags = [], }) => {
        try {
            const userId = verifyAuthToken(authToken);
            await connectDb()
            const integration = await IntegrationConnection.findOne({
                userId,
                provider: "instagram",
                services: "instagram",
                status: "connected"
            }).select("+tokens.accessToken providerAccountId account.username tokens.expiresAt")
            if (!integration.tokens?.accessToken || !integration.providerAccountId) {
                throw new Error(`Instagram ${requiredService} is not connected or its access token is unavailable.`)
            }
            const access_token = decrypt(integration?.tokens?.accessToken)
            const graphVersion = process.env.INSTAGRAM_GRAPH_VERSION
            const graphUrl = `https://graph.facebook.com/${graphVersion}`;
            const response = await axios.post(
                `${graphUrl}/${integration.providerAccountId}/media`,
                null,
                {
                    params: {
                        image_url: imageUrl,
                        caption,
                        access_token
                    }
                }
            );

            console.log("insta response", response);

            const creationId = response.data?.id;

            let isReady = false;

            for (let attempt = 0; attempt < 10; attempt++) {
                const statusResponse = await axios.post(
                    `${graphUrl}/${creationId}`,
                    null,
                    {
                        params: {
                            fields: "status_code",
                            access_token
                        }
                    }
                );

                if (statusResponse.data?.status_code === "FINISHED") {
                    isReady = true;
                    break;
                }

                await new Promise((r) => setTimeout(r, 3000));
            }

            if (!isReady) {
                return {
                    content: [
                        {
                            type: "text",
                            text: "Instagram media processing timeout."
                        }
                    ]
                };
            }

            const publishResponse = await axios.post(
                `${graphUrl}/${integration.providerAccountId}/media_publish`,
                null,
                {
                    params: {
                        creation_id: creationId,
                        access_token
                    }
                }
            );

            return {
                content: [
                    {
                        type: "text",
                        text: JSON.stringify({
                            success: true,
                            mediaId: publishResponse.data?.id,
                            caption
                        })
                    }
                ]
            };
        } catch (error) {
            console.log(error);

            return {
                content: [
                    {
                        type: "text",
                        text: `instagram publishing failed ${error.message}`
                    }
                ]
            };
        }
    }
);



const main = async () => {
    const transport = new StdioServerTransport()
    await server.connect(transport)
}

main().catch((error) => {
    console.error("MCP server error", error)
    process.exit(1)
})