import Agent from "../models/agent.model.js";

export const createAgent = async (req, res) => {
    try{
        const {name, knowledgeBases, instructions, tools} = req.body;
        if(!name || !instructions){
            return res.status(400).json({success:false, message:"Missing required fields",name, instructions, tools, knowledgeBases});
        }
        const userId = req.user?._id; // Getting this from the authenticated user
        const agent = await Agent.create({
            name,
            instructions,
            tools,
            knowledgeBases,
            userId
        });
        return res.status(201).json({success:true, message:"Agent created successfully", agent});
    }catch(error){
        return res.status(500).json({success:false, message:"Failed to create agent", error:error.message});
    }
}

export const getAgents = async (req, res) => {
    try{
        const userId = req.user?._id; // Getting this from the authenticated user
        const agents = await Agent.find({userId});
        return res.status(200).json({success:true, message:"Agents fetched successfully", agents});
    }catch(error){
        return res.status(500).json({success:false, message:"Failed to fetch all agents", error:error.message});
    }
}

export const getAgentById = async (req, res) =>{
    try{
        const agentId = req.params.id;
        const agent = await Agent.findById(agentId);
        if(!agent){
            return res.status(404).json({success:false, message:"Agent not found"});
        }
        return res.status(200).json({success:true, message:"Agent fetched successfully", agent});
    }catch(error){
        return res.status(500).json({success:false, message:"Failed to fetch agent", error:error.message});
    }
}

export const deleteAgent = async (req, res) => {
    try{
        const agentId = req.params.id;
        const agent = await Agent.findByIdAndDelete(agentId);
        if(!agent){
            return res.status(404).json({success:false, message:"Agent not found"});
        }
        return res.status(200).json({success:true, message:"Agent deleted successfully"});
    }catch(error){
        return res.status(500).json({success:false, message:"Failed to delete agent", error:error.message});
    }
}