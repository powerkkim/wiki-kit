package com.x.biz;
import org.springframework.web.bind.annotation.*;
@RestController
@RequestMapping(K.BIZ + "/c")
public class CController {
    private final BizService bizService;
    @RequestMapping(value = "/list", method = RequestMethod.GET) public Object list() { return bizService.list(); }
    // 주소를 여러 개 적은 매핑
    @GetMapping(value = { "/", "/{id}" })
    public Object info(@PathVariable(value = "id", required = false) Long id) { return bizService.list(); }
    // 방식을 여러 개 적은 매핑
    @RequestMapping(value = "/edit", method = {RequestMethod.PUT,RequestMethod.POST})
    public Object edit() { return bizService.list(); }
    @PostMapping("/avatar")
    public Object avatar() { return bizService.list(); }
}
