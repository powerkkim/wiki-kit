package com.x.biz;
import org.springframework.web.bind.annotation.*;
@RestController
@RequestMapping(value = K.BIZ + "/a")
public class AController {
    private final BizService bizService;
    @PostMapping("/getList") public Object getList() { return bizService.list(); }
    @GetMapping("/getDetail/{id}") public Object getDetail(@PathVariable String id) { return bizService.list(); }
    @PostMapping(value = "/save") public int save() { return bizService.save(); }
    @DeleteMapping("/remove") public int remove() { return bizService.save(); }
}
