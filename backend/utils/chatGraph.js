import { ChatGroq } from "@langchain/groq";
import {
    StateGraph,
    MessagesAnnotation,
    Annotation
} from "@langchain/langgraph";
import { SystemMessage } from "@langchain/core/messages";
import { MongoDBSaver } from "@langchain/langgraph-checkpoint-mongodb";
import { MongoClient } from "mongodb";
import dotenv from "dotenv";

dotenv.config();

const llm = new ChatGroq({
    model: "openai/gpt-oss-120b",
    temperature: 0,
    maxRetries: 2,
});

const client = new MongoClient(process.env.MONGODB_URI);

const checkpointer = new MongoDBSaver({
    client,
    dbName: "langgraph"
});

// Define system prompt
const SYSTEM_PROMPT = (userName) => `
You are a friendly, helpful and intelligent AI assistant.

The user's name is ${userName || "Unknown"}.

Instructions:
1. Address the user by their name naturally when appropriate.
2. Never invent or assume the user's name.
3. Maintain context using the conversation history provided.
4. Give clear, accurate and concise answers.
5. You are a general-purpose chatbot without external tools.
6. Never claim to browse the internet, execute code or perform external actions.
7. If you don't know something, acknowledge it honestly.
`;

// Extend graph state
const GraphState = Annotation.Root({
    ...MessagesAnnotation.spec,
    userName: Annotation()
});

// Chat node
const chatNode = async (state) => {

    const recentMessages = state.messages.slice(-10);

    const response = await llm.invoke([
        new SystemMessage(SYSTEM_PROMPT(state.userName)),
        ...recentMessages
    ]);

    return {
        messages: [response]
    };
};

// Create workflow
const workflow = new StateGraph(GraphState)
    .addNode("chatNode", chatNode)
    .addEdge("__start__", "chatNode")
    .addEdge("chatNode", "__end__");

const chatGraph = workflow.compile({
    checkpointer
});

export default chatGraph;
