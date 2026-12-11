package com.sample.shop;

import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;

@Service
public class ShopOrderService {
    private final ShopOrderMapper shopOrderMapper;
    private final ShopOrderTxService shopOrderTxService;

    public ShopOrderService(ShopOrderMapper shopOrderMapper, ShopOrderTxService shopOrderTxService) {
        this.shopOrderMapper = shopOrderMapper;
        this.shopOrderTxService = shopOrderTxService;
    }

    public List<Map<String, Object>> getOrderPageList(Map<String, Object> param) {
        return shopOrderMapper.selectOrderPageList(param);
    }

    public Map<String, Object> getOrderDetail(Map<String, Object> param) {
        return shopOrderMapper.selectOrderDetail(param);
    }

    public int saveOrder(Map<String, Object> param) {
        return shopOrderTxService.saveOrderTx(param);
    }

    public int deleteOrder(Map<String, Object> param) {
        return shopOrderTxService.deleteOrderTx(param);
    }

    public List<Map<String, Object>> getDeliveryList(Map<String, Object> param) {
        return shopOrderMapper.selectDeliveryList(param);
    }
}
