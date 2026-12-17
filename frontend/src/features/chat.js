import api from "@/api";

export const sendMessageApi = async ({ message, threadId }) => {
  const {data} = await api.post("/api/chat", {
    message,
    ...(threadId ? { threadId } : {}),
  });

  return data;
};

export const agentChat = async ({ message,agentId}) => {
  const {data} = await api.post("/api/chat/agent", {
    message,agentId
  });

  return data;
};

// Approve or reject an email
export const approveEmailApi = async ({ agentId, threadId, approved }) => {
  const response = await api.post("/api/agent-chat/approve-email", {
    agentId,
    threadId,
    approved,
  });

  console.log("Email approval response:", response.data);

  return response.data.data;
};