import chatGraph from "../utils/chatGraph.js";
import { HumanMessage } from "@langchain/core/messages";

export const chat =async(req,res)=>{
    try{
        const {message}= req.body;
        if(!message){
            return res.status(400).json({error:"Missing message"})
        }
        const threadId= String(req.user._id)
        const data = await chatGraph.invoke(
            {
                messages:[
                    new HumanMessage(message),
            ]},
            {
                configurable: {thread_id: threadId}
            }
        )
        const lastMessage = data.messages[data.messages.length - 1].content;
        return res.status(200).json(lastMessage)
    }catch(error){
        console.error("Error occurred while fetching chat response:", error);
        return res.status(500).json({error:"Error occurred while fetching chat response"});
    }
}