package com.sample.shop;

import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

// 트랜잭션 전용 서비스. 서비스가 이 서비스를 거쳐 매퍼를 부른다.
@Service
public class ShopOrderTxService {
    private final ShopOrderMapper shopOrderMapper;

    public ShopOrderTxService(ShopOrderMapper shopOrderMapper) { this.shopOrderMapper = shopOrderMapper; }

    @Transactional
    public int saveOrderTx(Map<String, Object> param) {
        int n = shopOrderMapper.mergeOrder(param);
        shopOrderMapper.deleteOrderItems(param);
        shopOrderMapper.insertOrderItems(param);
        return n;
    }

    @Transactional
    public int deleteOrderTx(Map<String, Object> param) {
        shopOrderMapper.deleteOrderItems(param);
        return shopOrderMapper.deleteOrder(param);
    }
}
