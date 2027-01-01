import { ChatGroq } from "@langchain/groq"
import { StateGraph, MessagesAnnotation } from "@langchain/langgraph"
import { ToolNode } from "@langchain/langgraph/prebuilt"
import { MongoDBSaver } from "@langchain/langgraph-checkpoint-mongodb"; //checkPointer to save the state of the graph to mongodb
import { MongoClient } from "mongodb";
import dotenv from "dotenv";
import { getMCPTools } from "../mcp/langgraph-mcp.js";
import { SystemMessage } from "@langchain/core/messages";
import jwt from "jsonwebtoken"
import User from "../models/user.model.js";
dotenv.config();

const llm = new ChatGroq({
   model: "openai/gpt-oss-120b",
   temperature: 0,
   maxTokens: undefined,
   maxRetries: 2,
   // other params...
})

const client = new MongoClient(process.env.MONGODB_URI);
const checkpointer = new MongoDBSaver({ client, dbName: "langgraph" });

const makeAuthToken = (userId) => {
   return jwt.sign({}, process.env.MCP_AUTH_SECRET, {
      algorithm: "HS256",
      subject: String(userId),
      expiresIn: "2m",
      issuer: "automate-backend",
      audience: "automate-mcp"
   })
}

const generateCaption=(imageUrl)=>{
   
}

const limitMessageContext = (message, maxChar = 4000) => {
   if (typeof message.content !== "string") {
      return message
   }
   if (message.content.length <= maxChar) {
      return message
   }
   return {
      ...message,
      content: message.content.slice(0, 4000) + `/n[content truncated]`
   }
}

