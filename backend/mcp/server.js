import { McpServer } from "@modelcontextprotocol/server";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { z } from "zod";
import { TavilySearch } from "@langchain/tavily";
import dotenv from "dotenv";
dotenv.config()

const server = new McpServer({
    name: "agentnest-mcp-server",
    version: "1.0.0",
});

const tavilySearch = new TavilySearch({
  maxResults: 5,
  topic: "general",
});

server.registerTool(
    "webSearchTool",
    {
        description: "Search the web for current information, tutorial and news.",
        inputSchema:z.object({
            query:z.string()
        })
    },
    async({query})=>{
        try {
            const result=await tavilySearch.invoke({query})
            return {
                content:[
                    {
                        type:"text",
                        text:result
                    }
                ]
            }
        } catch (error) {
            console.log(error)
            return {
                content:[
                    {
                        type:"text",
                        text:"Web search failed"
                    }
                ]
            }
        }
    }
)

const main=async ()=>{
    const transport = new StdioServerTransport()
    await server.connect(transport)
    console.log("Mcp Server Started.")
}

main().catch((error)=>{
    console.error("MCP server error",error)
    process.exit(1)
})