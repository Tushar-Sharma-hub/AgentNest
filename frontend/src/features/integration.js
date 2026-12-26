import api from "@/api";

export const fetchIntegrationsApi = async () => {
  const { data } = await api.get("/api/integrations");
  return data.integrations;
};

export const connectGoogleApi = async () => {
  const { data } = await api.get("/api/integrations/google/connect");
  return data;
};

export const connectInstagramApi = async () => {
  const { data } = await api.get("/api/integrations/instagram/connect");
  return data;
};

export const disconnectGoogleApi = async () => {
  const { data } = await api.post("/api/integrations/google/disconnect");
  return data;
};

export const disconnectInstagramApi = async () => {
  const { data } = await api.post("/api/integrations/instagram/disconnect");
  return data;
};
