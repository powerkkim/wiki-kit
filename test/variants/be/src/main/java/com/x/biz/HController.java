package com.x.biz;
import org.springframework.web.bind.annotation.*;
// 과연결 시험: 화면이 컴포저블에서 꺼내 쓴 함수의 API만 이어져야 한다
@RestController
@RequestMapping("/api/biz/h")
public class HController {
    private final OneGate oneGate;
    @PostMapping("/list") public Object list() { return oneGate.run(); }
    @PostMapping("/save") public Object save() { return oneGate.run(); }
    @PostMapping("/remove") public Object remove() { return oneGate.run(); }
    @PostMapping("/audit") public Object audit() { return oneGate.run(); }
}
