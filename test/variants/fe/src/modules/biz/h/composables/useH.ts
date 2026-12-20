import { ref } from "vue";
import { useHApi } from "../api/useHApi";
import { runAll } from "./helper";
// 바깥 컴포저블: 안쪽을 통째로 받아 상태와 동작을 묶는다. 화면은 여기서 일부만 꺼내 쓴다
export function useH() {
  const api = useHApi();
  const rows = ref([]);
  const load = async () => { rows.value = await api.list({}); };
  // 저장은 지역 함수를 거쳐 안쪽을 부른다
  const persist = async (body) => { await api.save(body); };
  const save = async () => { await persist({}); };
  const remove = async (ids) => { await api.remove(ids); };
  // 손잡이를 다른 함수에 넘긴다: 무엇을 부르는지 여기서는 알 수 없다
  const sync = async () => { await runAll(api); };
  return { rows, load, save, remove, sync };
}
// 다른 이름으로 돌려준다
export function useHAlias() {
  const api = useHApi();
  const del = async (ids) => { await api.remove(ids); };
  const keep = async () => { await api.save({}); };
  return { remove: del, keep };
}
// 안쪽을 펼쳐 그대로 돌려준다
export function useHSpread() {
  const api = useHApi();
  const extra = async () => { await api.audit(1); };
  return { ...api, extra };
}
// 꺼내는 것이 함수가 아니라 상태이고, 불러오기는 스스로 한다: 어느 호출인지 좁힐 수 없다
export function useHState() {
  const api = useHApi();
  const rows = ref([]);
  const init = async () => { rows.value = await api.list({}); };
  init();
  return { rows };
}
