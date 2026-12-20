import { useRequest } from "ext-lib";
const http = useRequest();
// 객체로 모아 둔 API
export const hApi = {
  list: (q) => http.post("/api/biz/h/list", q),
  save: (b) => http.post("/api/biz/h/save", b),
  audit: (id) => http.post("/api/biz/h/audit", { id }),
};
