// 요청 도구의 get/post 에 객체를 넘기고, 주소를 enum 에 모아 둔 형태
import { defHttp } from "@/utils/http";
enum Api {
  detail = '/api/biz/a/getDetail',
  save = "/api/biz/a/save",
  remove = `/api/biz/a/remove`,
}
export const saveA = (params) => defHttp.post<Res<Row>>({ url: Api.save, params }, { mode: 'none' });
export const removeA = (params) => defHttp.delete({ url: Api.remove, params }, { joinParamsToUrl: true });
export const one = async (id: number) => {
  return await defHttp.get({ url: Api.detail + '/' + id, headers: { a: 1 } })
}
export const cList = async () => { return await defHttp.get({ url: `/api/biz/c/list` }) }
// 주소를 지역 변수에 먼저 담는 경우 (둘 중 하나를 고르거나, 조립하거나), 줄여 쓴 { url }
enum Api2 { getList = '/api/biz/a/getList', save = '/api/biz/a/save' }
export const saveOrUpdate = (params, isUpdate) => {
  let url = isUpdate ? Api2.getList : Api2.save;
  return defHttp.post({ url: url, params });
};
export const byRule = (id, params?) => {
  let url = `${Api.detail}/${unref(id)}`;
  return defHttp.get({ url, params });
};
// get/post 가 아닌 이름의 메서드 (내려받기)
export const exp = async (params) => { return await defHttp.download({ url: `/api/biz/c/avatar`, params }) }
// 안쪽 함수에서 부르는 경우: 화면이 부르는 이름은 바깥 함수다
export const delWrap = (params) => {
  return new Promise((resolve) => {
    const doDelete = () => { resolve(defHttp.post({ url: '/api/biz/b/dup/save', params })); };
    doDelete();
  });
};
export const editC = (params) => defHttp.post({ url: '/api/biz/c/edit', params });
export const editC2 = (params) => defHttp.put({ url: '/api/biz/c/edit', params });
// 같은 파일의 다른 함수를 거쳐 부르는 경우
export const pingB = () => defHttp.get({ url: '/api/biz/b/list' });
export async function wrapB() {
  const r = await pingB();
  return r;
}
