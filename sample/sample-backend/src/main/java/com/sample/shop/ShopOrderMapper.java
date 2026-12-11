package com.sample.shop;

import java.util.List;
import java.util.Map;
import org.apache.ibatis.annotations.Mapper;

@Mapper
public interface ShopOrderMapper {
    List<Map<String, Object>> selectOrderPageList(Map<String, Object> param);
    Map<String, Object> selectOrderDetail(Map<String, Object> param);
    int mergeOrder(Map<String, Object> param);
    int deleteOrderItems(Map<String, Object> param);
    int insertOrderItems(Map<String, Object> param);
    int deleteOrder(Map<String, Object> param);
    List<Map<String, Object>> selectDeliveryList(Map<String, Object> param);
}