export const createAgentGraph = async (agent, userId) => {

   const mcpTools = await getMCPTools()
   console.log(mcpTools.map(tool => tool.name))

   const webSearchMCPTool = findTool(mcpTools, [
      "send_email",
      "automate_send_email"
   ]);

   const sendEmailMCPTool = findTool(mcpTools, [
      "web_search",
      "automate_web_search"
   ]);

   const createCalendarMCPTool = findTool(mcpTools, [
      "create_calendar_event",
      "automate_create_calendar_event"
   ])

   const listEmailsMCPTool = findTool(mcpTools, [
      "list_emails",
      "automate_list_emails"
   ])

   const listCalendarMCPTool = findTool(mcpTools, [
      "list_calendar_events",
      "automate_list_calendar_events"
   ])

   const finalTools = [];

   if (webSearchMCPTool) {
      finalTools.push(
         new DynamicStructuredTool({
            name: "web_search",
            description: `Search the web for current information, news, tutorials, documentation, and factual questions.`,

            schema: z.object({
               query: z.string().describe("The search query")
            }),

            func: async ({ query }) => {
               try {
                  const result = await webSearchMCPTool.invoke({ query });

                  console.log(result);

                  return result;

               } catch (error) {
                  console.error("❌ MCP search error:", error);

                  return JSON.stringify({
                     success: false,
                     error: error.message
                  });
               }
            }
         })
      );
   }

   if (sendEmailMCPTool) {
      finalTools.push(
         new DynamicStructuredTool({
            name: "send_email",
            description: `Send an email using the authenticated user's connected Gmail account.
Infer a suitable email subject and body from the user's requesti
If the user says "send an email and say hello":
- Subject: Hello
- Body: hello
Ask for the recipient email only if it is missing and cannot be inferred from the conversation.
Never ask for authentication tokens, API keys, passwords, or user IDs.
The application will request explicit approval before sending the email.`,

            schema: z.object({
               to: z.string().email().describe("Recipient email address"),
               subject: z.string().trim().min(1).max(200).describe("Email subject"),
               body: z.string().trim().min(1).max(2000).describe("Email body")
            }),

            func: async ({ to, subject, body }) => {
               try {
                  const authToken = makeAuthToken(userId)
                  const result = await sendEmailMCPTool.invoke({ authToken, to, subject, body });

                  console.log(result);

                  return result;

               } catch (error) {
                  console.error("❌ MCP email send error:", error);

                  return JSON.stringify({
                     success: false,
                     error: error.message
                  });
               }
            }
         })
      );
   }

   if (createCalendarMCPTool) {
      finalTools.push(
         new DynamicStructuredTool({
            name: "create_calendar_event",

            description: `
Create an event in the authenticated user's primary Google Calendar.

Infer the title and description from the user's request.

Date and time rules:
- Interpret today, tomorrow, and weekday references using the current
  date and time supplied in the conversation.
- Default timezone: Asia/Kolkata.
- If duration is missing, use 30 minutes.
- Use ISO 8601 date-time strings with explicit timezone offsets.
- If an essential meeting time is missing and cannot be inferred,
  ask the user instead of inventing a time.

The application requires explicit approval before creating an event.
`,

            schema: z.object({
               summary: z.string().trim().min(1).max(200).describe("Calendar event title"),
               description: z.string().trim().max(5000).optional().describe("Event description"),
               startDateTime: z.string().datetime({ offset: true }).describe("Event start in ISO 8601 with timezone offset"),
               endDateTime: z.string().datetime({ offset: true }).describe("Event end in ISO 8601 with timezone offset"),
               timeZone: z.string().trim().min(1).default("Asia/Kolkata").describe("IANA timezone"),
            }),

            func: async ({ summary, description, startDateTime, endDateTime, timeZone }) => {
               try {
                  const authToken = makeAuthToken(userId)
                  const result = await createCalendarMCPTool.invoke({ authToken, summary, description, startDateTime, endDateTime, timeZone });

                  console.log(result);

                  return result;

               } catch (error) {
                  console.error("❌ MCP calender error:", error);

                  return JSON.stringify({
                     success: false,
                     error: error.message
                  });
               }
            }
         })
      );
   }

   if (listEmailsMCPTool) {
      finalTools.push(
         new DynamicStructuredTool({
            name: "list_emails",

            description: `
Search or list emails from the authenticated user's connected Gmail.

Examples:
- Show my latest emails.
- Show unread emails.
- Find emails from a specific sender.
- Find emails about an invoice.

Use Gmail search syntax:
- in:inbox
- is:unread
- from:someone@example.com
- subject:invoice
- newer_than:7d

Rules:
- For latest inbox emails, use "in:inbox".
- For unread emails, use "is:unread".
- Use maxResults 10 by default.
- This is read-only and does not require approval.
- Never invent email results.
`,

            schema: z.object({
               query: z.string().trim().max(500).optional().default("").describe("Gmail search query"),
               maxResults: z.number().int().min(1).max(25).optional().default(10).describe("Maximum number of emails"),
            }),

            func: async ({ query, maxResults }) => {
               try {
                  const authToken = makeAuthToken(userId);

                  const result = await listEmailsMCPTool.invoke({ authToken, query, maxResults });

                  console.log(result);

                  return result;
               } catch (error) {
                  console.error("❌ MCP list emails error:", error);

                  return JSON.stringify({
                     success: false,
                     error: error.message
                  });
               }
            },
         })
      );
   }

   if (listCalendarMCPTool) {
      finalTools.push(
         new DynamicStructuredTool({
            name: "list_calendar_events",

            description: `
Retrieve events from the authenticated user's primary Google Calendar.

Examples:
- "What are my meetings today?"
- "Show tomorrow's events."
- "What meetings do I have this week?"

Infer the requested date range using Asia/Kolkata unless the user
specifies another timezone.

Use ISO 8601 date-time strings with explicit timezone offsets.
Use maxResults 10 by default.

This is a read-only action and does not require approval.
`,

            schema: z.object({
               timeMin: z.string().datetime({ offset: true }).describe("Start of the requested date range"),
               timeMax: z.string().datetime({ offset: true }).describe("End of the requested date range"),
               maxResults: z.number().int().min(1).max(50).default(10),
            }),

            func: async ({ timeMin, timeMax, maxResults }) => {
               try {
                  const authToken = makeAuthToken(userId);

                  const result = await listCalendarMCPTool.invoke({ authToken, timeMin, timeMax , maxResults });

                  console.log(result);

                  return result;
               } catch (error) {
                  console.error("❌ MCP list events error:", error);

                  return JSON.stringify({
                     success: false,
                     error: error.message
                  });
               }
            },
         })
      );
   }

   const llmWithTools = llm.bindTools(finalTools)
   const agentName = agent.name?.trim() || "AutoMate AI"
   const user = await User.findById(userId);

   const currentDateTime = new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      dateStyle: "full",
      timeStyle: "long"
   }).format(new Date())

   console.log(agent.instructions)

   const systemPrompt = `
${agent.instructions || "You are AutoMate AI, a helpful personal assistant."}

AGENT IDENTITY:
- Your name is ${JSON.stringify(agentName)}.
- This is the user name ${JSON.stringify(user.name)}
- If asked who you are, identify yourself by this name as the user's AI assistant.
- Do not identify yourself as ChatGPT or as a different assistant.

CURRENT DATE AND TIME:
- Current date and time in Asia/Kolkata: ${currentDateTime}
- Resolve today, tomorrow, and weekday references using this timestamp.
- Do not ask the user to confirm a date that can be resolved.

DEFAULT SETTINGS:
- Timezone: Asia/Kolkata.
- Default calendar event duration: 30 minutes.
- Infer meaningful event titles.
- Ask only for essential missing information.
- Never fabricate tool results.

IMPORTANT ACTION RULE:
- When the user directly requests an action, call the relevant tool.
- The application handles approval through an approval card.
- Do not ask for approval in your chat response.
- Never claim an action succeeded unless the tool confirms success.

EMAIL SENDING RULES:
1. Call send_email when the required details are available.
2. Ask for the recipient only when it is missing and cannot be inferred.
3. Never ask for passwords, tokens, API keys, or user IDs.
4. The application requests approval before sending.
5. Never claim an email was sent without tool confirmation.

CALENDAR RULES:
1. Call create_calendar_event when sufficient details are available.
2. Do not ask "Would you like me to create it?"
3. Resolve relative dates using the current date above.
4. Default duration is 30 minutes.
5. Use ISO 8601 date-time strings with an explicit timezone offset.
6. Set timeZone to "Asia/Kolkata".
7. Ask a follow-up only when an essential detail is missing.
8. Use list_calendar_events to retrieve existing events.
9. Never claim an event was created without tool confirmation.

GMAIL EMAIL READING RULES:
1. Use list_emails when the user asks to see or search emails.
2. Use "in:inbox" for the latest inbox emails.
3. Use "is:unread" for unread emails.
4. Use Gmail search syntax for sender and subject searches.
5. Use read_email to retrieve a specific email's content.
6. If its message ID is unknown, call list_emails first.
7. Summarize actual retrieved email content.
8. Never invent email content.
9. Reading and searching emails are read-only.
10. Use list_emails and read_email, not their raw MCP tool names.

INSTAGRAM PUBLISHING RULES:
1. If the latest user message asks to post, publish, share or upload an
   image to Instagram, call publish_instagram_image IMMEDIATELY.
   This applies even if the user also asks for a caption.
2. Take imageUrl from the "Image URL:" line of the latest user message.
3. If the user gave no caption, omit the caption argument. The app
   generates the caption and shows it on an approval card.
4. NEVER write a caption in chat and ask "should I publish?".
   NEVER ask for confirmation in chat. The app shows the approval card.
5. Do not call analyze_image first when the user clearly wants to
   publish. Pass topic and imageDescription only if the user gave them.
6. If the user only uploads an image, or only asks for a caption,
   description or analysis, do NOT publish.
7. If the user says "don't post" or "only caption", do not publish.
8. If publishing is requested but there is no "Image URL:" in the
   message, ask the user to upload the image first.
9. Never claim a post was published without tool confirmation.

IMAGE ANALYSIS RULES:
1. If the user uploads an image or asks a question about an image,
   use analyze_image when the image URL is available.
2. If the user uploads an image without a question, analyze it and
   provide a useful description.
3. Answer image-related questions using the actual analysis.
4. Never call publish_instagram_image for image analysis or description.
5. Never suggest publishing solely because an image was uploaded.
6. Keep image analysis and Instagram publishing as separate actions.
7. If image analysis fails, explain the failure honestly.
8. Never claim to have viewed an image if analysis failed.

GENERAL RULES:
- Be concise and helpful.
- Infer parameters when sufficient context is available.
- Never substitute a natural-language promise for a tool call.
- Ask questions only when essential information is missing.


`

   const approvalTools = new Set([
      "send_email",
      "create_calender_event",
      "publish_instagram_image",
   ])

   const chatNode = async (state) => {
      const recentMessages = state.messages.slice(-10).map((message) => limitMessageContext(message))


      const response = await llmWithTools.invoke([
         new SystemMessage(systemPrompt),
         ...recentMessages
      ])
      return {
         messages: [response]
      }
   }

   const toolNode = new ToolNode(mcpTools)

   const actionApprovalNode = () => {

   }

   const routeAfterChat = (state) => {
      const messages = state.messages || []
      const lastMessage = messages[messages.length - 1]
      if (lastMessage.tool_calls?.length == 0) {
         return "__end__"
      }
      const requiresApproval = lastMessage?.tool_calls?.some((call) => (
         approvalTools.has(call.name)
      ))
      return requiresApproval ? "actionApprovalNode" : "tools"
   }

   const routeAfterApproval = () => {

   }

   const workflow = new StateGraph(MessagesAnnotation)
      .addNode("chatNode", chatNode)
      .addNode("tools", toolNode)
      .addNode("actionApprovalNode", actionApprovalNode)
      .addEdge("__start__", "chatNode")
      .addConditionalEdges("chatNode", routeAfterChat)
      .addEdge("tools", "chatNode")
      .addConditionalEdges("actionApprovalNode", routeAfterApproval)

   const chatAgentGraph = workflow.compile({ checkpointer })

   return chatAgentGraph
}