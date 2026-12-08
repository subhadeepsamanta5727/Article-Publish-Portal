import api from "../lib/api";

export const getActivePackages = (params) => api.get("/packages", { params });
export const getActivePublishers = (params) => api.get("/publishers", { params });
export const getActiveMediaPartners = () => api.get("/media-partners");
