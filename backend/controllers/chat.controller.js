import chatGraph from "../utils/chatGraph.js";
import { HumanMessage } from "@langchain/core/messages";
import Agent from "../models/agent.model.js";
import { createAgentGraph } from "../utils/agentGraph.js";

export const chat = async (req, res) => {
    try {
        const { message } = req.body;
        if (!message) {
            return res.status(400).json({ error: "Missing message" })
        }
        const threadId = String(req.user._id)
        const data = await chatGraph.invoke(
            {
                messages: [
                    new HumanMessage(message)
                ],
                userName:req.user.name
            },
            {
                configurable: { thread_id: threadId }
            }
        )
        const lastMessage = data.messages[data.messages.length - 1].content;
        return res.status(200).json(lastMessage)
    } catch (error) {
        console.error("Error occurred while fetching chat response:", error);
        return res.status(500).json({ error: "Error occurred while fetching chat response" });
    }
}

export const agentChat = async (req, res) => {
    try {
        const { message, agentId } = req.body;

        if (!message || !agentId) {
            return res.status(400).json({ message: "message and agentId required" });
        }

        console.log(agentId)

        const existingAgent = await Agent.findById(agentId);

        console.log(existingAgent)

        if (!existingAgent) {
            return res.status(400).json({ message: "Agent not found." })
        }

        const threadId = `${req.user._id.toString()}:${existingAgent?._id}`;

        const graph = await createAgentGraph(existingAgent, req.user._id);

        const data = await graph.invoke(
            {
                messages: [
                    new HumanMessage(message)
                ]
            },
            {
                configurable: { thread_id: threadId }, recursionLimit: 15
            }
        );

        const lastMessage = data.messages[data.messages.length - 1].content;

        return res.status(200).json(lastMessage);

    } catch (error) {
        return res.status(500).json({
            message: `chat controller error ${error}`
        });
    }
};