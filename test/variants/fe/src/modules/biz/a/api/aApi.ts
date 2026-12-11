import { LIB, useRequest } from "ext-lib";
const PREFIX = `${LIB.API.BIZ}/a`;                 // 모듈 최상위 템플릿 상수
export const A_URL = { list: `${PREFIX}/getList`, detail: PREFIX + "/getDetail" };
export function useAListApi() {
  const { post, get } = useRequest();              // 꺼낸 메서드를 직접 부른다
  const fetchList = (p: object) => post(A_URL.list, p);
  const fetchDetail = async (id: string) => get(`${A_URL.detail}/${id}`);
  return { fetchList, fetchDetail };
}
export const useAEditApi = () => {                 // 화살표 함수 컴포저블
  const http = useRequest();
  const apiUrl = {
    save: `${LIB.API.BIZ}/a/save`,
    remove: `${LIB.API.BIZ}/a/remove`,
  } as const;
  async function save(d: object) { return http.post<number>(apiUrl.save, d); }
  const remove = (id: string) => http({ url: apiUrl.remove, method: "delete", params: { id } });
  return { save, remove };
};
