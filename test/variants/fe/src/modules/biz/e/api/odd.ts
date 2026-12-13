// 도구가 모르는 호출 형태만 모았다. 호출 형태를 읽지 못해도 주소 문자열로 화면과 API가 이어져야 한다 (안전망)
import { call, rpc, invoke, exec, fmt } from "@/utils/rpc";
const PATHS = { list: '/api/biz/a/getList', save: '/api/biz/a/save' } as const;
export function oddList(q) { return call('GET', PATHS.list, q) }
export const oddSave = (d) => rpc.send({ path: PATHS.save, verb: 'post', body: d });
export const oddOne = (id) => invoke(`/api/biz/a/getDetail/${id}`);
export const oddDel = (id) => exec("DELETE", "/api/biz/a/remove");
// 주소가 아닌 문자열
export const notApi = () => fmt('application/json', 'YYYY/MM/DD', './x/y');
// 화면이 부르지 않는 함수: 이어지면 안 된다
export const unused = () => invoke('/api/biz/b/list');
// 기본 주소를 상수로 두고 뒤를 붙이는 경우: 붙인 전체가 주소다. 기본 주소만으로 다른 API에 잇지 않는다
const BASE2 = '/api/biz/c';
export const oddNone = () => invoke(`${BASE2}/nothing`);
export const oddCat = () => exec('PUT', BASE2 + '/edit');
// 앞에 붙은 것이 접두어로 보이지 않으면 뒤쪽이 같아도 잇지 않는다
export const oddFar = () => invoke('/other/mod/api/biz/b/dup/save');
// 도구가 모르는 호출 형태인데 그 주소의 API가 둘이다(방식만 다름): 어느 것인지 가리지 못해 둘 다 잇고 추정으로 둔다
export const oddTwo = () => invoke('/api/biz/g/two');
