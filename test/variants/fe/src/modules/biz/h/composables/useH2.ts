import { useH } from "./useH";
import { useHApi } from "../api/useHApi";
import { hApi } from "../api/hApi";
// 세 단계: 화면 → useDeep → useH → useHApi
export function useDeep() {
  const h = useH();
  const go = async (ids) => { await h.remove(ids); };
  const other = async () => { await h.save(); };
  return { go, other };
}
// 객체로 모아 둔 API를 쓰는 컴포저블
export function useObj() {
  const find = async () => hApi.list({});
  const store = async () => hApi.save({});
  return { find, store };
}
// 안쪽 컴포저블을 풀어서 받는다. 함수 선언 방식
export function useInnerPick() {
  const { save, audit: check } = useHApi();
  async function write(body) { return save(body); }
  function verify(id) { return check(id); }
  return { write, verify };
}
// 저장소(store) 방식: 동작이 객체의 메서드이고, 다른 동작을 this 로 부른다
export const useHStore = defineStore({
  id: "h",
  actions: {
    // 인자가 여러 줄이고 타입 안에 중괄호가 있다
    async enter(
      body: SaveBody & {
        silent?: boolean;
      },
    ): Promise<Result | null> {
      await hApi.save(body);
      return this.afterEnter();
    },
    async afterEnter() {
      return hApi.audit(1);
    },
    async reload() {
      return hApi.list({});
    },
  },
});
