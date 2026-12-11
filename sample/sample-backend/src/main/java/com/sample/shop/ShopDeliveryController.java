package com.sample.shop;

import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping(ShopConstants.REST_SHOP + "/delivery")
public class ShopDeliveryController {
    private final ShopOrderService shopOrderService;

    public ShopDeliveryController(ShopOrderService shopOrderService) { this.shopOrderService = shopOrderService; }

    @PostMapping("/getDeliveryList")
    public List<Map<String, Object>> getDeliveryList(@RequestBody Map<String, Object> param) {
        return shopOrderService.getDeliveryList(param);
    }
}
