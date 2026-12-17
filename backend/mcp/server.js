import { McpServer } from "@modelcontextprotocol/server";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { z } from "zod";
import { TavilySearch } from "@langchain/tavily";
import dotenv from "dotenv";

import path from "path";
import { fileURLToPath } from "url";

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

server.registerTool(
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

const main = async () => {
    const transport = new StdioServerTransport()
    await server.connect(transport)
}

main().catch((error) => {
    console.error("MCP server error", error)
    process.exit(1)
})