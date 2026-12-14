import { MCPAdapter } from "@langchain/mcp-adapters";
import path from "node:path";
import { fileURLToPath } from "node:url";

const _fileName = fileURLToPath(import.meta.url);
const dirName = path.dirname(_fileName);
const serverPath = path.join(dirName, "server.js");

const mcpAdapter = new MCPAdapter({
    servers: {
        automate: {
            transport: "stdio",
            command: process.execPath,
            args: [serverPath]
        }
    },
});

export async function getMCPTools() {
  const tools = await mcpAdapter.listTools();

  console.log(
    "Loaded MCP tools:",
    tools.map((tool) => tool.name)
  );

  return tools;
}