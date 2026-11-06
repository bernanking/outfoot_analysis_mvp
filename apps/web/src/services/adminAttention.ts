import { adminAttentionSchema } from "@outfoot/contracts";
import { requestData } from "./http";

export const getAdminAttention = () => requestData("/admin/attention", adminAttentionSchema);
