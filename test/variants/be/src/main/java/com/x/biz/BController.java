package com.x.biz;
import org.springframework.web.bind.annotation.*;
@RestController
@RequestMapping("/api/biz/b")
public class BController {
    private final BizService bizService;
    @GetMapping("/list") public Object list() { return bizService.list(); }
    @PostMapping("/dup/save") public int dup() { return bizService.save(); }
}
