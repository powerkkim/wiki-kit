package com.sample.order;

@Service
public class OrderService {

    private final OrderMapper orderMapper;

    public List<Order> findOrders(OrderCond cond) {
        return orderMapper.selectOrders(cond);
    }

    @Transactional
    public void saveOrder(Order order) {
        if (order.getQty() <= 0) {
            throw new IllegalArgumentException("수량은 1 이상이어야 합니다.");
        }
        orderMapper.mergeOrder(order);
        orderMapper.insertOrderHist(order);
    }

    @Transactional
    public void removeOrder(String orderId) {
        orderMapper.updateOrderDeleted(orderId);
    }
}
