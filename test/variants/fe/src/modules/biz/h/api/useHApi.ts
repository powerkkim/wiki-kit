import { useRequest } from "ext-lib";
// 안쪽 컴포저블: API 호출만 모아 둔다
export function useHApi() {
  const http = useRequest();
  const list = async (q) => http.post("/api/biz/h/list", q);
  const save = async (body) => http.post("/api/biz/h/save", body);
  const remove = async (ids) => http.post("/api/biz/h/remove", { ids });
  const audit = async (id) => http.post("/api/biz/h/audit", { id });
  return { list, save, remove, audit };
}
