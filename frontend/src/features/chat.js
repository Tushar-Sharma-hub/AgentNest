import api from "@/api";

export const chat = async (message) => {
  const {data} = await api.post("/api/chat", {message});
  return data;
};

export const agentChat = async ({ message, agent }) => {
  const {data} = await api.post("/api/chat/agent", {message,agent});

  return data;
};