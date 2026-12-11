// 영역별 API 호출 모음. 주소는 함수 안의 지역 객체에 있고, 접두어는 외부 라이브러리 상수다.
import { LIB, useRequest } from "shared-ui-lib";

export function useShopOrderListApi() {
  const http = useRequest();
  const apiUrl = {
    searchList: `${LIB.API.SHOP_PREFIX}/order/getOrderPageList`,
    remove: `${LIB.API.SHOP_PREFIX}/order/deleteOrder`,
  };
  const getSearchPageList = async (params: object, pageInfo: { page: number }) => {
    const query = new URLSearchParams();
    query.set("page", String(pageInfo.page));
    const res = await http.post(`${apiUrl.searchList}?${query.toString()}`, params);
    return res.data;
  };
  const removeOrder = async (id: string) => {
    return http.post(apiUrl.remove, { id });
  };
  return { getSearchPageList, removeOrder };
}

export function useShopOrderEditApi() {
  const http = useRequest();
  const apiUrl = {
    searchList: `${LIB.API.SHOP_PREFIX}/order/getOrderDetail`,
    save: `${LIB.API.SHOP_PREFIX}/order/saveOrder`,
  };
  const getDetail = async (id: string) => (await http.post(apiUrl.searchList, { id })).data;
  const saveOrder = async (data: object) => http.post(apiUrl.save, data);
  return { getDetail, saveOrder };
}
