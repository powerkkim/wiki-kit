import request from "@/utils/request";
export const getCodes = (grp) => request.post("/api/biz/common/codes", { grp });
export const getNames = () => request.post("/api/biz/common/names", {});
export const writeUseLog = () => request.post("/api/biz/common/log", {});
