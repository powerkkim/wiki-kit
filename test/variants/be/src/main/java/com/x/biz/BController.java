package com.x.biz;
import org.springframework.web.bind.annotation.*;
@RestController
@RequestMapping("/api/biz/b")
public class BController {
    private final BizService bizService;
    @GetMapping("/list") public Object list() { return bizService.list(); }
    @PostMapping("/dup/save") public int dup() { return bizService.save(); }
    // 이름이 같은 메서드 둘이 각각 다른 주소를 가진 경우
    @PostMapping("/update/{id}")
    public int update(@PathVariable Long id) { return 0; }
    @PostMapping("/update/status/{id}")
    public int update(@PathVariable Long id, @RequestParam Integer st) { return bizService.save(); }
}
