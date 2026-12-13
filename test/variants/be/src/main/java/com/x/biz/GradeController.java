package com.x.biz;
import org.springframework.web.bind.annotation.*;
// 등급 시험: 양 끝이 하나로 정해지는 연결(확실)과 그렇지 않은 연결(추정)
@RestController
@RequestMapping("/api/biz/g")
public class GradeController {
    private final PayGate payGate;   // 구현 클래스가 둘
    private final OneGate oneGate;   // 구현 클래스가 하나
    private final OverSvc overSvc;
    @GetMapping("/pay") public Object pay() { return payGate.pay(); }
    @GetMapping("/one") public Object one() { return oneGate.run(); }
    @GetMapping("/over") public Object over() { return overSvc.calc(1); }
    @GetMapping("/same") public Object same() { return overSvc.same("a"); }
    @GetMapping("/third") public Object third() { return oneGate.run(); }
    // 주소가 같고 방식이 다른 API 둘
    @GetMapping("/two") public Object twoGet() { return oneGate.run(); }
    @PostMapping("/two") public Object twoPost() { return oneGate.run(); }
    @GetMapping("/odd") public Object odd() { return oneGate.run(); }
}
