package com.sample.shop;

import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping(ShopConstants.REST_SHOP + "/order")
public class ShopOrderController {
    private final ShopOrderService shopOrderService;

    public ShopOrderController(ShopOrderService shopOrderService) { this.shopOrderService = shopOrderService; }

    @PostMapping("/getOrderPageList")
    public List<Map<String, Object>> getOrderPageList(@RequestBody Map<String, Object> param) {
        return shopOrderService.getOrderPageList(param);
    }

    @PostMapping("/getOrderDetail")
    public Map<String, Object> getOrderDetail(@RequestBody Map<String, Object> param) {
        return shopOrderService.getOrderDetail(param);
    }

    @PostMapping("/saveOrder")
    public int saveOrder(@RequestBody Map<String, Object> param) {
        return shopOrderService.saveOrder(param);
    }

    @PostMapping("/deleteOrder")
    public int deleteOrder(@RequestBody Map<String, Object> param) {
        return shopOrderService.deleteOrder(param);
    }
}
