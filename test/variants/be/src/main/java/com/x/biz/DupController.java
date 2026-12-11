package com.x.biz;
import org.springframework.web.bind.annotation.*;
@RestController
@RequestMapping(K.BIZ + "/dup")
public class DupController {
    private final BizService bizService;
    @PostMapping("/save") public int save() { return bizService.save(); }
}
