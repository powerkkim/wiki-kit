package com.sample.order;

@Mapper
public interface OrderMapper {
    List<Order> selectOrders(OrderCond cond);
    int mergeOrder(Order order);
    int insertOrderHist(Order order);
    int updateOrderDeleted(String orderId);
}
