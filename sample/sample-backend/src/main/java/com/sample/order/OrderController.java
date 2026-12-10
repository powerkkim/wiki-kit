package com.sample.order;

@RestController
@RequestMapping("/api/orders")
public class OrderController {

    private final OrderService orderService;

    @GetMapping
    public List<Order> list(OrderCond cond) {
        return orderService.findOrders(cond);
    }

    @PostMapping
    public void save(@RequestBody Order order) {
        orderService.saveOrder(order);
    }

    @DeleteMapping("/{orderId}")
    @PreAuthorize("hasRole('ADMIN')")
    public void remove(@PathVariable String orderId) {
        orderService.removeOrder(orderId);
    }
}
