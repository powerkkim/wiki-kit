package com.x.biz;
import org.springframework.web.bind.annotation.*;
@RestController
@RequestMapping(K.BIZ + "/c")
public class CController {
    private final BizService bizService;
    @RequestMapping(value = "/list", method = RequestMethod.GET) public Object list() { return bizService.list(); }
}
